"""The starter data has bands, not dates. How wrong is a steady rate inside each band? Austin has exact dates, so measure it there."""
import sys, json; from pathlib import Path; R = Path(sys.argv[1] if len(sys.argv) > 1 else '.'); sys.path.insert(0, str(R / 'src'))
import austin as u, malaysia as my, numpy as np, pandas as pd
A = u.load_austin(str(R / 'data')); T = A[(A.listed >= '2023-01-01') & (A.listed < '2025-01-01')]; rows = []
for (dog, young), x in T.groupby([T.dog, T.age_years.fillna(2) < .5]):
    t = x['T'].to_numpy(); true = np.array([(t >= d).mean() for d in range(91)]); S = np.array([[(t >= e).mean() for e in my.EDGES]]); est = my.daily(S)[0]
    rows.append(dict(pets=('Dogs' if dog else 'Cats') + (' under 6 months' if young else ' 6 months or older'), n=len(x), days30_true=true[:30].sum(), days30_est=est[:30].sum(), days90_true=true[:90].sum(), days90_est=est[:90].sum()))
print(pd.DataFrame(rows).round(2).to_string()); json.dump(rows, open(R / 'data/days_check.json', 'w'), indent=1)
