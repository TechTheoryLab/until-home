"""Until Home: time-to-adoption model for PetFinder.my listings.

The starter data gives each pet's adoption speed as a band, not a date:
0 = same day, 1 = days 1-7, 2 = days 8-30, 3 = days 31-90, 4 = not adopted by day 90 (checked at day 100).
So we model four intervals and treat band 4 as "still waiting", never as an adoption on day 100.
"""
import json, numpy as np, pandas as pd
from pathlib import Path
from scipy.optimize import minimize
from scipy.special import expit, logit
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import roc_auc_score

EDGES = np.array([0, 1, 8, 31, 91])          # start day of each interval
K = 4
CUTS = {7: 2, 30: 3, 90: 4}                  # the only promises the bands can check: adopted by day 7, 30, 90
GROUPS = [('smalldog', 'poodle|shih tzu|spitz|pomeran|chihuahua|maltese|pinscher|yorkshire|silky|pug|schnauzer|terrier|dachshund|pekingese'),
          ('bigdog', 'retriever|shepherd|rottweiler|doberman|husky|dalmatian|boxer|mastiff|great dane|belgian|malamute|pit bull|bulldog'),
          ('fancycat', 'persian|siamese|maine coon|ragdoll|british|bengal|oriental|american|himalayan|birman|angora|russian|exotic|burmese|abyssinian|scottish')]
FEATURES = ['interval', 'dog', 'age_months', 'male', 'female', 'quantity', 'vaccinated', 'dewormed', 'neutered', 'injury', 'size', 'fur',
            'fee', 'photos', 'words', 'black', 'mix'] + ['b_' + g for g, _ in GROUPS]

def find_data(root='.'):
    for p in [Path(root) / 'data/petfinder', Path(root) / 'data', *Path('/kaggle/input').glob('*/petfinder-adoption-prediction'), *Path('/kaggle/input').glob('*/*/petfinder-adoption-prediction')]:
        for t in (p / 'train.csv', p / 'train/train.csv'):
            if t.exists(): return t, p / 'BreedLabels.csv'
    raise FileNotFoundError('Join the competition, then add its data to the notebook (Add Input) or put train.csv and BreedLabels.csv in data/petfinder/.')

def load(root='.'):
    t, b = find_data(root); d = pd.read_csv(t); names = pd.read_csv(b).set_index('BreedID').BreedName
    yes = lambda s: s.map({1: 1., 2: 0.})                       # 3 = not sure, becomes blank
    breed = d.Breed1.map(names).fillna('').str.lower()
    m = pd.DataFrame(dict(dog=(d.Type == 1) * 1., age_months=d.Age.clip(upper=240) * 1., male=(d.Gender == 1) * 1., female=(d.Gender == 2) * 1., quantity=d.Quantity * 1.,
        vaccinated=yes(d.Vaccinated), dewormed=yes(d.Dewormed), neutered=yes(d.Sterilized), injury=d.Health.map({1: 0., 2: 1., 3: 2.}), size=d.MaturitySize.replace(0, np.nan) * 1., fur=d.FurLength.replace(0, np.nan) * 1.,
        fee=d.Fee.clip(upper=1000) * 1., photos=d.PhotoAmt * 1., words=d.Description.fillna('').str.split().str.len().clip(upper=400) * 1., black=(d.Color1 == 1) * 1.,
        mix=((breed == 'mixed breed') | (breed.str.contains('domestic')) | (d.Breed2 > 0)) * 1.))
    for g, p in GROUPS: m['b_' + g] = breed.str.contains(p) * 1.
    m['band'] = d.AdoptionSpeed; m['rescuer'] = d.RescuerID; return m

def split(m, share=.2, seed=2026):
    """Hold back whole rescuers for one final test."""
    r = np.sort(m.rescuer.unique()); h = np.random.default_rng(seed).permutation(r)[:int(len(r) * share)]; t = m.rescuer.isin(h)
    return m[~t].reset_index(drop=True), m[t].reset_index(drop=True)

def folds(m, n=5, seed=0):
    r = np.sort(m.rescuer.unique()); f = dict(zip(np.random.default_rng(seed).permutation(r), np.arange(len(r)) % n)); return m.rescuer.map(f).to_numpy()

