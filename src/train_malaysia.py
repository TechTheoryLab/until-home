"""Train on PetFinder.my listings, test once on rescuers never used before, export the browser model."""
import sys; from pathlib import Path; R = Path(sys.argv[1] if len(sys.argv) > 1 else '.'); sys.path.insert(0, str(R / 'src'))
from malaysia import *
from sklearn.pipeline import make_pipeline; from sklearn.impute import SimpleImputer; from sklearn.preprocessing import StandardScaler, OneHotEncoder; from sklearn.linear_model import LogisticRegression; from sklearn.compose import ColumnTransformer
KW = dict(max_iter=250, max_leaf_nodes=8); out = {}
A = load(R); A['ageg'] = pd.cut(A.age_months, [-1, 2, 6, 24, 999], labels=False).astype(int); tr, te = split(A); F = folds(tr)
out['n'] = dict(all=len(A), train=len(tr), test=len(te), rescuers_train=tr.rescuer.nunique(), rescuers_test=te.rescuer.nunique(), bands=A.band.value_counts(normalize=True).sort_index().round(4).tolist())
def linear(m):
    X, y = long_form(m); return make_pipeline(ColumnTransformer([('k', OneHotEncoder(), [0]), ('x', make_pipeline(SimpleImputer(), StandardScaler()), slice(1, None))]), LogisticRegression(max_iter=1000)).fit(X, y)
H = np.zeros((len(tr), K)); HL = H.copy()
for k in range(5): H[F == k] = logits(fit(tr[F != k], **KW), tr[F == k]); HL[F == k] = logits(linear(tr[F != k]), tr[F == k])
g = fit(tr, **KW); cal = recalibrate(H, tr.band); lin = linear(tr); callin = recalibrate(HL, tr.band); app = lambda Z, c: survival(c[0] * Z + c[1])
P = {'Average by species': average_by(tr, te, 'dog'), 'Average by species and age': average_by(tr, te, ['dog', 'ageg']), 'Linear model': app(logits(lin, te), callin), 'Our model': app(logits(g, te), cal)}
out['cv'] = score(app(H, cal), tr); out['test'] = {n: score(S, te) for n, S in P.items()}; print(pd.DataFrame(out['test']).T.round(4).to_string()); print('cv', {k: round(v, 4) for k, v in out['cv'].items()}, 'cal', cal)
S = P['Our model']; B = te.band.to_numpy(); base = P['Average by species and age']
# uncertainty: resample whole rescuers
ids = te.rescuer.factorize()[0]; idx = [np.flatnonzero(ids == i) for i in range(ids.max() + 1)]; rng = np.random.default_rng(1); D = []; AU = []
for _ in range(400):
    i = np.concatenate([idx[j] for j in rng.integers(0, len(idx), len(idx))]); f = lambda Q: np.mean([np.mean((1 - Q[i, e] - (B[i] < e)) ** 2) for e in CUTS.values()]); D.append(f(base) - f(S)); AU.append(roc_auc_score(B[i] == 4, S[i, 4]))
out['ci'] = dict(brier_gain=np.percentile(D, [2.5, 97.5]).tolist(), auc=np.percentile(AU, [2.5, 97.5]).tolist()); print('95% range', out['ci'])
# does "x in 100 adopted by day d" hold, for five equal groups by predicted wait?
q = pd.qcut(S[:, 4], 5, labels=False); rows = []
for j in range(5):
    i = q == j; rows.append({'group': j, 'n': int(i.sum())} | {f'say{d}': float(1 - S[i, e].mean()) for d, e in CUTS.items()} | {f'did{d}': float((B[i] < e).mean()) for d, e in CUTS.items()} | {f'avg{d}': float(1 - base[i, e].mean()) for d, e in CUTS.items()})
