/* Until Home model: boosted-tree adoption chances per interval -> 'still waiting' curve. Runs entirely in the browser. MIT licence. */
(function (root) {
  const sig = z => 1 / (1 + Math.exp(-z));
  const GROUPS = [['smalldog', /poodle|shih tzu|spitz|pomeran|chihuahua|maltese|pinscher|yorkshire|silky|pug|schnauzer|terrier|dachshund|pekingese/],
    ['bigdog', /retriever|shepherd|rottweiler|doberman|husky|dalmatian|boxer|mastiff|great dane|belgian|malamute|pit bull|bulldog/],
    ['fancycat', /persian|siamese|maine coon|ragdoll|british|bengal|oriental|american|himalayan|birman|angora|russian|exotic|burmese|abyssinian|scottish/]];
  const num = v => (v === undefined || v === null || v === '' || Number.isNaN(+v)) ? NaN : +v;

  /** pet: {dog, age_months, male, female, quantity, vaccinated, dewormed, neutered, injury, size, fur, fee, photos, words, black, mix, breed}. Unknown fields may be left out. */
  function features(pet) {
    const b = (pet.breed || '').toLowerCase(), f = {};
    for (const k of ['dog', 'age_months', 'male', 'female', 'quantity', 'vaccinated', 'dewormed', 'neutered', 'injury', 'size', 'fur', 'fee', 'photos', 'words', 'black']) f[k] = num(pet[k]);
    f.mix = pet.mix === undefined || pet.mix === null ? (b ? +/mixed|domestic/.test(b) : NaN) : num(pet.mix);
    for (const [n, re] of GROUPS) f['b_' + n] = b ? +re.test(b) : NaN;
    return MODEL_().features.slice(1).map(k => f[k]);
  }
  const MODEL_ = () => root.MODEL;
  function rawLogits(x) {
    const M = MODEL_(), K = M.edges.length - 1, out = [];
    for (let k = 0; k < K; k++) {
      let z = M.base;
      for (const t of M.trees) {
        let n = t[0];
        while (n.length > 1) { const v = n[0] === 0 ? k : x[n[0] - 1]; n = t[(Number.isNaN(v) ? n[2] : v <= n[1]) ? n[3] : n[4]]; }
        z += n[0];
      }
      out.push(z);
    }
    return out;
  }
  function hazards(x, cal) { const M = MODEL_(), c = cal || M; return rawLogits(x).map((z, k) => sig(c.slope * z + c.offsets[k])); }

  /** P(still waiting) for each of the next `days` days, given it has already waited `waited` days since listing.
      The training data gives bands (day 0, 1-7, 8-30, 31-90), so the rate is steady inside each one. After day 90 there is no data, and the last rate is kept. */
  function curve(pet, waited, cal, days = 91) {
    const E = MODEL_().edges, h = hazards(features(pet), cal), K = h.length, out = [1];
    let s = 1;
    for (let d = 0; d < days - 1; d++) {
      const t = waited + d; let k = 0; while (k < K - 1 && t >= E[k + 1]) k++;
      s *= Math.pow(1 - h[k], 1 / (E[k + 1] - E[k])); out.push(s);
    }
    return out;
  }
  const sum = a => a.reduce((x, y) => x + y, 0);
  const expectedDays = (c, cap) => sum(c.slice(0, cap));

  /** Money forecast. items: [{curve, pledges:[{rate, capLeft, wait}]}], where wait = days until the pledge starts. Several pledges on one pet rise and fall together. */
  function forecast(items, horizon = 60) {
    let mean = 0, v = 0, max = 0;
    for (const it of items) {
      const R = []; for (let d = 0; d < horizon; d++) R.push(sum(it.pledges.filter(p => d >= (p.wait || 0) && d < (p.wait || 0) + p.capLeft).map(p => p.rate)));
      let m = 0, m2 = 0, before = 0;
      R.forEach((r, d) => { m += r * it.curve[d]; m2 += r * it.curve[d] * (r + 2 * before); before += r; });
      mean += m; v += Math.max(0, m2 - m * m); max += before;
    }
    const w = 1.2816 * 1.54 * Math.sqrt(v);          // widened: pets listed together share good and bad months (measured on Austin's dated records)
    return { mean, low: Math.max(0, mean - w), high: Math.min(max, mean + w), max };
  }

  /** Local tuning from a rescuer's own past listings: [{pet, days, left}] -> {slope, offsets}. Newton steps on a shrunken logistic fit. */
  function recalibrate(rows, lam = 20) {
    const M = MODEL_(), E = M.edges, K = E.length - 1, data = [];
    for (const r of rows) {
      const z = rawLogits(features(r.pet)).map((v, k) => M.slope * v + M.offsets[k]); // start from the shipped calibration
      for (let k = 0; k < K; k++) { if (r.days < E[k]) break; const stay = r.days >= E[k + 1]; if (!stay && !r.left) break; data.push([z[k], k, stay ? 0 : 1]); if (!stay) break; }
    }
    const P = K + 2, p = Array(P).fill(0); p[0] = 1;
    const pen = i => i === 1 ? 1e-6 : lam, prior = i => i === 0 ? 1 : 0;
    const loss = q => sum(data.map(([z, k, y]) => { const e = q[0] * z + q[1] + q[2 + k]; return Math.max(e, 0) + Math.log1p(Math.exp(-Math.abs(e))) - y * e; })) + sum(q.map((v, i) => pen(i) / 2 * (v - prior(i)) ** 2));
    for (let it = 0; it < 50; it++) {
      const g = p.map((v, i) => pen(i) * (v - prior(i))), H = p.map((_, i) => p.map((_, j) => i === j ? pen(i) : 0));
      for (const [z, k, y] of data) {
        const m = sig(p[0] * z + p[1] + p[2 + k]), w = m * (1 - m), ix = [[0, z], [1, 1], [2 + k, 1]];
        for (const [a, xa] of ix) { g[a] += (m - y) * xa; for (const [b, xb] of ix) H[a][b] += w * xa * xb; }
      }
      const s = solve(H, g); let t = 1; const l0 = loss(p);
      while (t > 1e-4 && loss(p.map((v, i) => v - t * s[i])) > l0) t /= 2;
      for (let i = 0; i < P; i++) p[i] -= t * s[i];
      if (Math.max(...s.map(Math.abs)) < 1e-7) break;
    }
    return { slope: p[0] * M.slope, offsets: p.slice(2).map((v, k) => p[0] * M.offsets[k] + v + p[1]) };
  }
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let q = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[q][i])) q = r; [M[i], M[q]] = [M[q], M[i]];
      for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  root.UH = { features, rawLogits, hazards, curve, expectedDays, forecast, recalibrate, sum };
  if (typeof module !== 'undefined') module.exports = root.UH;
})(typeof window !== 'undefined' ? window : globalThis);