def long_form(m):
    """One row per pet per interval it was still waiting in; y = 1 if adopted in it."""
    B = m.band.to_numpy(); X = m[FEATURES[1:]].to_numpy(float); xs, ys = [], []
    for k in range(K):
        r = B >= k; xs.append(np.column_stack([np.full(r.sum(), k), X[r]])); ys.append(B[r] == k)
    return np.vstack(xs), np.concatenate(ys).astype(int)

def mask(X, rate, rng):
    """Blank out fields at random so the model copes with half-filled listing forms."""
    X = X.copy(); M = rng.random(X.shape) < rate; M[:, :2] = False; X[M] = np.nan; return X

def fit(m, seed=0, **kw):
    X, y = long_form(m); p = dict(max_iter=150, learning_rate=.05, max_leaf_nodes=8, min_samples_leaf=60, l2_regularization=10, early_stopping=False, random_state=seed); p.update(kw)
    return HistGradientBoostingClassifier(**p).fit(np.vstack([X, mask(X, .25, np.random.default_rng(seed))]), np.r_[y, y])

def logits(g, m):
    X = m[FEATURES[1:]].to_numpy(float)
    return np.column_stack([logit(np.clip(g.predict_proba(np.column_stack([np.full(len(m), k), X]))[:, 1], 1e-6, 1 - 1e-6)) for k in range(K)])

def survival(H): return np.column_stack([np.ones(len(H)), np.cumprod(1 - expit(H), axis=1)])     # still waiting at the start of each edge

def recalibrate(H, band, lam=20.):
    """Local tuning: one slope, plus a level for each interval."""
    B = np.asarray(band); h = np.concatenate([H[B >= k, k] for k in range(K)]); y = np.concatenate([B[B >= k] == k for k in range(K)]) * 1.; k = np.concatenate([np.full((B >= j).sum(), j) for j in range(K)])
    def f(p):
        z = p[0] * h + p[1] + p[2:][k]; g = expit(z) - y
        return np.logaddexp(0, z).sum() - (y * z).sum() + lam / 2 * ((p[0] - 1) ** 2 + (p[2:] ** 2).sum()), np.r_[g @ h + lam * (p[0] - 1), g.sum(), np.bincount(k, g, K) + lam * p[2:]]
    p = minimize(f, np.r_[1., 0., np.zeros(K)], jac=True, method='L-BFGS-B').x; return p[0], p[1] + p[2:]

def average_by(train, test, keys):
    """Baseline: the plain share of similar past pets still waiting at each edge."""
    f = lambda x: [1.] + [(x.band > k).mean() for k in range(K)]; al = f(train); t = {g: f(x) for g, x in train.groupby(keys) if len(x) >= 30}
    return np.array([t.get(g, al) for g in test[keys].itertuples(index=False, name=None)]) if isinstance(keys, list) else np.array([t.get(g, al) for g in test[keys]])

def score(S, m):
    B = m.band.to_numpy(); o = {}
    for d, e in CUTS.items(): o[f'brier{d}'] = float(np.mean((1 - S[:, e] - (B < e)) ** 2))
    o['brier'] = np.mean([o[f'brier{d}'] for d in CUTS]); o['auc_long_wait'] = float(roc_auc_score(B == 4, S[:, 4]))
    e = S[:, 1:].sum(1); r = np.random.default_rng(0); a, b = r.integers(0, len(B), (2, 400000)); ok = B[a] != B[b]; s = (e[a] - e[b]) * np.sign(B[a] - B[b]); o['ranking'] = float(((s > 0) + .5 * (s == 0))[ok].mean())
    return o

def daily(S, days=90):
    """Chance of still waiting at the start of each day. Inside a band we assume a steady rate; this is checked on Austin, which has exact dates."""
    L = np.log(np.clip(S, 1e-9, 1)); return np.exp(np.array([np.interp(np.arange(days + 2), EDGES, l) for l in L]))

def export(g, cal, path, extra):
    trees = []; r = lambda v: float(f'{v:.5g}')
    for it in g._predictors:
        trees.append([[r(x['value'])] if x['is_leaf'] else [int(x['feature_idx']), r(min(x['num_threshold'], 1e9)), int(x['missing_go_to_left']), int(x['left']), int(x['right'])] for x in it[0].nodes])
    json.dump(dict(features=FEATURES, edges=EDGES.tolist(), base=float(g._baseline_prediction.ravel()[0]), slope=float(cal[0]), offsets=[float(x) for x in cal[1]], trees=trees, **extra), open(path, 'w'), separators=(',', ':'), allow_nan=False)
