"""Pick the 12 demo pets from the final test group (rescuers the model never saw): the first that fit, in order of their random ID codes.
Six dogs and six cats: one adopted in days 1-7, two in days 8-30, one in days 31-90 and two not adopted by day 90.
Same-day adoptions are left out, because nobody could have pledged in time. No descriptions, rescuer or location details are used."""
import sys, json; from pathlib import Path; R = Path(sys.argv[1] if len(sys.argv) > 1 else '.'); sys.path.insert(0, str(R / 'src'))
from malaysia import *
t, b = find_data(R); raw = pd.read_csv(t); names = pd.read_csv(b).set_index('BreedID').BreedName; A = load(R); _, te = split(A)
raw = raw.join(A[FEATURES[1:]], rsuffix='_f'); x = raw[raw.RescuerID.isin(te.rescuer) & (raw.Quantity == 1) & (raw.PhotoAmt >= 1) & raw.Name.notna()].copy(); x['nm'] = x.Name.str.strip()
x = x[x.nm.str.fullmatch('[A-Za-z][a-z]{2,11}') & ~x.nm.str.lower().isin(['baby', 'puppy', 'kitten', 'name', 'kitty', 'puppies', 'dog', 'cat', 'none', 'noname', 'unnamed'])].sort_values('PetID')
SKIP = set(json.loads((R / 'data/demo_skip.json').read_text())) if (R / 'data/demo_skip.json').exists() else set()       # photos showing people or contact details
got = []
for sp in (1, 2):
    for band in (1, 2, 2, 3, 4, 4):
        c = x[(x.Type == sp) & (x.AdoptionSpeed == band) & ~x.index.isin(got) & ~x.nm.isin(x.loc[got, 'nm']) & ~x.PetID.isin(SKIP)]; got.append(c.index[0])
o = x.loc[got].sample(frac=1, random_state=1); out = []
for r in o.itertuples():
    f = {k: (None if pd.isna(getattr(r, k)) else round(float(getattr(r, k)), 2)) for k in ['age_months', 'male', 'female', 'quantity', 'vaccinated', 'dewormed', 'neutered', 'injury', 'size', 'fur', 'fee', 'photos', 'words', 'black']}
    out.append(dict(id=r.PetID, name=r.nm.capitalize(), dog=int(r.Type == 1), breed=names.get(r.Breed1, ''), mix=int(getattr(r, 'mix')), band=int(r.AdoptionSpeed), color=int(r.Color1), **f))
full = A.loc[[raw.index[raw.PetID == p['id']][0] for p in out]]
# expected odds, to check that the browser gives the same
M = json.loads((R / 'data/model.json').read_text())
def tree_logit(x):
    o = []
    for k in range(K):
        z = M['base']
        for t in M['trees']:
            n = t[0]
            while len(n) > 1:
                v = k if n[0] == 0 else x[n[0] - 1]; n = t[(n[2] if np.isnan(v) else v <= n[1]) and n[3] or n[4]]
            z += n[0]
        o.append(M['slope'] * z + M['offsets'][k])
    return o
SV = survival(np.array([tree_logit(r) for r in full[FEATURES[1:]].to_numpy(float)])); json.dump({p['id']: s.tolist() for p, s in zip(out, SV)}, open(R / 'data/demo_expected.json', 'w'))
json.dump(out, open(R / 'data/demo_pets.json', 'w'), indent=1); (R / 'docs/demo-data.js').write_text('/* 12 listings from the PetFinder.my Adoption Prediction starter data. Source and credit: PetFinder.my. Shown only to demonstrate this system. */\nvar DEMO=' + json.dumps(out, separators=(',', ':')) + ';\n'); print(*[(p['id'], p['name'], 'dog' if p['dog'] else 'cat', p['age_months'], p['breed'], 'band', p['band'], 'adopted by 7/30/90:', *(1 - s[[2, 3, 4]]).round(2)) for p, s in zip(out, SV)], sep='\n')
im = raw.sort_values('PetID').reset_index(drop=True); cum = im.PhotoAmt.cumsum(); print('photo position', {p['name']: int(cum[im.PetID == p['id']].iloc[0]) for p in out})
