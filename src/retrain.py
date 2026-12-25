"""Retrain Until Home on any rescue's own dated records.

python src/retrain.py records.csv out/

One row per pet. Needed: species (dog or cat), listed and adopted (YYYY-MM-DD, adopted blank if still waiting).
Optional, blank when unknown: age_months, breed, sex (m or f), quantity, vaccinated, dewormed, neutered (1/0), injury (0 to 2),
size (1 to 4), fur (1 to 3), fee, photos, words, black, mix (1/0), and rescuer (an ID, so no rescuer is in both training and test).
Pets that left another way should be removed, or given a blank date only if they are truly still waiting.

Writes out/model.json and out/model-data.js. Copy model-data.js into docs/ to use the new model.
Nothing is written if the new model does not beat a plain average by species.
"""
import sys, os; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parent))
from malaysia import *

def records(path):
    d = pd.read_csv(path, dtype=str); d.columns = d.columns.str.strip().str.lower(); miss = {'species', 'listed', 'adopted'} - set(d.columns)
    if miss: sys.exit('Missing columns: ' + ', '.join(sorted(miss)))
    sp = d.species.fillna('').str.strip().str.lower(); d = d[sp.isin(['dog', 'cat'])].reset_index(drop=True); sp = d.species.str.strip().str.lower()
    a, b = (pd.to_datetime(d[c], format='%Y-%m-%d') for c in ('listed', 'adopted')); end = max(a.max(), b.max()); days = (b - a).dt.days
    if (days < 0).any(): sys.exit(f'{int((days < 0).sum())} pets were adopted before they were listed. Please correct them.')
    col = lambda c: pd.to_numeric(d[c]) if c in d else np.nan
    m = pd.DataFrame({c: col(c) for c in ['age_months', 'quantity', 'vaccinated', 'dewormed', 'neutered', 'injury', 'size', 'fur', 'fee', 'photos', 'words', 'black', 'mix']}, index=d.index)
    m['dog'] = (sp == 'dog') * 1.; sx = d.sex.str.strip().str.lower().str[:1] if 'sex' in d else pd.Series(np.nan, index=d.index)
    m['male'] = np.where(sx.isna(), np.nan, sx == 'm'); m['female'] = np.where(sx.isna(), np.nan, sx == 'f')
    br = d.breed.str.lower() if 'breed' in d else pd.Series(np.nan, index=d.index, dtype=object)
    for g, p in GROUPS: m['b_' + g] = np.where(br.isna(), np.nan, br.fillna('').str.contains(p))
    m['band'] = np.select([days == 0, days <= 7, days <= 30, days <= 90], [0, 1, 2, 3], 4); m['rescuer'] = d.rescuer.fillna('?') if 'rescuer' in d else d.index.astype(str)
    return m[(end - a).dt.days > 90].reset_index(drop=True)            # only pets we could follow for 90 days

def main(src, out):
    A = records(src)
    if len(A) < 3000: sys.exit(f'Only {len(A)} pets have 90 days of follow-up. Use at least 3,000, or keep the shipped model and tune it on the website.')
    tr, te = split(A); F = folds(tr); kw = dict(max_iter=250, max_leaf_nodes=8); H = np.zeros((len(tr), K))
    for k in range(5): H[F == k] = logits(fit(tr[F != k], **kw), tr[F == k])
    g = fit(tr, **kw); cal = recalibrate(H, tr.band); new = score(survival(cal[0] * logits(g, te) + cal[1]), te); avg = score(average_by(tr, te, 'dog'), te)
    print(f"{len(tr):,} training pets, {len(te):,} held back for testing\nError (Brier, lower is better): new model {new['brier']:.3f}, average by species {avg['brier']:.3f}")
    if new['brier'] >= avg['brier']: sys.exit('Not written: the new model is no better than a plain average.')
    os.makedirs(out, exist_ok=True); p = Path(out) / 'model.json'; export(g, cal, p, {}); (Path(out) / 'model-data.js').write_text('var MODEL=' + p.read_text() + ';'); print('Written to', out)
if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(*sys.argv[1:])
