'use strict';
/* Shared by the site and the listing widget. */
const $ = (s, r = document) => r.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const rm = v => 'RM' + (Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v).toLocaleString('en') : v.toFixed(2)), pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const TURN = 30, CARE = { cat: 5, dog: 8 };    // care cost per day in RM: a planning assumption, not measured
const FUR = { orange: ['#e88b2e', '#f6c27d', '#ffeccf'], brown: ['#79513a', '#b98c6d', '#e6efe9'], black: ['#30353b', '#59626b', '#dbe7ea'], white: ['#f7f7f3', '#dfe1da', '#bcdcd6'], grey: ['#8794a0', '#bec7cf', '#e8e4f2'], tan: ['#cfa06a', '#edd2ac', '#d8ebf2'] };
const COATS = [, 'black', 'brown', 'orange', 'tan', 'tan', 'grey', 'white'];           // PetFinder.my colour codes 1 to 7
function pic(p) {
  const [a, b] = FUR[p.coat] || FUR.grey, dark = p.coat === 'black' ? '#ffd35c' : '#22292b';
  const ears = p.dog ? `<path d="M31 42C14 40 12 66 22 78c9 3 14-9 15-22z" fill="${b}"/><path d="M89 42c17-2 19 24 9 36-9 3-14-9-15-22z" fill="${b}"/>`
    : `<path d="M28 52 30 17 55 36z" fill="${a}"/><path d="M92 52 90 17 65 36z" fill="${a}"/><path d="M34 40l1-14 11 9z" fill="${b}"/><path d="M86 40l-1-14-11 9z" fill="${b}"/>`;
  const extra = !p.dog && p.coat === 'orange' ? `<path d="M54 30v11M60 29v13M66 30v11" stroke="${b}" stroke-width="4" stroke-linecap="round"/>` : p.dog ? `<ellipse cx="60" cy="74" rx="19" ry="15" fill="${b}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 130" width="120" height="130" aria-hidden="true"><path d="M26 130c0-31 14-45 34-45s34 14 34 45z" fill="${a}" stroke="#22292b22"/>${p.dog ? '' : ears}<ellipse cx="60" cy="60" rx="34" ry="31" fill="${a}" stroke="#22292b22"/>${p.dog ? ears : ''}${extra}<circle cx="47" cy="57" r="4.6" fill="${dark}"/><circle cx="73" cy="57" r="4.6" fill="${dark}"/><path d="M55 67h10l-5 6z" fill="${p.coat === 'black' ? '#e5a3a9' : '#8d4a4f'}"/><path d="M60 73v3c-1 5-8 5-9 1m9-1c1 5 8 5 9 1" fill="none" stroke="${p.coat === 'black' ? '#dfe5e8' : '#22292b'}" stroke-width="2" stroke-linecap="round"/><path d="M37 91c14 9 32 9 46 0l1 7c-15 9-33 9-48 0z" fill="#ffb51f"/></svg>`;
}
const in100 = v => Math.min(99, Math.max(1, Math.round(v * 100)));
const age = m => !Number.isFinite(m) ? 'age unknown' : m < 12 ? pl(Math.max(1, Math.round(m)), 'month') : pl(Math.round(m / 12), 'year');
/** Three rows of 30 days. Greener = more likely to be home by then. `mine` marks the turn being chosen. */
function relay(c, mine = -1, names = []) {
  return `<div class="relay" role="img" aria-label="Chance of being adopted: ${[0, 1, 2].map(t => `${in100(1 - c[(t + 1) * TURN])} in 100 within ${(t + 1) * TURN} days`).join(', ')}">${[0, 1, 2].map(t => `<div class="turn${t === mine ? ' on' : ''}"><b>Turn ${t + 1}</b><span class="squares">${Array.from({ length: TURN }, (_, d) => `<i style="--o:${(1 - c[t * TURN + d + 1]).toFixed(2)}"></i>`).join('')}</span><small>${names[t] ? esc(names[t]) : t ? `needed: ${in100(c[t * TURN])} in 100` : 'starts now'}</small></div>`).join('')}</div>`;
}
const LEGEND = '<div class="legend"><span><i class="l"></i>Probably still waiting</span><span><i></i>Probably home</span></div>';