out['groups'] = rows; print(pd.DataFrame(rows).round(3).to_string())
# pets that already waited: next checkpoint only
out['waited'] = [dict(after=a, by=b, n=int((B >= e0).sum()), say=float(1 - (S[B >= e0, e1] / S[B >= e0, e0]).mean()), did=float((B[B >= e0] < e1).mean()), auc=float(roc_auc_score(B[B >= e0] < e1, -(S[B >= e0, e1] / S[B >= e0, e0])))) for a, b, e0, e1 in ((7, 30, 2, 3), (30, 90, 3, 4), (7, 90, 2, 4))]; print(pd.DataFrame(out['waited']).round(3).to_string())
# sponsor fund: back one pet in five. How many of them really were still waiting after day 90?
n = len(te) // 5; r = np.random.default_rng(0).random(len(te)) * 1e-6
pick = lambda s: float((B[np.argsort(-(s + r))[:n]] == 4).mean()); out['fund'] = dict(n=n, everyone=float((B == 4).mean()), oldest=pick(te.age_months.to_numpy()), average=pick(base[:, 4]), ours=pick(S[:, 4])); print('fund', out['fund'])
# errors by type of pet
out['errors'] = [dict(kind=nm, n=int(i.sum()), say90=float(1 - S[i, 4].mean()), did90=float((B[i] < 4).mean()), say30=float(1 - S[i, 3].mean()), did30=float((B[i] < 3).mean())) for nm, i in {'Cats': te.dog == 0, 'Dogs': te.dog == 1, 'Up to 6 months old': te.age_months <= 6, 'Over 2 years old': te.age_months > 24, 'Listed as a group': te.quantity > 1, 'Sick or injured': te.injury > 0, 'No photo': te.photos == 0}.items() if i.sum() > 20]; print(pd.DataFrame(out['errors']).round(3).to_string())
imp = {}; b0 = out['test']['Our model']['brier']; rr = np.random.default_rng(0)
for nm, c in ({'breed group': [f for f in FEATURES if f[:2] == 'b_'] + ['mix'], 'sex': ['male', 'female']} | {f: [f] for f in FEATURES[1:] if f[:2] != 'b_' and f not in ('mix', 'male', 'female')}).items():
    x = te.copy(); x[c] = x[c].to_numpy()[rr.permutation(len(x))]; imp[nm] = score(app(logits(g, x), cal), te)['brier'] - b0
out['importance'] = dict(sorted(imp.items(), key=lambda t: -t[1])); print({k: round(v, 4) for k, v in out['importance'].items()})
# blank form: only species known
x = te.copy(); x[FEATURES[2:]] = np.nan; out['blank'] = score(app(logits(g, x), cal), te); print('species only', out['blank'])
# money: days paid in each 30-day turn, with hard bounds from the bands (earliest / latest possible adoption day)
dl = daily(S); lo, hi = np.array([0, 1, 8, 31, 91])[B], np.array([0, 7, 30, 90, 10**6])[B]
turns = []
for t in range(3):
    a, b = 30 * t, 30 * t + 30; need = S[:, 0] if t == 0 else dl[:, a]; pay = lambda x: np.clip(x - a, 0, 30).mean(); turns.append(dict(turn=t + 1, needed=float(need.mean()), days=float(dl[:, a:b].sum(1).mean()), low=float(pay(lo)), high=float(pay(hi))))
out['turns'] = turns; print(turns)
export(g, cal, R / 'data/model.json', {}); (R / 'docs/model-data.js').write_text('var MODEL=' + (R / 'data/model.json').read_text() + ';')
# made-up pets for the browser test: every field is drawn separately, so no real listing is published
rs = np.random.default_rng(5); s = pd.DataFrame({f: rs.choice(te[f].to_numpy(float), 200) for f in FEATURES[1:]})
json.dump(dict(X=[[None if np.isnan(v) else v for v in r] for r in s.to_numpy(float).tolist()], S=app(logits(g, s), cal).tolist()), open(R / 'data/parity.json', 'w'))
json.dump(out, open(R / 'data/results.json', 'w'), indent=1); print((R / 'data/model.json').stat().st_size)
