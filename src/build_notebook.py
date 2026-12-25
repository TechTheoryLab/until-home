import nbformat as nbf, sys; R = sys.argv[1]; lib = open(R + '/src/malaysia.py', encoding='utf8').read(); aus = open(R + '/src/austin.py', encoding='utf8').read()
def between(a, b=None): i = lib.index(a); return lib[i:lib.index(b) if b else None].rstrip()
C = []; md = lambda s: C.append(nbf.v4.new_markdown_cell(s.strip())); py = lambda s: C.append(nbf.v4.new_code_cell(s.strip()))
md('''# Until Home: how many people will it take to get this pet home?
In **Until Home**, people take 30-day turns paying for a rescue pet's care. Your turn stops the day the pet is adopted. If the pet is still waiting after 30 days, the next person takes over.

To offer that honestly, we need the odds that a pet is adopted within each turn. This notebook builds, tests and exports the model that gives those odds in the website.

**What it decides in the product**
1. The chance that each turn is needed, shown before anyone pays.
2. What a turn is likely to cost a donor.
3. Which pets a sponsor's fund should back, and who comes next when a pet is adopted.

**Data.** 14,993 listings from the PetFinder.my Adoption Prediction starter data (credit: PetFinder.my). One assumption is checked on dated records from Austin, Texas (City of Austin, public domain).

**To run:** add the competition data with *Add Input*, and turn Internet on for section 7.''')
py('''import os, warnings, urllib.request; warnings.filterwarnings('ignore')
import matplotlib.pyplot as plt
INK, SOFT, GREEN, SAND, SUN = '#16211d', '#4a5b54', '#00523c', '#a8c7ba', '#b87f00'
plt.rcParams.update({'figure.dpi':110,'axes.spines.top':False,'axes.spines.right':False,'axes.edgecolor':'#c9d6cf','axes.labelcolor':SOFT,'xtick.color':SOFT,'ytick.color':SOFT,'text.color':INK,'axes.titlelocation':'left','axes.titleweight':'bold','font.size':10.5})''')
md('''## 1. The data, and what it can't tell us
The records don't give adoption dates. They give a **band**: same day, days 1 to 7, 8 to 30, 31 to 90, or not adopted by day 90 (checked at day 100).

That limits what we may claim:
- We can test a promise about **7, 30 or 90 days**. We can't test one about, say, 52 days.
- The last band means **"still waiting"**. We never treat it as an adoption on day 100, and we give no odds after day 90.

Only facts from the listing form are used. We leave out the rescuer's identity and the state, so the model also works for a new rescuer anywhere.''')
py(between('import json', 'def split')); py('''A = load(); A['ageg'] = pd.cut(A.age_months, [-1, 2, 6, 24, 999], labels=False).astype(int)
print(f"{len(A):,} listings by {A.rescuer.nunique():,} rescuers")
sh = A.band.value_counts(normalize=True).sort_index(); names = ['Same day', 'Days 1 to 7', 'Days 8 to 30', 'Days 31 to 90', 'Not by day 90']
fig, ax = plt.subplots(figsize=(8, 2.9)); ax.barh(names[::-1], sh[::-1], color=[GREEN] + [SAND] * 4, height=.62)
for i, v in enumerate(sh[::-1]): ax.text(v + .004, i, f'{v:.0%}', va='center')
ax.set_xticks([]); ax.spines['bottom'].set_visible(False); ax.set_title('More than one pet in four is still waiting after 90 days'); plt.tight_layout(); plt.show()''')
md('''No single donor can be asked to pay "until adoption" when so many pets wait this long. That is why the product is a **relay** of 30-day turns.

## 2. A fair test
One rescuer often lists many similar pets. If the same rescuer appeared in training and testing, the model could look better than it is. So **whole rescuers** are held back: one in five goes into a final test that is used once, and the rest are split by rescuer into five folds for choosing settings.''')
py(between('def split', 'def long_form')); py('''tr, te = split(A); F = folds(tr); B = te.band.to_numpy()
print(f"train {len(tr):,} pets, {tr.rescuer.nunique():,} rescuers | final test {len(te):,} pets, {te.rescuer.nunique():,} rescuers | shared rescuers: {len(set(tr.rescuer) & set(te.rescuer))}")''')
md('''## 3. The model
We learn the chance of adoption in each band, given that the pet is still waiting (a discrete-time survival model with boosted trees). Multiplying the chances of *not* being adopted gives the chance of still waiting at each point.

A quarter of the fields are hidden at random in a second copy of the training data, so the model copes with half-filled forms.

Two plain averages and a linear model are the baselines.''')
py(between('def long_form', 'def daily')); py('''from sklearn.pipeline import make_pipeline; from sklearn.impute import SimpleImputer; from sklearn.preprocessing import StandardScaler, OneHotEncoder; from sklearn.linear_model import LogisticRegression; from sklearn.compose import ColumnTransformer
def linear(m):
    X, y = long_form(m); return make_pipeline(ColumnTransformer([('k', OneHotEncoder(), [0]), ('x', make_pipeline(SimpleImputer(), StandardScaler()), slice(1, None))]), LogisticRegression(max_iter=1000)).fit(X, y)
def cv(f):
    H = np.zeros((len(tr), K))
    for k in range(5): H[F == k] = logits(f(tr[F != k]), tr[F == k])
    return H
rows, OOF = {}, {}
for r_, l_ in ((100, 6), (150, 8), (250, 8), (300, 12), (400, 16)):
    OOF[r_] = cv(lambda m: fit(m, max_iter=r_, max_leaf_nodes=l_)); rows[f'{r_} trees, {l_} leaves'] = score(survival(OOF[r_]), tr)
pd.DataFrame(rows).T[['brier', 'auc_long_wait', 'ranking']].round(4)''')
md('''Gains flatten after 250 small trees, so we keep that size (the bigger models differ by less than 0.001). A light recalibration is learned from the out-of-fold predictions.

## 4. The final test
**Brier** is the average squared error of the odds at 7, 30 and 90 days (lower is better). **AUC** is how well the model spots pets who are still waiting after 90 days (0.5 is a coin toss).''')
py('''g = fit(tr, max_iter=250, max_leaf_nodes=8); cal = recalibrate(OOF[250], tr.band); lin = linear(tr); callin = recalibrate(cv(linear), tr.band); app = lambda H, c: survival(c[0] * H + c[1])
P = {'Average by species': average_by(tr, te, 'dog'), 'Average by species and age': average_by(tr, te, ['dog', 'ageg']), 'Linear model': app(logits(lin, te), callin), 'Our model': app(logits(g, te), cal)}; S = P['Our model']; base = P['Average by species and age']
display(pd.DataFrame({n: score(s, te) for n, s in P.items()}).T[['brier7', 'brier30', 'brier90', 'brier', 'auc_long_wait']].rename(columns=dict(brier7='Brier, day 7', brier30='Brier, day 30', brier90='Brier, day 90', brier='Brier, average', auc_long_wait='AUC, long wait')).round(3))
ids = te.rescuer.factorize()[0]; ix = [np.flatnonzero(ids == i) for i in range(ids.max() + 1)]; rng = np.random.default_rng(1); D, U = [], []
for _ in range(400):
    i = np.concatenate([ix[j] for j in rng.integers(0, len(ix), len(ix))]); f = lambda Q: np.mean([np.mean((1 - Q[i, e] - (B[i] < e)) ** 2) for e in CUTS.values()]); D.append(f(base) - f(S)); U.append(roc_auc_score(B[i] == 4, S[i, 4]))
print('95%% range when whole rescuers are resampled: Brier gain over the best average %.3f to %.3f, AUC %.2f to %.2f' % (*np.percentile(D, [2.5, 97.5]), *np.percentile(U, [2.5, 97.5])))''')
md('''### Two checks against fooling ourselves
If we scramble the outcomes, the skill should vanish. And no listing text should appear on both sides of the split.''')
py('''z = tr.copy(); z['band'] = np.random.default_rng(3).permutation(z.band); print('AUC after training on scrambled outcomes:', round(score(survival(logits(fit(z, max_iter=250, max_leaf_nodes=8), te)), te)['auc_long_wait'], 2))
raw = pd.read_csv(find_data()[0]); raw['test'] = raw.RescuerID.isin(te.rescuer); d = raw[raw.Description.fillna('').str.len() > 60]; both = set(d[d.test].Description) & set(d[~d.test].Description); hit = d[d.test].Description.isin(both)
print(f'test pets whose long description also appears in training: {hit.sum()} of {len(te):,}')
keep = ~te.index.isin(np.flatnonzero(raw[raw.test].Description.isin(both).to_numpy())); print('AUC without them:', round(roc_auc_score(B[keep] == 4, S[keep, 4]), 3))''')
md('''## 5. Do the odds hold?
This is what a donor sees, so it matters most. We sort the test pets into five equal groups by predicted wait, then compare what we said with what happened.''')
py('''q = pd.qcut(S[:, 4], 5, labels=False); G = pd.DataFrame([{f'{w} {d}': (1 - S[q == j, e]).mean() if w == 'said' else (B[q == j] < e).mean() for d, e in CUTS.items() for w in ('said', 'real')} for j in range(5)], index=['Shortest', 'Short', 'Middle', 'Long', 'Longest'])
fig, axs = plt.subplots(1, 2, figsize=(9.4, 3.7), sharey=True)
for ax, d in zip(axs, (30, 90)):
    for i, (s, r) in enumerate(zip(G[f'said {d}'], G[f'real {d}'])): ax.plot([s, r], [i, i], color='#c9d6cf', lw=3, zorder=1)
    ax.scatter(G[f'said {d}'], range(5), color=SUN, s=62, label='We said', zorder=2); ax.scatter(G[f'real {d}'], range(5), color=GREEN, s=62, label='Real', zorder=2); ax.set_xlim(0, 1); ax.set_xticks([0, .5, 1], ['0%', '50%', '100%']); ax.set_title(f'Adopted within {d} days')
axs[0].set_yticks(range(5), G.index); axs[0].invert_yaxis(); axs[0].set_ylabel('Predicted wait'); axs[0].legend(frameon=False, loc='lower right'); plt.tight_layout(); plt.show(); display((G * 100).round(0).astype(int))''')
md('''The odds hold well for most pets. For the group with the longest predicted wait, we are **too hopeful** (about 9 points at 90 days). The website says so.

**When a pet has already waited**, the odds must change. We check that too, at the only points the bands allow.''')
py('''W = []
for a, b, e0, e1 in ((7, 30, 2, 3), (30, 90, 3, 4)):
    k = B >= e0; s = 1 - S[k, e1] / S[k, e0]; W.append({'Still waiting after day': a, 'Adopted by day': b, 'Pets': int(k.sum()), 'We said': s.mean(), 'Real': (B[k] < e1).mean(), 'AUC': roc_auc_score(B[k] < e1, s)})
display(pd.DataFrame(W).round(2))
E = {'Cats': te.dog == 0, 'Dogs': te.dog == 1, 'Up to 6 months old': te.age_months <= 6, 'Over 2 years old': te.age_months > 24, 'Listed as a group': te.quantity > 1, 'Sick or injured': te.injury > 0, 'No photo': te.photos == 0}
display(pd.DataFrame({n: {'Pets': int(i.sum()), 'Said, 90 days': 1 - S[i, 4].mean(), 'Real, 90 days': (B[i] < 4).mean()} for n, i in E.items()}).T.round(2))''')
md('''**Weakest spots:** pets who have already waited 30 days (we say 44%, reality is 39%), cats, and pets listed as a group. All are errors on the hopeful side, so real use should start with fresh records.

## 6. Does the model change who gets help?
A sponsor can back one pet in five and wants to reach those who will still be waiting after 90 days. We compare four ways to choose.''')
py('''n = len(te) // 5; r = np.random.default_rng(0).random(len(te)) * 1e-6; pick = lambda s: (B[np.argsort(-(s + r))[:n]] == 4).mean()
V = pd.Series({'Choosing at random': (B == 4).mean(), 'Backing the oldest': pick(te.age_months.to_numpy()), 'Average by species and age': pick(base[:, 4]), 'Our model': pick(S[:, 4])})
fig, ax = plt.subplots(figsize=(8, 2.7)); ax.barh(V.index[::-1], V[::-1], color=[GREEN, SAND, SAND, SAND], height=.62)
for i, v in enumerate(V[::-1]): ax.text(v + .008, i, f'{v:.0%}', va='center', fontweight='bold')
ax.set_xticks([]); ax.spines['bottom'].set_visible(False); ax.set_title(f'Share of {n} backed pets who really waited past day 90'); plt.tight_layout(); plt.show()''')
md('''## 7. What a turn costs, and one assumption checked
To turn odds into money we need days, but the records only have bands. We assume a **steady pace inside each band**. Austin publishes exact dates, so we can measure how wrong that is: hide the dates, keep only the bands, rebuild the days, and compare.''')
py(between('def daily', 'def export')); py(aus.split('"""\n', 1)[1].replace('import pandas as pd\n\n', '') + '''
os.makedirs('data', exist_ok=True)
for f, u in {'intakes.csv': 'https://data.austintexas.gov/resource/wter-evkm.csv?$limit=300000', 'outcomes.csv': 'https://data.austintexas.gov/resource/9t4d-g238.csv?$limit=300000'}.items():
    if not os.path.exists('data/' + f): urllib.request.urlretrieve(u, 'data/' + f)
X = load_austin('data'); X = X[(X.listed >= '2023-01-01') & (X.listed < '2025-01-01')]; R_ = {}
for (dog, young), x in X.groupby([X.dog, X.age_years.fillna(2) < .5]):
    t = x['T'].to_numpy(); true = np.array([(t >= d).mean() for d in range(91)]); est = daily(np.array([[(t >= e).mean() for e in EDGES]]))[0]
    R_[('Dogs' if dog else 'Cats') + (' under 6 months' if young else ', 6 months or older')] = {'Stays': len(x), 'Days in a 30-day turn: true': true[:30].sum(), 'Rebuilt from bands': est[:30].sum()}
print(f'{len(X):,} dated stays'); pd.DataFrame(R_).T.round(1)''')
md('''The largest error is **0.6 days** in a 30-day turn, about RM1 at RM2 a day. Adoption in Malaysia may follow a different pace inside a band, so we also give hard limits below: the fewest and most days possible whatever the pace.''')
py('''dl = daily(S); lo, hi = np.array([0, 1, 8, 31, 91])[B], np.array([0, 7, 30, 90, 10**6])[B]; T = []
for t in range(3):
    a = 30 * t; T.append({'Turn': t + 1, 'Share of pets who need it': S[:, 0].mean() if t == 0 else dl[:, a].mean(), 'Days paid per pet': dl[:, a:a + 30].sum(1).mean(), 'Fewest possible': np.clip(lo - a, 0, 30).mean(), 'Most possible': np.clip(hi - a, 0, 30).mean()})
T = pd.DataFrame(T).set_index('Turn'); display(T.round(2))
d = T['Days paid per pet'].to_numpy(); money = {f'{int(s * 100)}% take a turn': {h: 1000 * s * 2 * (d[0] + k * d[1] + k * k * d[2]) for h, k in (('Nobody hands over', 0), ('Half hand over', .5), ('Every turn is handed over', 1))} for s in (.01, .02, .03)}
print('RM raised per 1,000 visitors at RM2 a day, before payment fees'); pd.DataFrame(money).T.round(-1).astype(int)''')
md('''**Handing over doubles what each pet receives** (44 days paid instead of 21). The share of visitors who join and the share who hand over are **our assumptions**. Only a real trial can measure them.

## 8. What the model relies on
We shuffle one field at a time and measure how much worse the odds become.''')
py('''b0 = score(S, te)['brier']; imp = {}; rr = np.random.default_rng(0)
for nm, c in ({'breed group': [f for f in FEATURES if f[:2] == 'b_'] + ['mix'], 'sex': ['male', 'female']} | {f: [f] for f in FEATURES[1:] if f[:2] != 'b_' and f not in ('mix', 'male', 'female')}).items():
    x = te.copy(); x[c] = x[c].to_numpy()[rr.permutation(len(x))]; imp[nm] = score(app(logits(g, x), cal), te)['brier'] - b0
s = pd.Series(imp).sort_values().rename({'age_months': 'age', 'dog': 'cat or dog', 'quantity': 'number of pets', 'photos': 'number of photos', 'words': 'length of description', 'fur': 'fur length', 'black': 'black coat', 'injury': 'sick or injured'})
fig, ax = plt.subplots(figsize=(7.4, 4.2)); ax.barh(s.index, s, color=GREEN, height=.6); ax.set_xlabel('Increase in Brier error when shuffled'); ax.set_title('Age matters most, a black coat hardly at all'); plt.tight_layout(); plt.show()''')
md('''These are patterns, not causes. Adding photos may not speed up an adoption: careful rescuers may simply post more of them.

## 9. Export for the website
The trees become a small JSON file that plain JavaScript reads in the browser, so each prediction costs nothing to serve.''')
py(between('def export')); py('''export(g, cal, 'model.json', {}); M = json.load(open('model.json')); print(round(os.path.getsize('model.json') / 1024), 'KB,', len(M['trees']), 'trees')
def js_style(x):                        # the same steps the browser takes
    s = 1.; out = []
    for k in range(K):
        z = M['base']
        for t in M['trees']:
            n = t[0]
            while len(n) > 1:
                v = k if n[0] == 0 else x[n[0] - 1]; n = t[n[3] if (n[2] if np.isnan(v) else v <= n[1]) else n[4]]
            z += n[0]
        s *= 1 - expit(M['slope'] * z + M['offsets'][k]); out.append(s)
    return out
gap = np.abs(np.array([js_style(r) for r in te.head(50)[FEATURES[1:]].to_numpy(float)]) - S[:50, 1:]).max(); print('largest difference from the original model:', f'{gap:.1e}'); assert gap < 1e-3''')
md('''## Limits
- **Odds, not promises.** An AUC of 0.73 separates groups of pets well. It can't foresee one pet's story.
- **Too hopeful for the longest waits**, by about 9 points at 90 days.
- **Old records without dates.** We can't see how adoption has changed over time. PetFinder.my records adoption dates, and `src/retrain.py` rebuilds the model from them.
- **Nothing after day 90.** The records stop there.
- **No donor has tried this yet.** It needs a small live trial.

Code: MIT licence. Text: CC BY 4.0. Built with AI coding assistance, which the organisers permit.''')
nb = nbf.v4.new_notebook(cells=C, metadata=dict(kernelspec=dict(name='python3', display_name='Python 3', language='python'), language_info=dict(name='python'))); nbf.write(nb, R + '/notebook/until-home-model.ipynb')
