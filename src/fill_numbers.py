"""Write the measured results into the website, so no figure is typed by hand."""
import json, re, sys; from pathlib import Path; R = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
r = json.loads((R / 'data/results.json').read_text()); p = lambda v: f'{v*100:.0f}%'
names = ['Shortest', 'Short', 'Middle', 'Long', 'Longest']
groups = ''.join(f'<tr><td>{n}</td><td class="n">{p(g["say30"])}</td><td class="n"><b>{p(g["did30"])}</b></td><td class="n">{p(g["say90"])}</td><td class="n"><b>{p(g["did90"])}</b></td></tr>' for n, g in zip(names, r['groups']))
f = r['fund']; fund = ''.join(f'<div class="hbar{" us" if k == "ours" else ""}"><span>{n}</span><b style="--w:{p(f[k])}"></b><strong>{p(f[k])}</strong></div>' for n, k in [('Choosing at random', 'everyone'), ('Backing the oldest', 'oldest'), ('Average by species and age', 'average'), ('Until Home', 'ours')])
acc = ''.join(f'<tr{" class=us" if n == "Our model" else ""}><td>{n}</td><td class="n">{v["brier"]:.3f}</td><td class="n">{v["auc_long_wait"]:.2f}</td></tr>' for n, v in r['test'].items())
d = [t['days'] for t in r['turns']]; money = lambda n, h: f'RM{round(n * 2 * (d[0] + h * d[1] + h * h * d[2]), -1):,.0f}'
rows = ''.join(f'<tr><td>{s}%</td>' + ''.join(f'<td class="n">{money(s * 10, h)}</td>' for h in (0, .5, 1)) + '<td class="n">RM0</td></tr>' for s in (1, 2, 3))
t = (R / 'docs/app.js').read_text(encoding='utf-8')
for tag, new in dict(GROUPS=groups, FUND=fund, ACC=acc, MONEY=rows).items():
    t, k = re.subn(rf'(<!--{tag}-->.*?<!--/{tag}-->|@{tag}@)', lambda m: f'<!--{tag}-->{new}<!--/{tag}-->', t); assert k == 1, tag
(R / 'docs/app.js').write_text(t, encoding='utf-8', newline='\n'); print(d, [money(20, h) for h in (0, .5, 1)])
