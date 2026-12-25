'use strict';
const CHECKIN_DAYS = 7, MAX_RATE = 50, BURST = 6, KEY = 'until-home-v2', OUT = [, [1, 7], [8, 30], [31, 90]];

/* ---------- state ---------- */
const rand = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return ((h >>> 0) % 1e6 + .5) / 1e6; };
/** The real records say which band a pet was adopted in, so the exact day inside the band is drawn once, at random. Band 4: not adopted by day 90. */
const homeDay = p => { const r = OUT[p.band]; return r ? r[0] + Math.floor(rand(p.id + 'day') * (r[1] - r[0] + 1)) : Infinity; };
const LIVE = { waited: 0, status: 'waiting', lastCheck: 0 };
const REAL = DEMO.map((p, i) => ({ ...p, coat: COATS[p.color] || 'grey', photo: 1, slow: i === 3 ? 1 : 0 })), realById = Object.fromEntries(REAL.map(p => [p.id, p]));
const fresh = () => ({ day: 0, pets: REAL.map(p => ({ ...p, ...LIVE })), pledges: [], news: [], cal: null, calN: 0, seq: 1, times: [] });
/** Saved data can be damaged or edited, so rebuild it field by field and keep only valid values. */
function clean(raw) {
  const n = (v, lo, hi, d) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d, int = (v, lo, hi, d) => Math.floor(n(v, lo, hi, d)), str = (v, max) => String(v ?? '').slice(0, max), bit = v => v === 1 ? 1 : v === 0 ? 0 : null, one = (v, list, d) => list.includes(v) ? v : d, arr = v => Array.isArray(v) ? v.slice(0, 2000).filter(x => x && typeof x === 'object') : [];
  const out = { ...fresh(), day: int(raw.day, 0, 1e5, 0), seq: int(raw.seq, 1, 1e9, 1), times: Array.isArray(raw.times) ? raw.times.filter(Number.isFinite).slice(-50) : [] }, ids = new Set();
  const live = p => ({ waited: int(p.waited, 0, 1e5, 0), status: one(p.status, ['waiting', 'adopted', 'other'], 'waiting'), lastCheck: int(p.lastCheck, 0, 1e5, 0) });
  out.pets = arr(raw.pets).filter(p => /^[a-z0-9]{1,20}$/i.test(p.id) && !ids.has(p.id) && ids.add(p.id)).map(p => Object.hasOwn(realById, p.id) ? { ...realById[p.id], ...live(p) }
    : { id: p.id, name: str(p.name, 24) || 'Pet', dog: p.dog ? 1 : 0, age_months: p.age_months == null ? null : n(p.age_months, 0, 480, null), breed: str(p.breed, 60), coat: one(p.coat, Object.keys(FUR), 'grey'), ...Object.fromEntries(['male', 'female', 'neutered', 'injury', 'black'].map(k => [k, bit(p[k])])), quantity: int(p.quantity, 1, 20, 1), photos: int(p.photos, 0, 30, 0), ...live(p) });
  if (!REAL.every(p => ids.has(p.id))) return fresh();
  out.pledges = arr(raw.pledges).filter(x => ids.has(x.pet) && Number.isInteger(x.id)).map(x => ({ id: x.id, pet: x.pet, rate: int(x.rate, 1, MAX_RATE, 1), from: int(x.from, 0, 1e5, 0), billed: int(x.billed, 0, TURN, 0), status: one(x.status, ['active', 'done', 'full', 'stopped'], 'stopped'), mine: !!x.mine, tip: !!x.tip, passed: !!x.passed, by: str(x.by, 30), gift: str(x.gift, 24) }));
  out.news = arr(raw.news).filter(x => out.pledges.some(y => y.id === x.pledge) && ids.has(x.pet)).map(x => ({ pet: x.pet, pledge: x.pledge, kind: one(x.kind, ['adopted', 'other', 'full'], 'other') }));
  out.seq = Math.max(out.seq, 1 + Math.max(0, ...out.pledges.map(x => x.id)));
  const c = raw.cal; if (c && Number.isFinite(c.slope) && Array.isArray(c.offsets) && c.offsets.length === MODEL.edges.length - 1 && c.offsets.every(Number.isFinite)) { out.cal = { slope: c.slope, offsets: c.offsets }; out.calN = int(raw.calN, 0, 5000, 0); }
  return out;
}
const load = () => { try { const raw = JSON.parse(localStorage.getItem(KEY)); return raw && typeof raw === 'object' ? clean(raw) : fresh(); } catch { return fresh(); } };
let S = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: keep going in memory */ } };
const amt = x => x.rate * (x.tip ? 1.1 : 1), pet = id => S.pets.find(p => p.id === id), waiting = () => S.pets.filter(p => p.status === 'waiting');
const curveOf = p => UH.curve(p, p.waited, S.cal), active = id => S.pledges.filter(x => x.status === 'active' && (!id || x.pet === id));
const paused = p => S.day - p.lastCheck > CHECKIN_DAYS, cost = p => p.dog ? CARE.dog : CARE.cat;
const slots = p => active(p.id).map(x => ({ rate: x.rate, capLeft: TURN - x.billed, wait: Math.max(0, x.from - S.day) }));
const covered = (p, d = 0) => UH.sum(slots(p).filter(s => d >= s.wait && d < s.wait + s.capLeft).map(s => s.rate));
/** Care cost we expect over 90 days that no pledge covers yet. */
const need = p => { const c = curveOf(p); let t = 0; for (let d = 0; d < 90; d++) t += c[d] * Math.max(0, cost(p) - covered(p, d)); return t; };
const neediest = not => waiting().filter(p => p.id !== not && !paused(p) && !active(p.id).some(x => x.mine)).sort((a, b) => need(b) - need(a))[0];
const toast = t => { $('#toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 4200); };
const copy = t => (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied. Paste it anywhere.'), () => toast(t));

/* ---------- the clock ---------- */
function finish(p, status) { p.status = status; for (const x of active(p.id)) { x.status = 'done'; note(x, p, status); } }
function step() {
  S.day++;
  for (const p of S.pets) {
    if (p.status !== 'waiting') continue;
    if (!p.slow) p.lastCheck = S.day;                              // demo rescuers check in, except one late example
    const c = p.photo ? 1 : UH.curve(p, p.waited, S.cal, 2)[1]; p.waited++;
    for (const x of active(p.id)) if (x.from < S.day && !paused(p)) { x.billed++; if (x.billed >= TURN) { x.status = 'full'; note(x, p, 'full'); } }
    if (p.photo ? p.waited >= homeDay(p) : rand(p.id + ':' + S.day) > c) finish(p, 'adopted');   // real pets follow their real record; pets you add follow the model's odds
  }
}
function note(x, p, kind) { if (x.mine) S.news.unshift({ pet: p.id, pledge: x.id, kind }); }

/* ---------- pieces ---------- */
const img = p => p.photo ? `<img src="pets/${esc(p.id)}.jpg" alt="${esc(p.name)}, a ${p.dog ? 'dog' : 'cat'}">` : pic(p);
const box = (p, k = 'face') => `<div class="${k}" style="background:${(FUR[p.coat] || FUR.grey)[2]}">${img(p)}</div>`;
const about = p => `${p.dog ? 'Dog' : 'Cat'}, ${age(p.age_months ?? NaN)}`, listed = p => p.waited ? `waiting ${pl(p.waited, 'day')}` : 'listed today';
const say = (p, c) => p.waited > 90 ? `${esc(p.name)} has waited more than 90 days. Our records stop there, so we can't give fair odds.` : `<b>${in100(1 - c[TURN])} in 100</b> pets like ${esc(p.name)} are adopted in the next 30 days.`;
const meter = p => { const n = covered(p), k = cost(p); return `<p class="pay">${rm(n)} of ${rm(k)} a day covered</p><div class="meter" role="img" aria-label="${rm(n)} of ${rm(k)} daily care covered"><b style="width:${Math.min(100, n / k * 100)}%"></b></div>`; };
const late = '<span class="tag warn">Paused: rescuer check-in is late</span>';
function card(p) {
  const c = curveOf(p), mine = active(p.id).some(x => x.mine);
  return `<article class="pet">${box(p, 'pic')}<div class="body"><div class="name"><h3>${esc(p.name)}</h3><span>${about(p)}</span></div><p class="say">${say(p, c)}</p><p>${esc(listed(p))[0].toUpperCase() + esc(listed(p)).slice(1)}</p>${meter(p)}
  ${paused(p) ? `<p>${late}</p><button disabled>Turns paused</button>` : `<button class="mint" data-pledge="${esc(p.id)}">${mine ? 'Add another turn' : 'Take a turn'}</button>`}</div></article>`;
}
const takers = p => [0, 1, 2].map(t => { const r = covered(p, t * TURN), me = active(p.id).some(x => x.mine && x.from <= S.day + t * TURN && x.from + TURN > S.day + t * TURN); return r ? `${me ? 'You: ' : ''}${rm(r)} a day` : ''; });

const VIEWS = {
  pets() {
    const list = waiting().sort((a, b) => need(b) - need(a)), hero = list.find(p => p.photo && !paused(p) && p.waited <= 90) || list[0], q = hero && curveOf(hero);
    return `<section class="hero"><div class="words"><h1>A little each day, until they're home.</h1><p>Take a 30-day turn caring for a rescue pet, from RM1 a day. You stop paying the day they're adopted. If they're still waiting, the next person takes over.</p></div></section>
    ${hero ? `<div class="feature">${box(hero, 'photo')}<div><span class="tag sun">Needs the most help now</span><h2>${esc(hero.name)}</h2><p class="sub">${about(hero)}, ${listed(hero)}</p><p>${say(hero, q)}</p>${relay(q, -1, takers(hero))}${LEGEND}${meter(hero)}<div class="actions"><button data-pledge="${esc(hero.id)}">Take a turn for ${esc(hero.name)}</button></div></div></div>` : ''}
    <section><div class="bar"><h2>Waiting for a home</h2><p class="key">Pets with the most uncovered care come first</p></div>${list.length ? `<div class="pets">${list.filter(p => p !== hero).map(card).join('')}</div>` : '<div class="panel"><p>Every pet in this demo is home. Press “Start over” to begin again.</p></div>'}</section>`;
  },
  mine() {
    const m = S.pledges.filter(x => x.mine), paid = UH.sum(m.map(x => amt(x) * x.billed)), home = new Set(m.filter(x => x.status === 'done' && x.billed && pet(x.pet).status === 'adopted').map(x => x.pet)).size;
    if (!m.length) return `<h1>My turns</h1><div class="panel" style="margin-top:22px"><p>You haven't taken a turn yet. Choose a pet, then use “Skip 7 days ahead” to see what happens.</p><div class="actions"><a class="btn" href="#pets" style="text-decoration:none">See the pets</a></div></div>`;
    const news = S.news.map(n => {
      const p = pet(n.pet), x = S.pledges.find(y => y.id === n.pledge); if (!p || !x) return ''; const nm = esc(p.name), sum = rm(amt(x) * x.billed), nx = !x.passed && neediest(p.id), never = amt(x) * (TURN - x.billed);
      const t = n.kind === 'full' ? [`Your turn for ${nm} is done`, `You cared for ${nm} for 30 days and paid ${sum}. Payments have stopped. ${p.status === 'waiting' ? `${nm} is still waiting, so someone needs to take the next turn.` : `${nm} has since ${p.status === 'adopted' ? 'been adopted' : 'left the site'}.`}`]
        : n.kind === 'other' ? [`${nm} is no longer listed`, `Your turn has ended and you paid ${sum}. Thank you for caring for ${nm}.`]
          : x.billed ? [`${nm} has been adopted!`, `You cared for ${nm} for ${pl(x.billed, 'day')} and paid ${sum}. The other ${rm(never)} will never be charged.`] : [`${nm} was adopted before your turn`, `You were standing by, but you weren't needed. You paid nothing.`];
      const b = [n.kind === 'full' && p.status === 'waiting' && !paused(p) ? `<button class="small" data-pledge="${esc(p.id)}">Take another turn</button><button class="small quiet" data-ask="${esc(p.id)}">Ask a friend to take over</button>` : '', nx && n.kind === 'adopted' ? `<button class="small" data-pledge="${esc(nx.id)}" data-from="${x.id}">Pass it on to ${esc(nx.name)}</button>` : '', n.kind === 'adopted' && x.billed ? `<button class="small quiet" data-card="${x.id}">Save a card to share</button>` : ''].join('');
      return `<div class="panel news ${n.kind === 'adopted' ? 'happy' : 'gentle'}">${box(p)}<div class="txt"><h2>${t[0]}</h2><p>${t[1]}</p>${b ? `<div class="actions">${b}</div>` : ''}</div></div>`;
    }).join('');
    const chain = [...new Set(m.map(x => x.pet))].map(pet), status = x => { const p = pet(x.pet); return x.status === 'active' ? paused(p) ? '<span class="tag warn">Paused, not charging</span>' : x.from > S.day ? `<span class="tag">Standing by, starts in ${pl(x.from - S.day, 'day')}</span>` : '<span class="tag">Caring now</span>' : { done: `<span class="tag sun">${p.status === 'adopted' ? 'Adopted' : 'No longer listed'}</span>`, full: '<span class="tag sun">Turn finished</span>', stopped: 'Stopped by you' }[x.status]; };
    return `<h1>My turns</h1><div style="margin-top:24px">${news}</div><div class="panel chain"><h2>Your care chain</h2><div class="links">${chain.map(p => `<figure>${box(p)}<figcaption>${esc(p.name)}<small>${p.status === 'adopted' ? 'Adopted' : p.status === 'other' ? 'Left' : 'Waiting'}</small></figcaption></figure>`).join('<span class="to" aria-hidden="true"></span>')}</div></div>
    <div class="split" style="margin-top:22px"><div class="panel"><p class="key">Paid so far (simulated)</p><div class="big g">${rm(paid)}</div></div><div class="panel"><p class="key">Pets you helped until adoption</p><div class="big">${home}</div></div></div><h2 style="margin:34px 0 16px">All your turns</h2>
    <div class="panel scroll"><table><thead><tr><th>Pet</th><th class="n">Per day</th><th class="n">Days paid</th><th class="n">Paid</th><th class="n">Most you can pay</th><th>Status</th><th><span class="vh">Action</span></th></tr></thead><tbody>${m.map(x => `<tr><td>${esc(pet(x.pet).name)}</td><td class="n">${rm(amt(x))}</td><td class="n">${x.billed} of ${TURN}</td><td class="n">${rm(amt(x) * x.billed)}</td><td class="n">${rm(amt(x) * TURN)}</td><td>${status(x)}${x.gift ? ` <button class="small quiet" data-gift="${x.id}">Gift card</button>` : ''}</td><td>${x.status === 'active' ? `<button class="small quiet" data-stop="${x.id}">Stop</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  },
  desk() {
    const w = waiting(), items = w.filter(p => !paused(p)).map(p => ({ curve: curveOf(p), pledges: slots(p) })).filter(i => i.pledges.length), f = UH.forecast(items);
    return `<h1>Rescuer desk</h1><p>For shelters and people who rescue at home. List a pet, put the turns on your own page, and see what money to expect.</p>
    <div class="split wide" style="margin-top:22px"><form class="panel stack" id="add" autocomplete="off"><h2>List a pet</h2><div class="form">
      <div><label for="f-name">Name</label><input id="f-name" name="name" maxlength="24" required></div><div><label for="f-dog">Animal</label><select id="f-dog" name="dog"><option value="0">Cat</option><option value="1">Dog</option></select></div>
      <div><label for="f-age">Age in months</label><input id="f-age" name="age_months" type="number" min="0" max="300" step="1" placeholder="Unknown"></div><div><label for="f-breed">Breed</label><select id="f-breed" name="breed"></select></div>
      <div><label for="f-sex">Sex</label><select id="f-sex" name="sex"><option value="">Unknown</option><option value="f">Female</option><option value="m">Male</option></select></div><div><label for="f-coat">Coat</label><select id="f-coat" name="coat">${Object.keys(FUR).map(k => `<option value="${k}">${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></div>
      <div><label for="f-photos">Photos</label><input id="f-photos" name="photos" type="number" min="0" max="30" value="3" required></div><div><label for="f-wait">Days already listed</label><input id="f-wait" name="waited" type="number" min="0" max="3650" value="0" required></div></div>
      <div class="form"><label class="check"><input type="checkbox" name="neutered"> Neutered</label><label class="check"><input type="checkbox" name="injury"> Sick or injured</label></div>
      <p class="err" role="alert"></p><div class="actions"><button>List this pet</button><button type="button" class="quiet" id="embed">Copy code for my page</button></div></form>
      <div class="tray" id="live" aria-live="polite"></div></div>
    <div class="split"><div class="panel"><h2>Money expected in 60 days</h2>${f.max ? `<div class="big g" style="margin-top:12px">${rm(Math.round(f.mean))}</div><p>Likely between <b>${rm(Math.round(f.low))}</b> and <b>${rm(Math.round(f.high))}</b>. Pledged at most: ${rm(Math.round(f.max))}.</p><p class="key">The width of this range was learned on dated records from another country, so check it on your own.</p>` : '<p>No active turns yet. Take a turn or add a sponsor fund to see the forecast.</p>'}</div>
      <form class="panel stack" id="pot"><h2>Spread a sponsor's fund</h2><p>A business gives one amount. It is shared by how much care each pet is likely to need that nobody has covered. It can never overspend.</p><div class="form"><div><label for="pot-n">Sponsor name</label><input id="pot-n" name="n" maxlength="30" value="Demo Pet Shop" required></div><div><label for="pot-a">Amount in RM</label><input id="pot-a" name="a" type="number" min="30" max="100000" value="900" required></div></div><button>Spread the fund</button></form></div>
    <div class="panel" style="margin-bottom:20px"><h2>Pets in care</h2><p class="key">If a rescuer doesn't confirm a pet is still waiting for ${CHECKIN_DAYS} days, charging pauses. When a stay is longer than 9 in 10 similar pets, a new dated photo is needed.</p><div class="tablewrap"><table><thead><tr><th>Pet</th><th class="n">Days listed</th><th class="n">Covered a day</th><th class="n">Uncovered, 90 days</th><th>Check</th><th><span class="vh">Action</span></th></tr></thead><tbody>${w.map(p => `<tr><td>${esc(p.name)}</td><td class="n">${p.waited}</td><td class="n">${rm(covered(p))}</td><td class="n">${rm(Math.round(need(p)))}</td><td>${paused(p) ? '<span class="tag warn">Check-in late, charging paused</span>' : p.waited > 90 || UH.curve(p, 0, S.cal)[p.waited] < .1 ? '<span class="tag warn">Long stay, ask for a photo</span>' : '<span class="tag">Confirmed</span>'}</td><td>${paused(p) ? `<button class="small" data-check="${esc(p.id)}">Still here</button>` : `<button class="small quiet" data-left="${esc(p.id)}">Adopted</button> <button class="small quiet" data-gone="${esc(p.id)}">Left another way</button>`}</td></tr>`).join('')}</tbody></table></div></div>
    <form class="panel stack" id="tune"><h2>Tune to your own rescue</h2><p>Your pets may be adopted faster or slower than average. Paste past listings, one per line: <b>animal, age in months, breed, days listed, adopted (1) or still waiting (0)</b>. We suggest at least 300.</p><label for="csv">Past listings</label><textarea id="csv" rows="6" style="width:100%;font:15px/1.4 ui-monospace,Consolas,monospace" placeholder="cat,24,Domestic Short Hair,14,1"></textarea>
      <p class="err" role="alert"></p><div class="actions"><button>Tune predictions</button><button type="button" class="quiet" id="sample">Fill with 300 made-up listings</button>${S.cal ? '<button type="button" class="quiet" id="untune">Remove tuning</button>' : ''}</div><p>${S.cal ? `Tuned with ${S.calN} listings. All predictions now use your pace.` : 'Not tuned yet.'}</p></form>`;
  },
  numbers() { return NUMBERS; }
};

/* ---------- take-a-turn dialog ---------- */
const dlg = $('#dlg');
function openPledge(id, from) {
  const p = pet(id); if (!p || p.status !== 'waiting' || paused(p)) return; const c = curveOf(p), old = from && S.pledges.find(x => x.id === +from), rates = [...new Set([1, 2, 5, ...(old ? [old.rate] : [])])].sort((a, b) => a - b), opened = Date.now();
  const nowEnds = Math.max(0, ...active(p.id).filter(x => x.mine).map(x => x.from + TURN - S.day)), first = Math.min(2, Math.ceil(nowEnds / TURN));     // your next free turn
  dlg.innerHTML = `<form novalidate><div class="dlg-head">${box(p)}<div><h2 id="dlgTitle">Take a turn for ${esc(p.name)}</h2><p>${about(p)}, ${listed(p)}. Ends when ${esc(p.name)} is adopted.</p></div><button type="button" class="small quiet" data-close>Close</button></div>
  <fieldset><legend>How much a day?</legend><div class="opts">${rates.map(r => `<label><input type="radio" name="rate" value="${r}" ${r === (old ? old.rate : 2) ? 'checked autofocus' : ''}>${rm(r)}</label>`).join('')}<label><input type="radio" name="rate" value="x">Other</label></div><div id="other" hidden style="margin-top:8px"><label for="rx">Amount in RM, 1 to ${MAX_RATE}</label><input id="rx" name="rx" type="number" min="1" max="${MAX_RATE}" step="1"></div></fieldset>
  <fieldset><legend>Which 30-day turn?</legend><div class="opts wide">${[0, 1, 2].map(t => `<label><input type="radio" name="turn" value="${t}" ${t === first ? 'checked' : ''}>${t ? `Stand by for turn ${t + 1}` : 'Start now'}<small>${t ? `${in100(c[t * TURN])} in 100 chance you're needed` : 'Turn 1'}</small></label>`).join('')}</div></fieldset>
  <div id="see"></div>
  <fieldset><legend>Pay with (simulated)</legend><div class="opts wide">${['Online banking', 'E-wallet', 'Card'].map((t, i) => `<label><input type="radio" name="pay" ${i ? '' : 'checked'}>${t}</label>`).join('')}</div></fieldset>
  <div style="margin-top:16px"><label for="gift">Is this a gift? Add their name (optional)</label><input id="gift" name="gift" maxlength="24" autocomplete="off"></div>
  <label class="check" style="margin-top:14px"><input type="checkbox" name="tip"> Add 10% to help run PetFinder.my</label><div class="trap" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
  <p class="err" role="alert"></p><div class="actions"><button>Take this turn</button></div><p class="key">Charged once, when your turn ends, so small amounts aren't lost to fees. You can stop any time.</p></form>`;
  const F = $('form', dlg), read = () => ({ rate: F.rate.value === 'x' ? +F.rx.value : +F.rate.value, turn: +F.turn.value, tip: F.tip.checked });
  const draw = () => { $('#other', dlg).hidden = F.rate.value !== 'x'; const { rate, turn, tip } = read(), k = tip ? 1.1 : 1, ok = rate >= 1 && rate <= MAX_RATE, days = UH.sum(c.slice(turn * TURN, (turn + 1) * TURN)); $('#see', dlg).innerHTML = `<div class="tray">${relay(c, turn)}${LEGEND}</div><div class="sumline"><div><span>On average, this turn costs</span><strong>${ok ? rm(Math.round(rate * k * days)) : '-'}</strong></div><div><span>You'll never pay more than</span><strong>${ok ? rm(rate * k * TURN) : '-'}</strong></div></div>`; };
  F.addEventListener('input', draw); draw();
  F.addEventListener('submit', e => {
    e.preventDefault(); const { rate, turn, tip } = read(), err = m => $('.err', dlg).textContent = m, now = Date.now(); S.times = S.times.filter(t => now - t < 600000);
    if (!Number.isInteger(rate) || rate < 1 || rate > MAX_RATE) return err(`Enter a whole amount from RM1 to RM${MAX_RATE}.`);
    if (F.website.value || now - opened < 800) return err('That was too fast for us to accept. Please try again.');
    if (S.times.length >= BURST) return err(`You can take ${BURST} turns in 10 minutes. Please wait a little.`);
    S.times.push(now); S.pledges.push({ id: S.seq++, pet: id, rate, from: S.day + turn * TURN, billed: 0, status: 'active', mine: true, tip, gift: F.gift.value.trim().slice(0, 24) }); if (old) old.passed = true; save(); dlg.close(); render(); toast(`${turn ? "You're standing by" : 'Your turn has started'} for ${p.name}. No real money was taken.`);
  });
  dlg.showModal();
}

/* ---------- picture cards: always a drawing, so PetFinder.my photos are never handed out for download ---------- */
function saveCard(p, title, line, file) {
  const im = new Image(); im.onload = async () => {
    try { await document.fonts.load('700 90px Fraunces'); } catch { /* fall back to a system font */ }
    const v = document.createElement('canvas'), g = v.getContext('2d'); v.width = v.height = 1080; g.fillStyle = '#ffeed6'; g.fillRect(0, 0, 1080, 1080); g.fillStyle = '#00523c'; g.fillRect(0, 900, 1080, 180); g.drawImage(im, 310, 402, 460, 498);
    g.textAlign = 'center'; g.fillStyle = '#16211d'; let s = 92; do g.font = `700 ${s}px Fraunces, Georgia, serif`; while (g.measureText(title).width > 980 && (s -= 4) > 30); g.fillText(title, 540, 190);
    s = 40; do g.font = `600 ${s}px Jakarta, sans-serif`; while (g.measureText(line).width > 980 && (s -= 2) > 18); g.fillText(line, 540, 275); g.fillStyle = '#fff'; g.font = '700 46px Fraunces, Georgia, serif'; g.fillText('Until Home', 540, 975); g.font = '500 30px Jakarta, sans-serif'; g.fillText('A little each day, until they\'re home. (Demo)', 540, 1028);
    v.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Card saved.'); });
  };
  im.src = 'data:image/svg+xml,' + encodeURIComponent(pic(p));
}

/* ---------- rescuer desk behaviour ---------- */
const BREEDS = { 0: ['Domestic Short Hair', 'Domestic Medium Hair', 'Domestic Long Hair', 'Siamese', 'Persian', 'Maine Coon'], 1: ['Mixed Breed', 'Labrador Retriever', 'German Shepherd Dog', 'Golden Retriever', 'Shih Tzu', 'Poodle', 'Terrier', 'Siberian Husky', 'Beagle'] };
function fromForm(F) { const v = n => F[n].value; return { name: v('name').trim(), dog: +v('dog'), age_months: v('age_months') === '' ? null : Math.max(0, +v('age_months')), male: v('sex') ? +(v('sex') === 'm') : null, female: v('sex') ? +(v('sex') === 'f') : null, breed: v('breed'), coat: v('coat'), black: +(v('coat') === 'black'), neutered: +F.neutered.checked, injury: +F.injury.checked, quantity: 1, photos: Math.min(30, Math.max(0, Math.floor(+v('photos') || 0))), waited: Math.max(0, Math.floor(+v('waited') || 0)) }; }
function bindDesk() {
  const F = $('#add'), breeds = () => F.breed.innerHTML = BREEDS[F.dog.value].map(b => `<option>${b}</option>`).join('');
  const live = () => { const p = fromForm(F), c = curveOf(p); $('#live').innerHTML = `<div class="who">${box(p)}<h2>${esc(p.name || 'This pet')}</h2></div><p>${p.waited > 90 ? say({ ...p, name: p.name || 'This pet' }, c) : `<b>${in100(1 - c[30])} in 100</b> similar pets are adopted in 30 days, and <b>${in100(1 - c[90])} in 100</b> in 90 days.`}</p>${relay(c)}${LEGEND}<p style="margin-top:14px">Care over 90 days is likely to cost about <b>${rm(Math.round(cost(p) * UH.sum(c.slice(0, 90))))}</b>.</p>`; };
  breeds(); live(); F.dog.addEventListener('change', breeds); F.addEventListener('input', live); F.addEventListener('change', live);
  F.addEventListener('submit', e => { e.preventDefault(); const p = fromForm(F); if (!p.name) return $('.err', F).textContent = 'Give the pet a name.'; if (S.pets.length >= 500) return $('.err', F).textContent = 'This demo holds up to 500 pets.'; S.pets.push({ ...p, id: 'n' + S.seq++, status: 'waiting', lastCheck: S.day }); save(); render(); toast(`${p.name} is now listed.`); });
  $('#embed').addEventListener('click', () => { const p = fromForm(F), q = new URLSearchParams({ name: p.name || 'This pet', dog: p.dog, breed: p.breed, coat: p.coat, photos: p.photos, waited: p.waited, neutered: p.neutered, injury: p.injury }); if (p.age_months !== null) q.set('age', p.age_months); if (p.male !== null) q.set('sex', p.male ? 'm' : 'f'); copy(`<iframe src="${new URL('embed.html', location.href).href}?${q}" title="Care turns for ${(p.name || 'this pet').replace(/[<>"&]/g, '')}" width="100%" height="330" style="border:0"></iframe>`); });
  $('#pot').addEventListener('submit', e => {
    e.preventDefault(); const G = e.target, start = Math.floor(+G.a.value); if (!(start >= 30)) return; let pot = start;
    const list = waiting().filter(p => !paused(p) && cost(p) - covered(p) >= 1).map(p => [p, need(p)]).sort((a, b) => b[1] - a[1]), all = UH.sum(list.map(x => x[1])), plan = [];
    for (const [p, w] of list) { const gap = Math.floor(cost(p) - covered(p)), rate = Math.min(gap, Math.floor(start * w / all / TURN), Math.floor(pot / TURN)); plan.push({ p, rate, gap }); pot -= rate * TURN; }   // each pet's share follows its likely uncovered care
    for (let more = true; more;) { more = false; for (const x of plan) if (x.rate < x.gap && TURN <= pot) { x.rate++; pot -= TURN; more = true; } }                       // hand out what rounding left over
    const done = plan.filter(x => x.rate); for (const x of done) S.pledges.push({ id: S.seq++, pet: x.p.id, rate: x.rate, from: S.day, billed: 0, status: 'active', mine: false, by: G.n.value.slice(0, 30) });
    save(); render(); toast(done.length ? `${rm(start - pot)} set aside for ${pl(done.length, 'pet')}. ${rm(pot)} left unspent.` : 'Every pet is already covered for now.');
  });
  const T = $('#tune');
  $('#sample').addEventListener('click', () => { const slow = { slope: MODEL.slope, offsets: MODEL.offsets.map(o => o - .6) }, out = []; for (let i = 0; i < 300; i++) { const dog = i % 2, a = [2, 4, 9, 24, 60, 100][i % 6], b = BREEDS[dog][i % 4], c = UH.curve({ dog, age_months: a, breed: b }, 0, slow, 92), u = rand('s' + i); let d = 0; while (d < 91 && u < c[d + 1]) d++; out.push([dog ? 'dog' : 'cat', a, b, d, d < 91 ? 1 : 0].join(',')); } T.querySelector('textarea').value = out.join('\n'); });
  $('#untune')?.addEventListener('click', () => { S.cal = null; S.calN = 0; save(); render(); });
  T.addEventListener('submit', e => {
    e.preventDefault(); const rows = [], bad = [];
    T.querySelector('textarea').value.split(/\r?\n/).forEach((l, i) => { if (!l.trim()) return; const [a, y, b, d, z] = l.split(',').map(s => s.trim()); if (i === 0 && /animal|species/i.test(a)) return; if (!/^(cat|dog)$/i.test(a) || !(d !== '' && +d >= 0) || !/^[01]$/.test(z)) return bad.push(i + 1); rows.push({ pet: { dog: +/dog/i.test(a), age_months: y, breed: b }, days: +d, left: z === '1' }); });
    const err = $('.err', T); if (bad.length) return err.textContent = `Check line ${bad.slice(0, 5).join(', ')}. Each line needs: cat or dog, age, breed, days, 1 or 0.`; if (rows.length < 30) return err.textContent = `Add at least 30 listings. You have ${rows.length}.`;
    S.cal = UH.recalibrate(rows.slice(0, 5000)); S.calN = Math.min(rows.length, 5000); save(); render(); toast('Predictions tuned to your rescue.');
  });
}

/* ---------- the numbers ---------- */
const BANDS = [, 'Adopted in days 1 to 7', 'Adopted in days 8 to 30', 'Adopted in days 31 to 90', 'Not adopted by day 90'];
const truth = () => `<div class="panel scroll"><table><thead><tr><th>Pet</th><th class="n">We said: home in 30 days</th><th class="n">We said: home in 90 days</th><th>What really happened</th></tr></thead><tbody>${REAL.map(p => { const c = UH.curve(p, 0); return `<tr><td>${esc(p.name)}</td><td class="n">${in100(1 - c[30])} in 100</td><td class="n">${in100(1 - c[90])} in 100</td><td>${BANDS[p.band]}</td></tr>`; }).join('')}</tbody></table></div><p class="key">Some were wrong. One pet is a guess. Hundreds of pets are where the odds hold.</p>`;
const NUMBERS = `<h1>The numbers</h1><p>The model learned from 12,102 PetFinder.my listings in Malaysia. These results are from 2,891 other pets, listed by 1,119 rescuers it had never seen.</p>
<section><h2>Do the odds hold?</h2><p>We sorted the unseen pets into five equal groups by their predicted wait. "Said" is our prediction and "real" is what happened.</p><div class="panel scroll"><table><thead><tr><th>Predicted wait</th><th class="n">Home in 30 days: said</th><th class="n">Real</th><th class="n">Home in 90 days: said</th><th class="n">Real</th></tr></thead><tbody><!--GROUPS--><tr><td>Shortest</td><td class="n">72%</td><td class="n"><b>70%</b></td><td class="n">92%</td><td class="n"><b>88%</b></td></tr><tr><td>Short</td><td class="n">60%</td><td class="n"><b>59%</b></td><td class="n">84%</td><td class="n"><b>80%</b></td></tr><tr><td>Middle</td><td class="n">51%</td><td class="n"><b>53%</b></td><td class="n">76%</td><td class="n"><b>75%</b></td></tr><tr><td>Long</td><td class="n">40%</td><td class="n"><b>37%</b></td><td class="n">64%</td><td class="n"><b>60%</b></td></tr><tr><td>Longest</td><td class="n">27%</td><td class="n"><b>20%</b></td><td class="n">46%</td><td class="n"><b>37%</b></td></tr><!--/GROUPS--></tbody></table></div><p class="key">We are a little too hopeful for the pets who wait longest.</p></section>
<section><h2>Who should a sponsor back?</h2><p>A sponsor can cover one pet in five and wants to reach those who will still be waiting after 90 days. This is the share each method got right.</p><div class="panel bars"><!--FUND--><div class="hbar"><span>Choosing at random</span><b style="--w:32%"></b><strong>32%</strong></div><div class="hbar"><span>Backing the oldest</span><b style="--w:41%"></b><strong>41%</strong></div><div class="hbar"><span>Average by species and age</span><b style="--w:48%"></b><strong>48%</strong></div><div class="hbar us"><span>Until Home</span><b style="--w:63%"></b><strong>63%</strong></div><!--/FUND--></div></section>
<section><h2>Check us on the 12 pets in this demo</h2><p>These are real listings from the unseen group. We took the first that fitted, in order of their random ID codes.</p><div id="truth"><button type="button" class="mint" id="reveal">Show what really happened</button></div></section>
<section><h2>How accurate it is</h2><div class="panel scroll"><table><thead><tr><th>Method</th><th class="n">Error (Brier, lower is better)</th><th class="n">Finding long waits (AUC, 0.5 is chance)</th></tr></thead><tbody><!--ACC--><tr><td>Average by species</td><td class="n">0.212</td><td class="n">0.51</td></tr><tr><td>Average by species and age</td><td class="n">0.204</td><td class="n">0.63</td></tr><tr><td>Linear model</td><td class="n">0.199</td><td class="n">0.66</td></tr><tr class=us><td>Our model</td><td class="n">0.186</td><td class="n">0.73</td></tr><!--/ACC--></tbody></table></div></section>
<section><h2>Where it falls short</h2><p><b>It gives odds, not promises.</b> It can't foresee one pet's story.</p><p><b>We know the week, not the day.</b> The records only say days 1 to 7, 8 to 30, 31 to 90, or longer. Our amounts assume a steady pace inside each range. On 15,677 dated stays in Austin, Texas, that changed the cost of a 30-day turn by at most 0.6 days.</p><p><b>It stops at day 90.</b> After that we show no odds.</p><p><b>We haven't tested this with real donors.</b></p></section>
<section><h2>What it could raise</h2><p>For 1,000 monthly visitors taking turns at RM2 a day. The 21 days paid per turn comes from the test pets. The share who join, and who hand over to someone else, are our assumptions.</p><div class="panel scroll"><table><thead><tr><th>If this many visitors take a turn</th><th class="n">Nobody hands over</th><th class="n">Half hand over</th><th class="n">Every turn is handed over</th><th class="n">Hosting and predictions</th></tr></thead><tbody><!--MONEY--><tr><td>1%</td><td class="n">RM420</td><td class="n">RM600</td><td class="n">RM880</td><td class="n">RM0</td></tr><tr><td>2%</td><td class="n">RM850</td><td class="n">RM1,210</td><td class="n">RM1,760</td><td class="n">RM0</td></tr><tr><td>3%</td><td class="n">RM1,270</td><td class="n">RM1,810</td><td class="n">RM2,640</td><td class="n">RM0</td></tr><!--/MONEY--></tbody></table></div><p class="key">Before payment fees. A live version also needs a payment provider and a small server to record turns.</p></section>`;

/* ---------- wiring ---------- */
function render() {
  const v = Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : 'pets', y = scrollY; $('#main').innerHTML = VIEWS[v](); $('#today').textContent = `Day ${S.day}.`;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); if (v === 'desk') bindDesk(); scrollTo(0, y);
}
/** A link such as #turn-01c62e03b opens that pet, so a friend can take the next turn. */
function linked() { const m = /^#turn-([a-z0-9]{1,20})$/i.exec(location.hash); if (!m) return; const p = pet(m[1]); history.replaceState(null, '', '#pets'); render(); if (p && p.status === 'waiting' && !paused(p)) openPledge(p.id); else toast('That pet is no longer waiting. Here are others who are.'); }
// another tab changed the saved data: take its version, so two tabs never overwrite each other
addEventListener('storage', e => { if (e.key !== KEY && e.key !== null) return; S = load(); if (!document.activeElement?.closest('main form, dialog')) render(); });
addEventListener('hashchange', () => { if (location.hash.startsWith('#turn-')) return linked(); render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.pledge) openPledge(d.pledge, d.from); else if ('close' in d) dlg.close();
  else if (d.stop) { const x = S.pledges.find(y => y.id === +d.stop); if (x) x.status = 'stopped'; save(); render(); toast('Turn stopped. You won\'t be charged for further days.'); }
  else if (d.check) { pet(d.check).lastCheck = S.day; save(); render(); toast('Confirmed. Charging can continue.'); }
  else if (d.left || d.gone) { const p = pet(d.left || d.gone); finish(p, d.left ? 'adopted' : 'other'); save(); render(); toast(`${p.name} ${d.left ? 'was adopted' : 'is no longer listed'}. All turns have ended.`); }
  else if (d.ask) { const p = pet(d.ask); copy(`I just finished a 30-day turn caring for ${p.name}, who is still waiting for a home. Can you take the next one? You stop paying the day ${p.name} is adopted. ${location.origin}${location.pathname}#turn-${p.id}`); }
  else if (d.card) { const x = S.pledges.find(y => y.id === +d.card), p = x && pet(x.pet); if (p) saveCard(p, `${p.name} is home!`, `I helped care for ${p.name} for ${pl(x.billed, 'day')}.`, 'until-home-card.png'); }
  else if (d.gift) { const x = S.pledges.find(y => y.id === +d.gift), p = x && pet(x.pet); if (p) saveCard(p, `For ${x.gift}`, `A 30-day turn caring for ${p.name}, until ${p.name} is adopted.`, 'until-home-gift.png'); }
  else if (b.id === 'reveal') $('#truth').innerHTML = truth();
  else if (b.id === 'skip7') { const n = S.news.length; for (let i = 0; i < 7; i++) step(); save(); if (S.news.length > n && location.hash !== '#mine') location.hash = '#mine'; else render(); toast(S.news.length > n ? 'You have news about your pets.' : 'Seven days have passed.'); }
  else if (b.id === 'reset') { S = fresh(); save(); render(); toast('Demo restarted.'); }
});
render(); linked();
