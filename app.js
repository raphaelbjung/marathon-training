{
const $ = i => document.getElementById(i), P = Plan;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'], DOW = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const today = () => { const d = new Date(); return P.day(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const D = n => new Date(n*864e5), dow = P.dow;
const long = n => `${DOW[dow(n)]} ${D(n).getUTCDate()} ${MON[D(n).getUTCMonth()]}`;
const dm = n => `${D(n).getUTCDate()} ${MON[D(n).getUTCMonth()].slice(0,3)}`;
const dur = s => { const m = Math.round(s/60); return m < 60 ? m + ' min' : Math.floor(m/60) + ' h ' + String(m%60).padStart(2,'0') + ' min'; };
const kmf = k => String(Math.round(k*10)/10), ymOf = n => D(n).getUTCFullYear()*12 + D(n).getUTCMonth();
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

// ---- Data. Login and storage themselves are in src/cloud.js.
const Data = {
  mine:null,                                              // 'a' or 'b': the runner who is signed in
  open(onChange, onFail) {
    for (const [path, key] of [['people', 'people'], ['people/a/runs', 'a'], ['people/b/runs', 'b'], ['together', 'together']]) cloud.watch(path, (v, sure) => onChange(key, v, sure), onFail);
  },
  save:(path, v) => cloud.save(path, v),
  may(path) { const m = path.match(/^people\/(.)/); return !!this.mine && (!m || m[1] === this.mine); }   // the database rules check the same
};

const {BLANK, SETUP} = P;
const S = {people:{}, a:{}, b:{}, together:{}}, got = {};
let me = store.get('tc-me') === 'b' ? 'b' : 'a', view = 'home', mapView = null, area = 0, won = [], fresh = null, sel = null, ym = 0, showBoth = store.get('tc-both') === '1', dirty = false, busy = false, plan, plans = {};
const other = () => me === 'a' ? 'b' : 'a', cfg = p => P.settings(p, S.people[p]);
const ready = () => got.people && got.a && got.b && got.together, can = () => Data.mine === me && ready();
const nameOf = p => cfg(p).name;
const COLORS = [['Orange','#f4a768'],['Red','#ec7a6c'],['Yellow','#efcb7a'],['Rose','#eda6ac'],['Plum','#c9a0c4'],['Sand','#dcc7ab'],['Olive','#b9c088'],['Blue','#9dbdd0']];
const hexOf = p => { const v = S.people[p]?.accent; return COLORS.some(c => c[1] === v) ? v : null; };
const colorOf = p => hexOf(p) || (p === 'a' ? COLORS[0][1] : COLORS[hexOf('a') === COLORS[1][1] ? 0 : 1][1]);
const mix = (x, y, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(x.slice(i, i+2), 16)*k + parseInt(y.slice(i, i+2), 16)*(1-k)).toString(16).padStart(2, '0')).join('');
function paint(acc) {                                     // one colour gives the whole accent family
  const st = document.documentElement.style, set = (k, v) => st.setProperty(k, v);
  set('--blue', acc); set('--blue2', mix('#ffffff', acc, .22)); set('--b1', mix(acc, '#403c39', .17)); set('--b2', mix(acc, '#403c39', .33)); set('--ca', colorOf('a')); set('--cb', colorOf('b'));
}
const ring = w => w === 'both' ? 'linear-gradient(135deg,var(--ca) 50%,var(--cb) 50%)' : `linear-gradient(var(--c${w}),var(--c${w}))`;
const items = () => [...plan.runs, ...plan.extras.map(x => ({...x, kind:x.log.test ? 'check' : 'easy', title:x.log.test ? 'All-out test' : 'Extra run', notes:[]}))];
const find = id => items().find(r => r.id === id);
const EARLY = 7, begin = p => p.from - EARLY;             // runs from the week before the start can be saved too
const lim = () => [ymOf(Math.min(plan.from, today() >= begin(plan) ? today() : plan.from, ...plan.extras.map(x => x.date))), ymOf(plan.runs.at(-1).date)], clampYm = v => Math.max(lim()[0], Math.min(lim()[1], v));
const isTog = d => !!S.together[P.iso(d)]?.on;

function parseTime(s, km) {
  const p = String(s).trim().split(/[:.,]/).map(Number);
  if (!s || p.some(x => !Number.isFinite(x) || x < 0) || p.length > 3) return null;
  if (p.length === 3) return p[0]*3600 + p[1]*60 + p[2];
  if (p.length === 1) return p[0]*60;
  const ms = p[0]*60 + p[1], ok = t => t/km > 150 && t/km < 900;
  return ok(ms) ? ms : ok(p[0]*3600 + p[1]*60) ? p[0]*3600 + p[1]*60 : ms;
}

// ---- Drawing
const phone = matchMedia('(max-width:860px)');
let shown = '', soft = false;                            // soft: new data arrived, so leave an unchanged form alone
function draw() {
  const ae = document.activeElement, was = ae?.id ? '#' + CSS.escape(ae.id) : ['p','v','id','new','who'].filter(k => ae?.dataset?.[k]).map(k => `:not(#next1)[data-${k}="${CSS.escape(ae.dataset[k])}"]`)[0];
  for (const p of ['a','b']) { try { plans[p] = P.build(cfg(p), S[p], today()); } catch (e) { plans[p] = P.build({...BLANK, ...SETUP[p]}, S[p], today()); } }
  plan = plans[me];
  if (!sel || !dirty && (!String(sel).startsWith('new:') && !find(sel))) sel = (plan.runs.find(r => r.date >= today() && !r.log?.status) || plan.runs.at(-1)).id;
  ym = clampYm(ym || ymOf(today()));
  const c = cfg(me), dis = view === 'set', home = view === 'home'; paint(home ? '#f8f2eb' : colorOf(me));
  const at = home ? 'home' : me, left = Math.max(0, P.num(c.date) - today()), days = left === 1 ? 'day' : 'days';
  $('tabs').innerHTML = `<button class="b" data-v="home"${home ? ' aria-current="page"' : ''}><span>Together</span></button>` + ['a','b'].map(p => `<button class="b" data-p="${p}" style="--at:var(--c${p})"${at === p ? ' aria-current="page"' : ''}><i class="dot" style="--c:var(--c${p})"></i><span>${esc(nameOf(p))}</span></button>`).join('');
  $('sub').innerHTML = ['cal','set'].map(v => `<button data-v="${v}" aria-pressed="${view === v}">${v === 'cal' ? 'Calendar' : 'Settings'}</button>`).join('');
  $('sub').setAttribute('aria-label', nameOf(me)); $('sub').hidden = $('race').hidden = home; $('days').hidden = !home;
  $('title').textContent = home ? c.race : nameOf(me); $('race').textContent = `${left} ${days} to go`;
  $('left').textContent = left; $('leftl').textContent = days;
  $('cal').hidden = $('low').hidden = view !== 'cal'; $('home').hidden = !home; $('settings').hidden = !dis;
  $('show').textContent = `Show ${nameOf(other())}`; $('show').setAttribute('aria-pressed', showBoth);
  drawStats(c); drawEasy(); drawTrend(); drawNext(); drawBars(); drawOffer(c); drawGrid(); drawWhy();
  if (!dirty) dis ? soft && $('sform') && ready() && setFor === JSON.stringify(c) + me || (drawSettings(c), setFor = ready() ? JSON.stringify(c) + me : '') : drawPanel();
  prize = Rewards.build(plans, new Set(Object.entries(S.together).filter(([, v]) => v.on).map(([k]) => P.num(k)))); if (home) drawHome();
  if (was && !ae.isConnected) document.querySelector(was)?.focus({preventScroll:true});   // redrawing must not lose keyboard focus
}
let prize = null, setFor = '';
const badge = m => { const l = Rewards.label(m); return `<div class="med" style="--ring:${ring(m.who)}"><b class="n">${esc(l.big)}</b><span>${esc(l.unit)}</span></div>`; };
const whose = m => m.who === 'both' ? 'Both' : nameOf(m.who);
function drawHome() {
  const Z = prize, t = today(), seg = (p, v, of) => `<i style="--c:var(--c${p});--v:${Math.min(100, v/of*100)}%"></i>`;
  $('hsum').innerHTML = `<b class="n huge">${Math.round(Z.km.a + Z.km.b)} km</b>`;
  $('hwho').innerHTML = ['a','b'].map(p => { const r = plans[p].runs.find(r => r.date >= t && !r.log?.status);
    return `<button class="who" data-who="${p}"><b class="nm"><i class="dot" style="--c:var(--c${p})"></i>${esc(nameOf(p))}</b><b class="n">${Math.round(Z.km[p])} km</b><span>${r ? `${r.date === t ? 'Today' : 'Next ' + DOW[dow(r.date)].slice(0, 3) + (r.date > t + 6 ? ' ' + dm(r.date) : '')}, ${kmf(r.km)} km${isTog(r.date) ? ' together' : ''}` : ''}</span></button>`; }).join('');
  const best = w => Z.next.filter(m => m.who === w).sort((x, y) => y.f - x.f)[0];
  const row = m => { const u = m.type === 'km' || m.type === 'long';
    return `<div class="mile"><div class="l"><b>${m.who === 'both' ? '' : `<i class="dot" style="--c:var(--c${m.who})"></i>`}${esc(Rewards.label(m).title)}</b><span>${u ? Math.round(m.v) : m.v} / ${m.t}</span></div><div class="split" aria-hidden="true">${m.who === 'both' ? m.type === 'km' ? seg('a', Z.km.a, m.t) + seg('b', Z.km.b, m.t) : seg('a', m.v/2, m.t) + seg('b', m.v/2, m.t) : seg(m.who, m.v, m.t)}</div></div>`; };
  $('hnext').innerHTML = best('both') ? row(best('both')) : '';
  if (ready() && !fresh) { let old = null; try { old = JSON.parse(store.get('tc-seen')); } catch {} fresh = new Set(Array.isArray(old) ? Z.got.filter(m => !old.includes(m.id)).map(m => m.id) : []); }
  if (ready()) store.set('tc-seen', JSON.stringify(Z.got.map(m => m.id)));
  const card = full => m => `<div class="bad" title="${esc(whose(m))}, ${dm(m.date)}">${badge(m)}${esc(Rewards.label(m).title)}${full ? `<small>${esc(whose(m))}, ${dm(m.date)}</small>` : ''}${fresh?.has(m.id) ? '<br><span class="new">New</span>' : ''}</div>`;
  $('hgot').innerHTML = `${Z.got.length ? `<div class="bads">${Z.got.slice(0, 3).map(card()).join('')}</div>` : ''}<details><summary>All</summary>${['a','b'].map(best).filter(Boolean).map(row).join('')}${Z.got.length ? `<div class="bads">${Z.got.map(card(true)).join('')}</div>` : ''}</details>`;
  $('hgar').hidden = Z.runs[me].some(r => r.log.src === 'garmin');                 // still in Settings and in every run
  drawMap();
}
function tracks() {                                       // routes, grouped into areas no more than 40 km across
  const G = [];
  for (const p of ['a','b']) for (const r of prize.runs[p]) if (r.log.route && typeof r.log.route === 'string') { const pts = Route.decode(r.log.route).filter(q => Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180); if (pts.length < 2) continue; const g = G.find(g => Route.dist(g.at, pts[0]) < 40000); g ? g.t.push({p, pts}) : G.push({at:pts[0], t:[{p, pts}]}); }
  return G.sort((x, y) => y.t.length - x.t.length);
}
let routesSeen = 0;
function drawMap() {
  const G = tracks(), n = G.reduce((k, g) => k + g.t.length, 0); if (n !== routesSeen) { routesSeen = n; mapView = null; }   // a new route always brings the map up
  const mode = mapView || (G.length ? 'routes' : 'days'), t = today();
  document.querySelectorAll('[data-map]').forEach(b => b.setAttribute('aria-pressed', b.dataset.map === mode));
  if (mode === 'days') {
    const by = {}; for (const p of ['a','b']) for (const r of prize.runs[p]) (by[r.date] ??= {a:0, b:0})[p] += r.km;
    const R = ['a','b'].map(p => plans[p].runs), s = Math.min(...R.map(r => r[0].date)), from = s - dow(s), to = Math.max(...R.map(r => r.at(-1).date)), shade = (p, km) => mix(colorOf(p), '#403c39', .4 + .6*Math.min(1, km/20)); let c = '';
    for (let d = from; d <= to; d++) { const v = by[d]; let bg = ''; if (v) bg = v.a && v.b ? `linear-gradient(135deg,${shade('a', v.a)} 50%,${shade('b', v.b)} 50%)` : shade(v.a ? 'a' : 'b', v.a || v.b);
      c += `<i class="${d < s ? 'x' : d === t ? 't' : ''}"${v ? ` style="--h:${bg}" title="${esc([dm(d), v.a && `${nameOf('a')} ${kmf(v.a)} km`, v.b && `${nameOf('b')} ${kmf(v.b)} km`].filter(Boolean).join(', '))}"` : ''}></i>`; }
    $('hmap').innerHTML = `<div class="heat" role="img" aria-label="${Object.keys(by).length} days with runs since ${dm(s)}" style="grid-template-columns:repeat(${Math.ceil((to - from + 1)/7)},minmax(0,1fr))">${c}</div><div class="cap"><span>${MON[D(s).getUTCMonth()]}</span><span>${MON[D(to).getUTCMonth()]}</span></div>`;
    return;
  }
  if (!G.length) { $('hmap').innerHTML = '<p class="note" style="margin:0">Routes appear once you upload a TCX file. <button class="link" data-garmin="1">How to</button></p>'; return; }
  const g = G[area % G.length], k = g.t.length;
  $('hmap').innerHTML = `<canvas id="routes" role="img" aria-label="Map of ${k} ${k === 1 ? 'route' : 'routes'}"></canvas>${G.length > 1 ? `<button class="link" data-area="1">Area ${area % G.length + 1} of ${G.length}</button>` : ''}`;
  const cv = $('routes'), w = cv.clientWidth, h = cv.clientHeight, z = Math.min(3, devicePixelRatio || 1), x = cv.getContext('2d'); if (!w) return; cv.width = w*z; cv.height = h*z; x.scale(z, z);
  const pt = g.t.flatMap(q => q.pts), la = pt.map(q => q[0]), lo = pt.map(q => q[1]), ext = a => a.reduce(([m, n], v) => [Math.min(m, v), Math.max(n, v)], [1e9, -1e9]), [a0, a1] = ext(la), [o0, o1] = ext(lo), f = Math.cos((a0 + a1)/2*Math.PI/180);
  const sc = Math.min((w - 12)/Math.max((o1 - o0)*f, .004), (h - 12)/Math.max(a1 - a0, .004)), X = q => w/2 + (q[1] - (o0 + o1)/2)*f*sc, Y = q => h/2 - (q[0] - (a0 + a1)/2)*sc;
  // One layer per runner: repeats build up to that runner's own colour, and only roads both have run turn white.
  const thin = Math.max(.3, 1/Math.cbrt(k));
  for (const p of ['a','b']) {
    const o = document.createElement('canvas'), y = o.getContext('2d'); o.width = cv.width; o.height = cv.height; y.scale(z, z); y.lineJoin = y.lineCap = 'round'; y.strokeStyle = colorOf(p);
    for (const [lw, al] of [[9, .06*thin], [2.6, .7*thin]]) for (const q of g.t) if (q.p === p) { y.globalAlpha = al; y.lineWidth = lw; y.beginPath(); y.moveTo(X(q.pts[0]), Y(q.pts[0]));
      for (let i = 1; i < q.pts.length; i++) { const a = q.pts[i], b = q.pts[i+1] || a; y.quadraticCurveTo(X(a), Y(a), (X(a) + X(b))/2, (Y(a) + Y(b))/2); } y.stroke(); }   // rounded corners
    x.globalCompositeOperation = 'lighter'; x.drawImage(o, 0, 0, w, h);
  }
}
// ---- Celebrations
function party() {
  const w = won.splice(0); if (!w.length) return;
  const m = w[0], d = $('party');
  $('pb').innerHTML = `${badge(m)}<h2 id="ph">${esc(Rewards.label(m).title)}</h2><p>${w.length > 1 ? 'Also: ' + w.slice(1, 4).map(x => esc(Rewards.label(x).title)).join(', ') + (w.length > 4 ? ` and ${w.length - 4} more` : '') : esc(whose(m) === 'Both' ? 'You did this together' : 'Well run, ' + whose(m))}</p>`;
  d.showModal(); confetti(w.some(x => x.who === 'both') ? [colorOf('a'), colorOf('b'), '#f8f2eb'] : [colorOf(m.who), mix('#ffffff', colorOf(m.who), .5), '#f8f2eb']);
}
function confetti(cols) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = $('conf'), w = c.width = innerWidth, h = c.height = innerHeight, x = c.getContext('2d'), t0 = performance.now();
  const bits = Array.from({length:90}, (_, i) => ({x:w/2, y:h*.42, a:Math.random()*6.28, v:4 + Math.random()*9, r:3 + Math.random()*4, s:Math.random()*.3, c:cols[i % cols.length]}));
  (function step(t) { const k = (t - t0)/2200; x.clearRect(0, 0, w, h); if (k >= 1 || !$('party').open) return;
    const u = Math.max(0, t - t0)/16; for (const b of bits) { const q = b.v*30*(1 - Math.exp(-u/30)); x.save(); x.globalAlpha = Math.min(1, 2.4*(1 - k)); x.translate(b.x + Math.cos(b.a)*q, b.y + Math.sin(b.a)*q + .022*u*u); x.rotate(b.a + b.s*u); x.fillStyle = b.c; x.fillRect(-b.r, -b.r/2, b.r*2, b.r); x.restore(); } requestAnimationFrame(step); })(t0);
}
function drawNext() {
  const t = today(), r = plan.runs.find(r => r.date >= t && !r.log?.status), b = $('next1');
  b.hidden = !r || view !== 'cal'; if (!r) return;
  b.dataset.id = r.id; b.innerHTML = `<span>${r.date === t ? 'Today' : 'Next: ' + long(r.date)}</span><b>${kmf(r.km)} km, ${esc(r.title)}</b><span>${esc(r.pace)}</span>${r.eased || r.ease ? `<span class="why">${esc([r.eased, r.ease].filter(Boolean).join(' '))}</span>` : ''}`;
}
function drawStats(c) {
  const s = plan.stats, j = plan.judge, nt = plan.nextTest;
  const st = {none:'', behind:'behind', stretch:'a stretch', on:'on target', ahead:'ahead'}[j.state];
  const wk = plan.weeks.find(w => today() < w.start + 7) || plan.weeks.at(-1);
  const shoes = [[c.gear.shoe, s.shoe1], ...(c.gear.fast ? [[c.gear.fast, s.shoe2]] : [])];
  const tr = s.easyNow && s.easyBefore ? Math.round(s.easyNow - s.easyBefore) : null;
  const L = [
    [P.hms(c.target), 'target', 'goal'],
    [j.test ? `${P.hm(j.fast)}–${P.hm(j.safe)}` : '–', j.test ? `estimate, ${st}` : nt ? `estimate, ${dm(nt.date)}` : 'estimate'],
    [`${kmf(wk.done)} / ${kmf(wk.target)}`, wk.start > today() ? 'km, first week' : 'km this week']
  ];
  const q = plans[other()], ow = q.weeks.find(w => today() < w.start + 7) || q.weeks.at(-1), nm = nameOf(other());
  const tog = Object.entries(S.together).filter(([, v]) => v.on).map(([k]) => P.num(k)).filter(d => d >= today()).sort((a, b) => a - b)[0];
  const M = [
    ...(j.test && nt ? [[dm(nt.date), 'next check']] : []),
    [`${kmf(s.kmRun)} km`, s.due ? `of ${kmf(s.kmDue)} km planned` : 'run so far'],
    [`${s.done} / ${s.due || plan.runs.length}`, 'runs done'],
    ...(s.streak > 1 ? [[s.streak, 'runs in a row']] : []),
    [`${kmf(s.longest)} km`, `longest, of ${kmf(s.peakLong)} km`],
    ...(s.easyNow ? [[P.mmss(s.easyNow) + '/km', 'easy pace' + (tr ? `, ${Math.abs(tr)} s ${tr < 0 ? 'faster' : 'slower'}` : '')]] : []),
    ...shoes.map(([n, k]) => [`${Math.round(k)} km`, `${n}${k >= 480 ? '. Check for wear' : ''}`]),
    [`${kmf(ow.done)} / ${kmf(ow.target)} km`, `${nm}, this week`],
    ...(tog ? [[dm(tog), `next with ${nm}`]] : [])
  ];
  const put = (i, a) => { $(i).innerHTML = a.map(([b, t, id]) => `<div><b class="n"${id ? ` id="${id}"` : ''}>${esc(b)}</b><span>${esc(t)}</span></div>`).join(''); };
  put('stats', L); put('stats2', M);
}
function drawBars() {
  const W = plan.weeks, max = Math.max(...W.map(w => Math.max(w.target, w.done))), cur = find(sel), cw = cur ? cur.w : -1;
  $('bars').style.gridTemplateColumns = `repeat(${W.length},minmax(0,1fr))`;
  $('bars').innerHTML = W.map(w => `<div class="${cw === w.w ? 'on' : ''}"><i style="height:${Math.max(w.target, w.done)/max*100}%"><i style="height:${w.done/Math.max(w.target, w.done, 1)*100}%"></i></i></div>`).join('');
  const at = Math.max(0, W.findIndex(x => x.w === cw)), w = W[at], [a, b] = lim(), k = $('wk');
  k.min = 0; k.max = W.length - 1; k.value = at; k.style.setProperty('--tw', k.clientWidth/W.length + 'px');
  k.setAttribute('aria-valuetext', `${w.w ? 'Week ' + w.w : 'Opening days'}, ${kmf(w.target)} km planned, ${kmf(w.done)} km run`);
  $('c1').textContent = MON[a%12]; $('c2').textContent = MON[b%12];
  $('weekcap').parentElement.hidden = today() >= w.start && today() < w.start + 7;   // this week is already in the figures
  $('weekcap').innerHTML = `${w.w ? 'Week ' + w.w + '<i>, ' + w.phase.toLowerCase() + '</i>' : 'Opening days'}: ${kmf(w.done)} / ${kmf(w.target)} km`;
}
function drawOffer(c) {
  const j = plan.judge; let h = '';
  const res = j.test && `${esc(j.test.name)} in ${j.test.sec < 3600 ? P.mmss(j.test.sec) : P.hms(j.test.sec)}`;
  const btn = (a, t, p) => can() ? `<button class="b ${p ? 'p' : ''}" data-act="${a}">${t}</button>` : '';
  if (j.propose) h = `<h2>You’re ahead: aim for ${P.hms(j.propose)}?</h2><p>Your ${res} points to ${P.hm(j.fast)}–${P.hm(j.safe)}. ${c.mode === 'mix' ? 'Half of the gain goes to a faster target, half to easier training.' : ''}</p><div class="act">${btn('accept', 'Use ' + P.hms(j.propose), 1)}${btn('keep', 'Keep ' + P.hms(c.target))}</div>`;
  else if (j.state === 'behind' && c.seen !== j.key) h = `<h2>You’re behind your target</h2><p>Your ${res} points to ${P.hm(j.fast)}–${P.hm(j.safe)}, against a target of ${P.hms(c.target)}. Paces now follow your current fitness.</p><div class="act">${c.fourth ? '' : btn('fourth', 'Add an easy fourth run', 1)}${btn('settings', 'Change target')}${btn('keep', 'Keep everything')}</div>`;
  $('offer').innerHTML = h;
}
const SHORT = {easy:'Easy', long:'Long', mp:'Pace', fast:'Fast', check:'Check', race:'Race'};
function drawGrid() {
  const y = Math.floor(ym/12), m = ym % 12, first = P.day(y, m + 1, 1), n = P.day(y, m + 2, 1) - first, t = today(), [a, b] = lim();
  $('month').textContent = `${MON[m]} ${y}`; $('today').hidden = ym === clampYm(ymOf(t)); $('addrun').hidden = !can(); $('prev').disabled = ym <= a; $('next').disabled = ym >= b;
  const all = items(), fr = showBoth ? plans[other()].runs : [];
  let h = DOW.map(d => `<div class="dow">${d.slice(0,3)}</div>`).join('') + '<div class="d out"></div>'.repeat(dow(first));
  for (let d = first; d < first + n; d++) {
    const rs = all.filter(r => r.date === d), f = fr.filter(r => r.date === d), tg = isTog(d);
    h += `<div class="d${d === t ? ' now' : ''}"${d === t ? ' aria-current="date"' : ''}><small>${D(d).getUTCDate()}</small>` + rs.map(r => {
      const st = r.log?.status, km = st === 'done' ? r.log.km ?? r.km : r.km;
      return `<button class="r ${r.kind} ${st === 'skipped' ? 'skipped' : ''}" data-id="${esc(r.id)}" aria-pressed="${r.id === sel}" aria-label="${esc(long(d) + ', ' + kmf(km) + ' km, ' + r.title + (st ? ', ' + st : '') + (tg ? ', together' : ''))}"><span class="n">${kmf(km)}</span><em>${SHORT[r.kind] || ''}</em><span class="m">${st === 'done' ? '✓ ' : ''}${tg ? '+1' : ''}</span></button>`;
    }).join('') + (!rs.length && can() ? `<button class="add" data-new="${d}" aria-label="Add a run on ${long(d)}">+</button>` : '') + f.map(r => `<div class="fr" title="${esc(nameOf(other()) + ': ' + r.title)}"><i class="dot" style="--c:var(--c${other()});display:inline-block;margin-right:5px"></i><i style="font-style:normal">${esc(nameOf(other()).slice(0, 8))} </i>${kmf(r.log?.km ?? r.km)}${r.log?.status === 'done' ? ' ✓' : ''}</div>`).join('') + '</div>';
  }
  $('grid').innerHTML = h;
}
function drawWhy() {
  const li = plan.why.map(x => `<li>${esc(x.t)}</li>`), o = plan.open;
  if (o.length) li.unshift(`<li>${o.length} past ${o.length === 1 ? 'run isn’t' : 'runs aren’t'} logged, from ${esc(long(o[0].date))}. The plan counts ${o.length === 1 ? 'it' : 'them'} as run.</li>`);
  $('cnt').textContent = li.length || ''; $('why').innerHTML = li.join('') || '<li>None yet.</li>';
}
function compare(r) {
  const l = r.log; if (r.extra || l?.status !== 'done') return '';
  const dk = Math.round((l.km - r.km)*10)/10, out = [dk ? `${kmf(Math.abs(dk))} km ${dk > 0 ? 'more' : 'less'} than planned` : 'distance as planned'];
  if (l.sec) {
    const v = l.sec/l.km, L = r.s[0], dp = Math.round(v - r.secs/r.km);
    if ('ES'.includes(L)) out.push(v < r.p.E[0] - 5 ? `faster than easy pace (${P.rng(...r.p.E)}/km)${cfg(me).hrMax && Pulse.over(l.hb, cfg(me).hrMax) !== null ? '' : ', so slow down next time'}` : v > r.p.E[1] + 5 ? 'slower than the easy range, which is fine' : 'pace in the easy range');
    else out.push(Math.abs(dp) <= 5 ? 'average pace as planned' : `average pace ${Math.abs(dp)} s/km ${dp < 0 ? 'faster' : 'slower'} than planned`);
  }
  return `<p class="note">Against the plan: ${out.join('; ')}.</p>`;
}
function togetherBox(r) {
  const o = other(), on = isTog(r.date), q = plans[o].runs.find(x => x.date === r.date && x.log?.status !== 'skipped'), nm = esc(nameOf(o));
  let h = can() ? `<label class="ck"><input type="checkbox" id="f-join" ${on ? 'checked' : ''}>Together with ${nm}</label>` : on ? `<p class="note">Together with ${nm}.</p>` : '';
  if (q && on) {
    const both = !r.extra && 'ES'.includes(r.s[0]) && 'ES'.includes(q.s[0]), slow = !r.extra && (r.p.E[0] > q.p.E[0] ? r.p.E : q.p.E);
    h += `<p class="note">${nm}: ${kmf(q.km)} km, ${esc(q.title)}.${slow ? both ? ` First ${kmf(Math.min(r.km, q.km))} km together at ${P.rng(...slow)}/km.` : ' Share the easy kilometres only.' : ''}</p>`;
  } else if (on) { const near = plans[o].runs.filter(x => Math.abs(x.date - r.date) <= 3 && !x.log?.status).sort((x, y) => Math.abs(x.date - r.date) - Math.abs(y.date - r.date))[0]; h += `<p class="note">${nm} has no run that day.${near ? ` Their nearest is ${long(near.date)}, ${kmf(near.km)} km, which they could move.` : ''}</p>`; }
  return h;
}
const calm = r => !r.log?.test && (r.extra || r.kind === 'easy' || r.kind === 'long');   // steady runs: only here does heart rate say something reliable
function heart(r) {
  const l = r.log, max = cfg(me).hrMax, out = [], p = t => out.push(`<p class="note">${t}</p>`); if (l?.status !== 'done' || !l.hb || l.hb === '-') return '';
  const L = r.extra ? 'E' : r.s[0], z = l.test ? null : Pulse.zone(L, max), q = z && Pulse.split(l.hb, z), min = s => Math.round(s/60); let head = '';
  if (z && z[0]) {
    const nm = L === 'M' ? 'race pace zone' : 'threshold zone';
    head = q.above > .1*q.all ? `Too high for ${min(q.above)} min` : q.in < 300 ? `Below the ${nm}` : `${min(q.in)} min in the ${nm}`;
  } else if (z) { const o = q.above/q.all; head = Pulse.high(l, max) ? `Too high for ${min(q.above)} min` : o > .1 ? 'Slightly high at times' : 'Easy, as it should be'; }
  if (head || l.hc) out.push(`<div class="hr"><b>${head || 'Heart rate'}</b>${curve(l, z)}</div>`);
  if (calm(r)) {
    const fast = l.sec && !r.extra && l.sec/l.km < r.p.E[0] - 5, climb = l.dr >= 5;
    if (max && Pulse.high(l, max)) p(fast ? 'You ran faster than planned. Keep to the planned pace next time.' : r.extra ? 'Go slower next time.' : 'The pace was right, but your body worked harder than usual. After two of three runs like this, easy pace becomes 15 s/km slower.');
    else if (max && fast) p('Faster than planned, but your heart rate allowed it.');
    if (Number.isFinite(l.dr) && (climb || r.kind === 'long')) p(climb ? `Heart rate climbed ${Math.round(l.dr)}% in the second half at the same pace.${r.kind === 'long' ? ' Start the next long run at the slow end of easy pace.' : ''}` : 'Heart rate stayed steady to the end.');
  }
  if (!max && calm(r) && can()) p('To see whether this was easy enough, <button class="link" type="button" data-hr="1">add your maximum heart rate</button>.');
  if (max && l.hx > max && can()) p(`Your heart rate reached ${+l.hx} bpm, above your maximum of ${max}. If this run was all-out, <button class="link" type="button" data-hx="${+l.hx}">use ${+l.hx}</button>.`);
  return out.join('');
}
function curve(l, z) {                                    // cream inside the zone, red above it, dim below it
  const v = String(l.hc || '').split(',').map(x => x === '' ? null : +x); let last = null; const y = v.map(x => last = x ?? last), a = y.findIndex(x => x !== null);
  if (y.length < 10 || a < 0 || y.some(x => x !== null && !Number.isFinite(x))) return '';
  const Y = y.map(x => x ?? y[a]), hi = Math.max(...Y, z ? z[1] : 0) + 5, lo = Math.min(...Y.slice(4), z && z[0] ? z[0] : 999) - 6, at = x => Math.round((hi - Math.max(lo, Math.min(hi, x)))/(hi - lo)*1000)/10;
  const line = 'M' + Y.map((x, i) => `${Math.round(i/(Y.length - 1)*1000)/10},${at(x)}`).join('L'), t = z ? at(z[1]) : 0, b = z && z[0] ? at(z[0]) : 100;
  const tag = (x, top) => `<span style="top:${top}%">${x}</span>`;
  return `<div class="cv"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="cu"><rect width="100" height="${t}"/></clipPath><clipPath id="ci"><rect y="${t}" width="100" height="${b - t}"/></clipPath><clipPath id="cd"><rect y="${b}" width="100" height="${100 - b}"/></clipPath></defs>
${z ? `<rect class="z" y="${t}" width="100" height="${b - t}"/><path class="up" clip-path="url(#cu)" d="${line}L100,100L0,100Z"/>` : ''}<path clip-path="url(#ci)" d="${line}"/>${z ? `<path class="hot" clip-path="url(#cu)" d="${line}"/><path class="dim" clip-path="url(#cd)" d="${line}"/>` : ''}</svg>${z ? tag(z[1], t) + (z[0] ? tag(z[0], b) : '') : tag(Math.max(...Y), at(Math.max(...Y)))}</div><div class="cap"><span>Start</span><span>${l.hr ? `average ${+l.hr} bpm` : ''}</span><span>${l.sec ? dur(l.sec) : 'End'}</span></div>`;
}
function drawEasy() {                                     // the last easy and long runs next to each other: how much of each was above the easy limit
  const max = cfg(me).hrMax, R = max ? [...plan.runs, ...plan.extras].filter(r => calm(r) && r.log?.status === 'done' && Pulse.over(r.log.hb, max) !== null).sort((x, y) => x.date - y.date).slice(-8) : [];
  $('easy').hidden = !R.length; if (!R.length) return;
  const n = R.slice(-3).filter(r => Pulse.high(r.log, max)).length;
  $('easyh').textContent = 'Easy runs'; $('easyn').textContent = plan.now.slow ? 'Easy pace 15 s/km slower for now' : n ? `${n} of the last ${Math.min(3, R.length)} too high` : 'On track';
  $('easym').innerHTML = R.map(r => { const o = Pulse.over(r.log.hb, max), up = Pulse.high(r.log, max); return `<button type="button" data-id="${esc(r.id)}" aria-label="${esc(long(r.date))}, ${Math.round(o*100)}% too high"><i><i style="height:${o < .02 ? 0 : Math.max(6, o*100)}%"></i></i><span${up ? ' class="up"' : ''}>${D(r.date).getUTCDate()}<br>${MON[D(r.date).getUTCMonth()].slice(0, 3)}</span></button>`; }).join('');
}
$('easym').onclick = e => { const b = e.target.closest('button'); if (b) { ym = clampYm(ymOf(find(b.dataset.id).date)); pick(b.dataset.id); } };
function drawTrend() {
  const t = Pulse.trend([...plan.runs, ...plan.extras].filter(r => calm(r) && r.log?.status === 'done' && r.log.hb).map(r => ({ym:ymOf(r.date), hb:r.log.hb})));
  $('trend').hidden = !t; if (!t) return;
  $('trendh').textContent = `Pace at ${t.bpm} bpm`;
  $('trendm').innerHTML = t.months.slice(-6).map(m => `<div><b class="n">${P.mmss(m.pace)}</b><span>${MON[m.ym % 12].slice(0, 3)}</span></div>`).join('');
}
function drawPanel() {
  const isNew = String(sel).startsWith('new:'), r = isNew ? {id:sel, date:+sel.slice(4), extra:true, title:'Extra run', notes:[], km:0} : find(sel);
  if (!r) return;
  const l = r.log || {}, L = r.s?.[0], g = cfg(me).gear;
  let h = `<div class="sh"><i class="grab"></i><button class="b" id="close" type="button" data-close="1">Close</button><p class="when">${long(r.date)}${r.w > 0 && !r.extra ? ' · week ' + r.w : ''}</p></div><h2>${esc(r.title)}</h2>`;
  if (r.eased && !r.notes.includes(r.eased)) r.notes.push(r.eased);
  const loud = r.notes.filter(n => /pain/.test(n)), quiet = r.notes.filter(n => !/pain/.test(n));   // pain advice is never folded away
  if (r.plan && r.plan !== r.date) quiet.unshift(`${l.status === 'done' ? 'Planned for' : 'Moved from'} ${long(r.plan)}.`);
  if (!r.extra) h += `<div class="fig"><b class="n">${kmf(r.km)} km</b><b class="n t">about ${dur(r.secs)}</b></div><p class="pace">${esc(r.pace)}</p>`;
  h += loud.map(n => `<p class="note"><strong>${esc(n)}</strong></p>`).join('');
  if (!r.extra) h += `<dl><dt>Goal</dt><dd>${esc(r.aim)}</dd><dt>Gear</dt><dd>${esc(r.gear.join(', '))}</dd></dl>${quiet.map(n => `<p class="note">${esc(n)}</p>`).join('')}`;
  if (l.status) h += `<div class="res"><p class="note"><strong>${l.status === 'skipped' ? 'Skipped' : 'Done'}</strong>${l.status === 'done' ? ': ' + kmf(l.km) + ' km' + (l.sec ? ` in ${P.hms(l.sec)}, ${P.mmss(l.sec/l.km)}/km` : '') + (l.hr ? `, ${+l.hr} bpm` : '') + (l.check ? `. ${L === 'K' ? 10 : 5} km in ${P.mmss(l.check)}` : '') : ''}${l.effort ? '. Felt ' + ({easy:'easy', right:'right', hard:'too hard'}[l.effort] || '') : ''}${l.pain ? '. Pain' : ''}${l.src ? '. From Garmin' : ''}${l.note ? '<br>' + esc(l.note) : ''}</p>` + compare(r) + heart(r) + '</div>';
  if ('CK'.includes(L || '-') && l.status === 'done' && !l.check) h += `<p class="note"><strong>Add your ${L === 'K' ? 10 : 5} km time below.</strong> The plan needs it.</p>`;
  if (!isNew) h += togetherBox(r);
  if (can()) {
    const shoe = l.shoe || r.shoe || 1, ahead = r.date > today() && !l.status, saved = l.status === 'skipped' || l.effort && !('CK'.includes(L || '-') && !l.check), ex = t => phone.matches ? t.replace(/:/g, '.') : t;
    h += `<details id="log" ${ahead || saved ? '' : 'open'}><summary>${saved ? 'Edit result' : 'Log run'}</summary><form id="form" novalidate><div class="act" style="margin:0 0 6px"><label class="b up">${l.src ? 'Replace Garmin file' : 'Upload Garmin file'}<input type="file" id="g-one" accept=".tcx,.csv,.zip"></label></div><p class="err" id="upmsg" role="alert"></p><p class="hint">TCX or CSV from Garmin Connect. <button class="link" type="button" data-garmin="1">How to</button></p><div class="two"><label>Date<input type="date" id="f-date" max="${P.iso(today())}" value="${P.iso(Math.min(r.date, today()))}"></label><label>Distance, km<input id="f-km" inputmode="decimal" value="${esc(l.km ?? (r.km ? kmf(r.km) : ''))}"></label><label>Time (${ex('1:11:04')})<input id="f-time" inputmode="decimal" value="${l.sec ? P.hms(l.sec).replace(/^0:/, '') : ''}"></label>${'CK'.includes(L || '-') ? `<label>${L === 'K' ? 10 : 5} km time (${ex(L === 'K' ? '50:00' : '24:00')})<input id="f-check" inputmode="decimal" value="${l.check ? P.mmss(l.check) : ''}"></label>` : ''}<label>Felt<select id="f-effort">${[['','Choose'],['easy','Easy'],['right','About right'],['hard','Too hard']].map(([v, t]) => `<option value="${v}" ${v === (l.effort || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
<label class="ck"><input type="checkbox" id="f-pain" ${l.pain ? 'checked' : ''}>Pain changed how I ran</label>${r.extra ? `<label class="ck"><input type="checkbox" id="f-test" ${l.test ? 'checked' : ''}>Race or all-out test</label>` : ''}
<details ${l.note ? 'open' : ''}><summary>${g.fast ? 'Shoes and note' : 'Note'}</summary>${g.fast ? `<label>Shoes<select id="f-shoe"><option value="1" ${shoe === 1 ? 'selected' : ''}>${esc(g.shoe)}</option><option value="2" ${shoe === 2 ? 'selected' : ''}>${esc(g.fast)}</option></select></label>` : ''}<label>Note, visible to both<textarea id="f-note" rows="2" maxlength="500">${esc(l.note)}</textarea></label></details>
<div class="act"><button class="b p" type="submit">Save</button>${r.extra ? '' : '<button class="b" type="button" data-do="skip">Skipped</button>'}${l.status ? `<button class="b" type="button" data-do="clear">${r.extra ? 'Delete' : 'Clear'}</button>` : ''}</div></form></details>`;
    if (!r.extra && !l.status && L !== 'R') h += `<details id="mv"><summary>Move</summary><label>New date, up to 6 days away<input type="date" id="f-move" min="${P.iso(r.plan - 6)}" max="${P.iso(r.plan + 6)}" value="${P.iso(r.date)}"></label><button class="b" type="button" data-do="move" style="margin-bottom:20px">Move run</button></details>`;
  }
  if (soft && h === shown && $('panel').firstChild) return;
  shown = h; $('panel').innerHTML = h;
}
const RADIO = [['faster','Faster target','You confirm each new target.'],['relax','Easier training','Fewer fast sessions, same target.'],['mix','Mix','Half and half.']];
function drawSettings(c) {
  const f = (id, l, v, a = '') => `<label>${l}<input id="s-${id}" value="${esc(v)}" ${a}></label>`, dec = 'inputmode="decimal"', g = c.gear;
  const opt = (id, l, o, v) => `<label>${l}<select id="s-${id}">${o.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const days = DOW.map((d, i) => [i, d]), top = Math.max(0, ...Object.values(S[me]).map(l => l.hx || 0));
  $('settings').innerHTML = `<form id="sform" novalidate>
<details class="fs" open><summary>Race and target</summary><fieldset aria-label="Race and target">${f('name', 'Name', c.name, 'maxlength="30"')}${f('race', 'Race', c.race, 'maxlength="60"')}${f('date', 'Race date', c.date, 'type="date"')}${opt('dist', 'Distance', [[42.195,'Marathon'],[21.0975,'Half marathon']], c.dist)}${f('target', 'Target time (3:50:00)', P.hms(c.target))}</fieldset></details>
<details class="fs" open><summary>Your colour</summary><fieldset aria-label="Your colour"><div class="sw">${COLORS.map(([n, x]) => `<label><input type="radio" name="accent" value="${x}" aria-label="${n}" title="${n}${x === colorOf(other()) ? ', taken' : ''}" ${x === colorOf(me) ? 'checked' : ''} ${x === colorOf(other()) ? 'disabled' : ''}><span style="--c:${x}"></span></label>`).join('')}</div><p class="hint w" style="margin:10px 0 0">Dimmed: taken by ${esc(nameOf(other()))}</p></fieldset></details>
<details class="fs"><summary>When ahead of target</summary><fieldset aria-label="When you’re ahead of your target"><div class="w">${RADIO.map(([k, t, d]) => `<label class="rad"><input type="radio" name="mode" id="s-mode-${k}" value="${k}" ${c.mode === k ? 'checked' : ''}><span><b>${t}</b>${d}</span></label>`).join('')}</div></fieldset></details>
<details class="fs"><summary>Training weeks</summary><fieldset aria-label="Starting level and weeks">${f('start', 'Training starts', c.start, 'type="date"')}${f('startKm', 'Current km per week', c.startKm, dec)}${f('longest', 'Longest recent run, km', c.longest, dec)}${f('peak', 'Km in the biggest week', c.peak, dec)}${opt('d0', 'Faster session on', days, c.days[0])}${opt('d1', 'Medium run on', days, c.days[1])}${opt('d2', 'Long run on', days, c.days[2])}${opt('fourth', 'Easy fourth run', [[0,'No'],[20,'In the last 14 weeks'],[1,'Every week']], c.fourth)}${f('commute', 'Commute run, km (0 for none)', c.commute, dec)}</fieldset></details>
<details class="fs" id="hrset"><summary>Heart rate</summary><fieldset aria-label="Heart rate">${f('hrMax', 'Maximum heart rate, bpm (optional)', c.hrMax || '', 'inputmode="numeric"')}<p class="hint w" style="margin:10px 0 0">The highest you have really reached, for example in an all-out 5 km. A rough value is fine for a start. Age formulas can be far off. The app uses it to tell easy runs from hard ones.${top ? ` Highest in your saved runs: ${top} bpm.` : ''}</p></fieldset></details>
<details class="fs"><summary>Gear</summary><fieldset aria-label="Equipment">${f('shoe', 'Everyday shoes', g.shoe, 'maxlength="40"')}${f('shoeKm', 'Km already on them', g.shoeKm, dec)}${f('fast', 'Faster shoes (optional)', g.fast, 'maxlength="40"')}${f('fastKm', 'Km already on those', g.fastKm, dec)}${f('fastFrom', 'Use the faster shoes from', g.fastFrom, 'type="date"')}${f('watch', 'Watch', g.watch, 'maxlength="40"')}<label class="ck w"><input type="checkbox" id="s-vest" ${g.vest ? 'checked' : ''}>I have a running vest</label></fieldset></details>
${can() ? '<details class="fs"><summary>Import runs</summary><fieldset aria-label="Import past runs"><div class="w"><p style="margin:0 0 10px">Garmin activity list as CSV, or TCX files. <button class="link" type="button" data-garmin="1">Connect Garmin</button></p><p class="err" id="upmsg" role="alert"></p><label class="b up">Choose files<input type="file" id="g-many" accept=".tcx,.csv,.zip" multiple></label></div></fieldset></details>' : ''}
${can() ? `<details class="fs"><summary>Backup and account</summary><fieldset aria-label="Backup and account"><div class="w"><p style="margin:0 0 10px">Your settings and runs as one file. Restoring adds to what is here.</p><div class="act" style="margin:0"><button class="b" type="button" data-acc="save">Download backup</button><label class="b up">Restore backup<input type="file" id="g-back" accept=".json"></label><button class="b" type="button" data-acc="out">Sign out</button></div></div></fieldset></details>` : ''}<div class="act">${can() ? '<button class="b p" type="submit">Save</button>' : ''}</div></form>`;
  if (!can()) $('settings').querySelectorAll('input,select').forEach(e => { e.disabled = true; });
}
let back = null, offline = false;
const msg = (t, undo) => { back = undo || null; $('msg').textContent = (t || '') + (t && offline ? ' No connection: it will be sent once you’re online.' : ''); offline = false; $('undo').hidden = !undo; $('toast').classList.toggle('off', !t); };
const umsg = t => { if ($('upmsg')) $('upmsg').textContent = t; msg(''); };
$('tx').onclick = () => msg('');
$('undo').onclick = () => { const b = back; if (b) guard(() => { sel = b.sel; write(b.jobs, 'Undone.'); }); };

// Errors sit at their field: shown when you leave it or save, cleared as soon as it's right.
function mark(id, t) {
  const e = $(id), l = e?.closest('label'); if (!l) return; l.querySelector('.err')?.remove();
  t ? e.setAttribute('aria-invalid', 'true') : e.removeAttribute('aria-invalid');
  if (t) { const s = document.createElement('span'); s.className = 'err'; s.textContent = t; l.append(s); }
}
function valid(errs, ids) {                              // marks every field, moves to the first problem
  ids.forEach(i => mark(i, errs[i])); const f = ids.find(i => errs[i]); if (f) { for (let d = $(f).closest('details'); d; d = d.parentElement.closest('details')) d.open = true; $(f).focus(); msg(''); } return !f;
}
function watchFields(box, errs) {
  box.addEventListener('change', e => { const i = e.target.id; if (/^[fs]-/.test(i) && String(e.target.value).trim() && e.target.closest('label')) mark(i, errs()[i]); });
  box.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid')) mark(e.target.id, errs()[e.target.id]); });
}
// Typed text is never dropped without asking.
let then = null;
const guard = f => { if (!dirty) return f(); then = f; $('ask').showModal(); };
$('ask-keep').onclick = () => $('ask').close();
$('ask-no').onclick = () => { const f = then; dirty = false; $('ask').close(); f?.(); };
$('ask').onclose = () => { then = null; };

// ---- Saving
async function write(jobs, done, undo) {                 // jobs: [path, value or null, local setter, value before]
  if (busy) { msg('Still saving. Try again in a moment.'); return false; }
  if (!ready() || !jobs.every(j => Data.may(j[0]))) { msg(ready() ? 'You can only change your own runs.' : 'Saved data is still loading. Try again in a moment.'); return false; }
  busy = true; msg('Saving…'); let ok = true, queued = false; const had = new Set(prize.got.map(m => m.id)), old = {sel, jobs:jobs.map(([p, , l, b]) => [p, b ?? null, l])};
  try { for (const [path, v, local] of jobs) { if (await Data.save(path, v) === 'queued') queued = true; local(v); } }
  catch (e) { ok = false; msg(e?.code === 'permission-denied' ? 'You can view this but not change it.' : 'That didn’t save. Check your connection and try again.'); }
  busy = false;
  if (!ok) { const m = $('msg').textContent; draw(); msg(m); }
  if (ok) {
    dirty = false; draw(); offline = queued; msg(done, undo && old); offline = queued && !done;
    const ran = jobs.map(j => j[1]).filter(v => v?.status === 'done'), novel = prize.got.filter(m => !had.has(m.id));
    if (ran.length && !ran.some(v => v.pain)) won.push(...novel.sort((x, y) => (y.who === 'both') - (x.who === 'both')));   // no confetti for a run that hurt
    if (novel.length) { let o = []; try { o = JSON.parse(store.get('tc-seen')) || []; } catch {} store.set('tc-seen', JSON.stringify([...o, ...novel.map(m => m.id)])); }
  }
  return ok;
}
const clean = v => { const o = {}; for (const k in v) if (![null, '', false, undefined].includes(v[k])) o[k] = v[k]; return Object.keys(o).length ? o : null; };
const runJob = (who, id, patch) => { let v = clean({...S[who][id], ...patch}); if (v && !v.status && id.startsWith('x-')) v = null; return [`people/${who}/runs/${id}`, v, x => { if (x) S[who][id] = x; else delete S[who][id]; }, S[who][id]]; };
const personJob = (who, v) => ['people/' + who, v, x => { S.people[who] = x; }, S.people[who]];
const togJob = (d, on) => ['together/' + P.iso(d), on ? {on:true} : null, x => { if (x) S.together[P.iso(d)] = x; else delete S.together[P.iso(d)]; }, S.together[P.iso(d)]];
const person = patch => { const v = {...S.people[me], ...patch}; return personJob(me, v); };

const isOpen = () => document.body.classList.contains('sheet');
function sheet(on) {
  on = on && phone.matches; const was = isOpen(), p = $('panel');
  document.body.classList.toggle('sheet', on); p.style.transform = '';
  document.querySelectorAll('header,#nav,#monthly,#low,#cal>.in:first-child').forEach(e => { e.inert = on; });
  on ? (p.setAttribute('role', 'dialog'), p.setAttribute('aria-modal', 'true')) : (p.removeAttribute('role'), p.removeAttribute('aria-modal'));
  if (on) p.scrollTop = 0;
  try { if (on && !was) history.pushState({sheet:1}, ''); if (!on && was && history.state?.sheet) history.back(); } catch {}
}
function pick(id) { guard(() => { sel = id; msg(''); draw(); sheet(true); if (phone.matches) $('panel').focus({preventScroll:true}); }); }
function shut() { guard(() => { sheet(false); draw(); document.querySelector('#grid [aria-pressed=true]')?.focus({preventScroll:true}); }); }
addEventListener('popstate', () => { if (!isOpen()) return; if (dirty) try { history.pushState({sheet:1}, ''); } catch {} shut(); });
// Drag the top of the sheet down to close it
let y0 = null;
$('panel').addEventListener('pointerdown', e => { if (isOpen() && e.target.closest('.sh') && !e.target.closest('button')) { y0 = e.clientY; $('panel').setPointerCapture(e.pointerId); $('panel').classList.add('drag'); } });
$('panel').addEventListener('pointermove', e => { if (y0 !== null) $('panel').style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
for (const t of ['pointerup', 'pointercancel']) $('panel').addEventListener(t, e => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; $('panel').classList.remove('drag'); $('panel').style.transform = ''; if (t === 'pointerup' && d > 90) shut(); });
phone.addEventListener('change', () => sheet(false));
$('shade').onclick = shut; addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('sheet')) shut(); });
$('next1').onclick = e => { const id = e.currentTarget.dataset.id; ym = clampYm(ymOf(find(id).date)); pick(id); };
$('addrun').onclick = () => pick('new:' + today());
const go = v => { view = v; if (v !== 'home') kept[me] = v; dirty = false; draw(); scrollTo(0, 0); };

// Each runner's page remembers its own view; tapping the open page again leads back to the calendar.
const kept = {a:'cal', b:'cal'};
$('tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; guard(() => { msg(''); if (b.dataset.v) return go('home'); const p = b.dataset.p, again = view !== 'home' && p === me; if (p !== me) sel = null; me = p; store.set('tc-me', me); go(again ? 'cal' : kept[p]); }); };
$('sub').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (v && v !== view) guard(() => { msg(''); go(v); }); };
$('home').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.who) { me = b.dataset.who; store.set('tc-me', me); sel = null; go('cal'); }
  if (b.dataset.map) { mapView = b.dataset.map; drawMap(); }
  if (b.dataset.area) { area++; drawMap(); document.querySelector('[data-area]')?.focus(); }
};
document.addEventListener('click', e => { if (e.target.closest('[data-garmin]')) $('gar').showModal(); const x = e.target.closest('[data-shut]'); if (x) { $(x.dataset.shut).close(); if (x.id === 'pall') { sheet(false); guard(() => go('home')); } } });
$('grid').onclick = e => { const b = e.target.closest('button'); if (b) pick(b.dataset.id || 'new:' + b.dataset.new); };
const week = i => { const w = plan.weeks[i], r = w && plan.runs.find(r => r.w === w.w); if (!r) return; ym = clampYm(ymOf(r.date)); sel = r.id; draw(); };
$('wk').oninput = e => { const i = +e.target.value; if (dirty) drawBars(); guard(() => week(i)); };
addEventListener('resize', () => { if (plan) { drawBars(); if (view === 'home') drawMap(); } });
// Left open overnight, as on a phone's home screen: move on to the new day
let drawn = today();
const newDay = () => { if (!document.hidden && plan && today() !== drawn) { drawn = today(); if (!dirty) { sel = null; ym = 0; } draw(); } };
document.addEventListener('visibilitychange', newDay); setInterval(newDay, 60000);
$('prev').onclick = () => { ym = clampYm(ym - 1); drawGrid(); };
$('next').onclick = () => { ym = clampYm(ym + 1); drawGrid(); };
$('today').onclick = () => guard(() => { ym = clampYm(ymOf(today())); sel = null; draw(); $('month').scrollIntoView({block:'nearest'}); });
$('show').onclick = () => { showBoth = !showBoth; store.set('tc-both', showBoth ? '1' : '0'); $('show').setAttribute('aria-pressed', showBoth); drawGrid(); };
$('offer').onclick = async e => {
  const a = e.target.dataset.act, j = plan.judge; if (!a) return;
  if (a === 'settings') return guard(() => go('set'));
  const patch = a === 'accept' ? {target:j.propose, seen:j.key} : a === 'fourth' ? {fourth:20, seen:j.key} : {seen:j.key};
  guard(() => write([person(patch)], 'Saved.', true));
};
$('panel').addEventListener('input', e => { if (e.target.id !== 'f-join' && e.target.type !== 'file') dirty = true; });
$('panel').addEventListener('change', e => { if (e.target.id !== 'f-join') return; const on = e.target.checked; if (dirty) { e.target.checked = !on; return msg('Save this run first, then change this.'); } write([togJob(find(sel).date, on)], on ? 'Planned together.' : 'No longer together.'); });
function runVals() {
  const km = parseFloat($('f-km').value.replace(',', '.')), run = find(sel), ck = run?.s?.[0] === 'K' ? 10 : 5, raw = $('f-time').value.trim(), craw = $('f-check')?.value.trim();
  return {km, run, ck, raw, craw, date:$('f-date').value, sec:raw ? parseTime(raw, km) : null, check:craw ? parseTime(craw, ck) : null, test:!!$('f-test')?.checked};
}
function runErrs() {
  if (!$('form')) return {};
  const {km, run, ck, raw, craw, date, sec, check, test} = runVals(), L = run?.s?.[0], E = {}, okKm = km > 0 && km < 100;
  if (!date) E['f-date'] = 'Choose the date you ran.'; else if (P.num(date) > today()) E['f-date'] = 'This date is in the future. Choose the day you ran.';
  else if (run?.plan && Math.abs(P.num(date) - run.plan) > 6) E['f-date'] = 'More than 6 days from the plan. Add it as an extra run instead.';
  else if (P.num(date) < begin(plan)) E['f-date'] = 'This is more than a week before the plan starts.';
  if (!okKm) E['f-km'] = 'Enter the distance, like 8.5.'; else if (test && km < 4.9) E['f-km'] = 'A test needs at least 5 km.';
  if (raw && (!sec || okKm && (sec/km < 150 || sec/km > 900))) E['f-time'] = 'Check the time. Write it like 35:10 or 1:11:04.';
  else if (!raw && L === 'H') E['f-time'] = 'Add your time. The plan needs it.'; else if (!raw && test) E['f-time'] = 'A test needs a time.';
  if (craw && (!check || check/ck < 150 || check/ck > 720)) E['f-check'] = `Check the ${ck} km time.`;
  else if (!craw && 'CK'.includes(L || '-')) E['f-check'] = `Add your ${ck} km time. The plan needs it.`;
  const mv = $('f-move')?.value; if (run?.plan && $('f-move')) { if (!mv) E['f-move'] = 'Choose a date.'; else if (Math.abs(P.num(mv) - run.plan) > 6) E['f-move'] = 'Move a run by 6 days at most.'; else if (P.num(mv) >= P.num(cfg(me).date)) E['f-move'] = 'Choose a day before the race.'; else if (plan.runs.some(x => x.id !== run.id && x.date === P.num(mv))) E['f-move'] = 'There is already a run that day.'; }
  return E;
}
watchFields($('panel'), runErrs);
$('panel').addEventListener('submit', async e => {
  e.preventDefault();
  if (!valid(runErrs(), ['f-date', 'f-km', 'f-time', 'f-check'].filter($))) return;
  const {km, date, sec, check, test, run} = runVals();
  const v = {status:'done', km:Math.round(km*100)/100, sec, check, test, effort:$('f-effort').value, pain:$('f-pain').checked, note:$('f-note').value.trim(), shoe:+($('f-shoe')?.value || 1), date};
  const id = run ? run.id : 'x-' + Date.now().toString(36);
  if (await write([runJob(me, id, v)], '')) { sel = id; draw(); $('panel').scrollTop = 0; const n = plan.stats.streak; msg(`Saved. ${n > 2 ? `${n} runs in a row.` : 'Plan updated.'}`); party(); }
});
$('panel').addEventListener('click', e => { const hx = +e.target.dataset.hx; if (hx) guard(() => write([personJob(me, {...cfg(me), setup:1, accent:colorOf(me), hrMax:hx})], `Maximum heart rate is now ${hx} bpm.`, true)); });
$('panel').addEventListener('click', e => { if (e.target.dataset.hr) guard(() => { sheet(false); go('set'); $('hrset').open = true; $('hrset').scrollIntoView(); $('s-hrMax').focus({preventScroll:true}); }); });
$('panel').addEventListener('click', e => {
  if (e.target.dataset.close) return shut();
  const a = e.target.dataset.do, run = a && find(sel); if (!run) return;
  const none = {status:null, km:null, sec:null, check:null, effort:null, pain:null, note:null, test:null, shoe:null, hr:null, src:null, imp:null, route:null, hb:null, dr:null, hx:null, hc:null};
  if (a === 'clear') write([runJob(me, sel, {...none, date:null})], run.extra ? 'Run deleted.' : 'Result cleared.', true).then(ok => { if (ok && run.extra) sheet(false); });
  if (a === 'skip') write([runJob(me, sel, {...none, status:'skipped', pain:$('f-pain').checked, note:$('f-note').value.trim()})], 'Marked as skipped.', true);
  if (a === 'move') { if (!valid(runErrs(), ['f-move'])) return; const d = $('f-move').value, n = P.num(d);
    const jobs = [runJob(me, sel, {date:n === run.plan ? null : d})]; if (isTog(run.date) && n !== run.date) jobs.push(togJob(run.date, false), togJob(n, true)); ym = clampYm(ymOf(n)); write(jobs, `Moved to ${long(n)}.`, true); }
});
$('settings').addEventListener('input', e => { if (e.target.type !== 'file') dirty = true; });
$('settings').addEventListener('change', e => { if (e.target.name === 'accent') paint(e.target.value); });
$('settings').addEventListener('click', e => { if (e.target.dataset.v) guard(() => go('cal')); });
function setVals() {
  const v = i => $('s-' + i).value.trim(), n = i => parseFloat(v(i).replace(',', '.')), dist = +v('dist');
  return {v, n, dist, target:parseTime(v('target').split(':').length === 2 ? v('target') + ':00' : v('target'), dist), days:[+v('d0'), +v('d1'), +v('d2')]};
}
function setErrs() {
  if (!$('sform')) return {};
  const {v, n, dist, target, days} = setVals(), E = {}, wks = (P.num(v('date')) - P.num(v('start')))/7, inR = (i, a, b, t) => { if (!(n(i) >= a && n(i) <= b)) E['s-' + i] = t; };
  if (!v('name')) E['s-name'] = 'Enter a name.'; if (!v('race')) E['s-race'] = 'Enter the race.';
  if (!v('date')) E['s-date'] = 'Choose the race date.'; if (!v('start')) E['s-start'] = 'Choose the start date.';
  if (v('date') && v('start') && (wks < 8 || wks > 60)) E['s-start'] = 'Start 8 to 60 weeks before the race.';
  if (!target || target/dist < 170 || target/dist > 620) E['s-target'] = 'Check the target time. Write it like 3:50:00.';
  inR('startKm', 5, 120, 'Enter 5 to 120 km.'); inR('longest', 2, 42, 'Enter 2 to 42 km.'); inR('peak', 20, 130, 'Enter 20 to 130 km.'); if (!E['s-peak'] && !E['s-startKm'] && n('peak') < n('startKm')) E['s-peak'] = 'The peak can’t be below your current weekly distance.';
  if (v('hrMax') && !(n('hrMax') >= 140 && n('hrMax') <= 230)) E['s-hrMax'] = 'Enter 140 to 230 bpm, or leave it empty.';
  if (days[1] === days[0]) E['s-d1'] = 'Choose a different day from the faster session.';
  if (days[2] === days[0] || days[2] === days[1]) E['s-d2'] = 'Choose a day without another run.';
  else if (days[2] < days[0] || days[2] < days[1]) E['s-d2'] = 'Put the long run last in the week, for example on Saturday or Sunday.';
  else if ((days[2] - days[0] + 7) % 7 === 1 || (days[0] - days[2] + 7) % 7 === 1) E['s-d2'] = 'Leave a day between the long run and the faster session.';
  return E;
}
watchFields($('settings'), setErrs);
$('settings').addEventListener('submit', async e => {
  e.preventDefault();
  if (!valid(setErrs(), ['name','race','date','target','start','startKm','longest','peak','d0','d1','d2','hrMax'].map(i => 's-' + i))) return;
  const {v, n, dist, target, days} = setVals();
  const old = cfg(me), num0 = i => n(i) > 0 ? n(i) : 0;
  const c = {setup:1, accent:document.querySelector('[name=accent]:checked')?.value || colorOf(me), name:v('name'), race:v('race'), date:v('date'), dist, target, mode:document.querySelector('[name=mode]:checked').value, start:v('start'), startKm:n('startKm'), longest:n('longest'), peak:n('peak'), days, fourth:+v('fourth'), commute:num0('commute'), hrMax:Math.round(num0('hrMax')),
    gear:{shoe:v('shoe'), shoeKm:num0('shoeKm'), fast:v('fast'), fastKm:num0('fastKm'), fastFrom:v('fastFrom'), watch:v('watch'), vest:$('s-vest').checked}};
  if (old.seen && old.target === target) c.seen = old.seen;
  await write([personJob(me, c)], 'Saved. Plan updated.');
});

// ---- Garmin files. The automatic upload is in garmin-sync.mjs and uses the same P.place().
const numOf = s => { s = String(s ?? '').trim(); return parseFloat(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')); };
function csvRows(t) {
  const sep = t.split('\n')[0].split(';').length > t.split('\n')[0].split(',').length ? ';' : ',', rows = [[]]; let q = false, c = '';
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i+1] === '"') { c += x; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === sep) { rows.at(-1).push(c); c = ''; } else if (x === '\n') { rows.at(-1).push(c.replace(/\r$/, '')); c = ''; rows.push([]); } else c += x; }
  rows.at(-1).push(c); return rows.filter(r => r.length > 1);
}
function readFile(name, t) {
  t = t.replace(/^\uFEFF/, '');
  if (/\.tcx$/i.test(name)) {
    const x = new DOMParser().parseFromString(t, 'text/xml');
    return [...x.getElementsByTagNameNS('*', 'Activity')].filter(a => a.getAttribute('Sport') === 'Running').map(a => {
      const laps = [...a.getElementsByTagNameNS('*', 'Lap')], val = (l, n) => parseFloat([...l.children].find(c => c.localName === n)?.textContent) || 0;
      const id = [...a.children].find(c => c.localName === 'Id')?.textContent || '', d = new Date(id), sec = laps.reduce((s, l) => s + val(l, 'TotalTimeSeconds'), 0);
      const hr = laps.reduce((s, l) => s + (parseFloat([...l.children].find(c => c.localName === 'AverageHeartRateBpm')?.textContent) || 0)*val(l, 'TotalTimeSeconds'), 0)/sec;
      return {date:P.day(d.getFullYear(), d.getMonth() + 1, d.getDate()), km:laps.reduce((s, l) => s + val(l, 'DistanceMeters'), 0)/1000, sec, hr,
        route:Route.shorten([...a.getElementsByTagNameNS('*', 'Position')].map(p => ['LatitudeDegrees', 'LongitudeDegrees'].map(n => parseFloat(p.getElementsByTagNameNS('*', n)[0]?.textContent)))),
        ...Pulse.sum([...a.getElementsByTagNameNS('*', 'Trackpoint')].map(p => { const g = n => p.getElementsByTagNameNS('*', n)[0]?.textContent; return {t:Date.parse(g('Time'))/1000, d:parseFloat(g('DistanceMeters')), hr:parseFloat(g('HeartRateBpm'))}; }))};
    });
  }
  const [head, ...rows] = csvRows(t), col = (...n) => head.findIndex(h => n.includes(h.trim().toLowerCase()));
  const cT = col('activity type'), cD = col('date'), cK = col('distance'), cS = col('time'), cH = col('avg hr');
  if (cD < 0 || cK < 0 || cS < 0) throw new Error('columns');
  return rows.filter(r => cT < 0 || /run/i.test(r[cT])).map(r => { const m = String(r[cD]).match(/(\d{4})-(\d\d)-(\d\d)/), p = String(r[cS]).split(':').map(x => parseFloat(x.replace(',', '.'))); return m && {date:P.day(+m[1], +m[2], +m[3]), km:(k => k >= 300 ? k/1000 : k)(numOf(r[cK])), sec:p.reduce((s, x) => s*60 + x, 0), hr:numOf(r[cH])}; });
}
async function intake(list) {                             // runs: [{date, km, sec, hr}] for the open profile
  let added = 0, twice = 0, old = 0, need = 0, last = null; const who = me, start = begin(plan);   // the tabs may change while this runs
  for (const x of list.filter(P.isRun).sort((a, b) => a.date - b.date)) {
    if (x.date < start || x.date > today()) { old++; continue; }
    const at = P.place(plans[who], S[who], x);
    if (!at) { twice++; continue; }
    const {id, r} = at;
    if (!await write([runJob(who, id, at.log)], '')) return 'Some runs didn’t save. Upload the file again; saved runs won’t be added twice.';
    added++; last = id; if (r && 'CK'.includes(r.s[0])) need++;
  }
  if (last && me === who) { sel = last; ym = clampYm(ymOf(find(last).date)); draw(); }
  return `${added} ${added === 1 ? 'run' : 'runs'} added${added ? ', plan updated' : ''}.${twice ? ` ${twice} already saved.` : ''}${old ? ` ${old} outside the plan’s dates.` : ''}${need ? ' Add the check time so it counts as a test.' : ''}`;
}
async function open1(f) {                                 // a plain file, or the TCX and CSV files inside a .zip
  if (!/\.zip$/i.test(f.name)) return [[f.name, await f.text()]];
  const b = new Uint8Array(await f.arrayBuffer()), v = new DataView(b.buffer), out = []; let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip');
  for (let i = 0, o = v.getUint32(e + 16, true); i < v.getUint16(e + 10, true); i++) {
    const n = v.getUint16(o + 28, true), name = new TextDecoder().decode(b.subarray(o + 46, o + 46 + n)), size = v.getUint32(o + 20, true), at = v.getUint32(o + 42, true), how = v.getUint16(o + 10, true);
    if (/\.(tcx|csv)$/i.test(name) && !/^__MACOSX/.test(name)) { const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), part = new Blob([b.subarray(s, s + size)]); out.push([name, await (how ? new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : part).text()]); }
    o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
  if (!out.length) throw new Error('empty zip');
  return out;
}
async function readAll(files) {
  const list = []; let bad = 0;
  for (const f of files) { try { for (const [n, t] of await open1(f)) list.push(...readFile(n, t).filter(P.isRun)); } catch { bad++; } }
  return {list, bad};
}
const BAD = 'That file couldn’t be read. Use Export to TCX, or Export CSV in English, from Garmin Connect on the web.';
// One file for the open run. The run in the calendar decides where it goes, not the matching rules.
async function uploadOne(files) {
  const id = sel, who = me, r = String(id).startsWith('new:') ? {id, date:+id.slice(4), extra:true} : find(id);
  if (!r || !files.length) return;
  umsg(''); msg('Reading…');
  const {list, bad} = await readAll(files);
  if (!list.length) return umsg(bad ? BAD : 'No run found in that file.');
  const near = [...list].sort((a, b) => Math.abs(a.date - r.date) - Math.abs(b.date - r.date) || b.km - a.km), x = near[0];
  if (list.length > 1 && x.date !== r.date) return umsg(`That file has no run on ${long(r.date)}.`);
  if (x.date > today()) return umsg('The run in that file is in the future.');
  if (Math.abs(x.date - (r.plan ?? r.date)) > 6) return umsg(`That run is from ${long(x.date)}, more than 6 days from this one. Open the right day and upload it there.`);
  const km = Math.round(x.km*100)/100, sec = Math.round(x.sec), iso = P.iso(x.date), imp = `${iso}-${sec}`;
  const dup = Object.entries(S[who]).find(([k, l]) => k !== id && P.same(l, iso, km, sec, imp));
  if (dup) return umsg(`That run is already saved on ${long(P.num(dup[1].date))}.`);
  const to = r.extra && String(id).startsWith('new:') ? 'x-' + imp : id;
  if (await write([runJob(who, to, {status:'done', km, sec, hr:x.hr > 0 ? Math.round(x.hr) : null, src:'garmin', imp, date:iso, route:x.route || null, hb:x.hb || null, dr:x.dr ?? null, hx:x.hx || null, hc:x.hc || null, shoe:S[who][to]?.shoe || r.shoe || 1})], '')) {
    if (me === who) { sel = to; ym = clampYm(ymOf(x.date)); draw(); }
    msg(`Saved${x.date !== r.date ? ` as run on ${long(x.date)}` : ''}. Now add how it felt.`); party();
  }
}
$('panel').addEventListener('change', e => { if (e.target.id !== 'g-one') return; const f = [...e.target.files]; e.target.value = ''; uploadOne(f); });
$('settings').addEventListener('change', async e => {
  if (e.target.id !== 'g-many') return;
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  if (dirty) return umsg('Save your other changes first.');
  umsg(''); msg('Reading…');
  const {list, bad} = await readAll(files), t = list.length ? await intake(list) : bad ? '' : 'No runs found.';
  umsg(bad ? BAD : ''); msg(t); party();
});

// ---- Refresh button: starts the Garmin job on GitHub now. Its key can only start jobs and sits in the database, which only the two runners can read.
const REPO = window.CONFIG?.repo || (location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] + '/' + location.pathname.split('/')[1] : '');
const nap = ms => new Promise(r => setTimeout(r, ms)), uploads = () => ['a','b'].flatMap(w => Object.entries(S[w]).filter(([, l]) => l.src === 'garmin').map(([k]) => w + k));
const spin = on => { $('sync').setAttribute('aria-busy', on); };
async function hub(path, body) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/garmin.yml/${path}`, {method:body ? 'POST' : 'GET', cache:'no-store', headers:{Accept:'application/vnd.github+json', Authorization:'Bearer ' + S.together.github.key}, ...(body && {body:JSON.stringify(body)})});
  if (!r.ok) throw Object.assign(Error('github'), {status:r.status});
  return body ? null : (await r.json()).workflow_runs?.[0];
}
function askKey(t) { $('gkm').textContent = t; $('gkm').hidden = !t; if (!$('gar').open) $('gar').showModal(); $('gkh').scrollIntoView(); $('gk').focus({preventScroll:true}); }
async function refresh() {
  if ($('sync').getAttribute('aria-busy') === 'true') return;
  if (!ready()) return msg('Saved data is still loading. Try again in a moment.');
  if (!S.together.github?.key) return askKey('');
  const had = new Set(uploads()); spin(true); msg('Checking Garmin…');
  try {
    const last = (await hub('runs?per_page=1'))?.id || 0, end = Date.now() + 240000; let run;
    await hub('dispatches', {ref:'main'});
    do { await nap(4000); try { run = await hub('runs?per_page=1'); } catch (e) { if (e.status) throw e; } } while (!(run?.id > last && run.status === 'completed') && Date.now() < end);   // a short loss of connection is fine
    if (!(run?.id > last && run.status === 'completed')) msg('GitHub is slow right now. New runs will appear by themselves.');
    else if (run.conclusion !== 'success') msg('The Garmin upload failed. Open Actions on GitHub to see why.');
    else { await nap(1500); const n = uploads().filter(k => !had.has(k)).length; msg(n ? `${n} new ${n === 1 ? 'run' : 'runs'}.` : 'No new runs.'); party(); }
  } catch (e) {
    if ([401, 403, 404].includes(e.status)) { msg(''); askKey(e.status === 401 ? 'This key has expired or is wrong. Create a new one.' : 'This key can’t start the upload. Check the repository and the Actions permission.'); }
    else msg(e.status ? 'GitHub didn’t accept that. Try again later.' : 'No connection. Try again.');
  }
  spin(false);
}
$('sync').onclick = refresh;
$('gkl').href = 'https://github.com/settings/personal-access-tokens/new?name=Marathon+app+refresh&description=Starts+the+Garmin+upload&expires_in=365&actions=write' + (REPO && '&target_name=' + REPO.split('/')[0]);
$('gkf').onsubmit = async e => {
  e.preventDefault(); const key = $('gk').value.trim();
  if (!/^github_pat_\w{20,}$/.test(key)) return askKey('A GitHub key starts with github_pat_. Copy the whole key.');
  if (dirty) return askKey('Close this and save your other changes first.');
  $('gk').value = ''; if (await write([['together/github', {key}, x => { S.together.github = x; }]], '')) { $('gar').close(); refresh(); } else askKey($('msg').textContent);
};

// ---- Start, and keep typed text when a new version loads
function start(who) {
  Data.mine = who; if (!store.get('tc-me')) me = who;
  document.body.classList.remove('out'); document.body.classList.add('wait'); $('login').hidden = true;
  $('state').textContent = 'Loading saved data…';
  draw();
  const wake = () => { document.body.classList.remove('wait'); clearTimeout(slow); };
  const slow = setTimeout(() => { document.body.classList.remove('wait'); if (!ready()) $('state').textContent = 'No connection. You can look, but not save yet.'; }, 10000);
  Data.open((k, v, sure) => {
    if (!ready() && !dirty) { sel = null; ym = 0; }          // the first pick was made on the starting plan
    S[k] = v; if (sure) got[k] = true;
    if (ready()) { wake(); $('state').textContent = ''; }
    if (!busy) { soft = true; try { draw(); } finally { soft = false; } }
  }, () => { wake(); for (const k in got) delete got[k]; $('state').textContent = 'Saved data can’t be reached. Reload the page to try again.'; });
}
// ---- Login
const WRONG = {'auth/invalid-credential':'Email or password is wrong.', 'auth/wrong-password':'Email or password is wrong.', 'auth/user-not-found':'Email or password is wrong.', 'auth/invalid-email':'Check the email address.', 'auth/too-many-requests':'Too many tries. Wait a few minutes.', 'auth/network-request-failed':'No connection. Try again.'};
const why = c => WRONG[c] || (/api-key/.test(c) ? 'The apiKey in config.js isn’t right.' : /configuration-not-found|operation-not-allowed/.test(c) ? 'Email/Password isn’t turned on in Firebase yet.' : '');
const lmsg = t => { $('l-msg').textContent = t; };
function login(t) { document.body.classList.remove('wait'); document.body.classList.add('out'); $('login').hidden = false; lmsg(t || ''); }
$('login').addEventListener('submit', async e => {
  e.preventDefault(); const m = $('l-mail').value.trim(), p = $('l-pass').value; if (!m || !p) return lmsg('Enter your email and password.');
  $('l-go').disabled = true; lmsg('');
  try { await cloud.signIn(m, p); $('l-pass').value = ''; } catch (x) { lmsg(why(x?.code) || 'That didn’t work. Try again.'); }
  $('l-go').disabled = false;
});
$('l-new').onclick = async () => { const m = $('l-mail').value.trim(); if (!m) return lmsg('Enter your email first.'); try { await cloud.reset(m); } catch (x) { if (WRONG[x?.code] && x.code !== 'auth/user-not-found') return lmsg(WRONG[x.code]); } lmsg('If this address has an account, a reset email is on its way.'); };
// ---- Backup: one runner's settings and runs
function backup() {
  const f = new Blob([JSON.stringify({app:'marathon-training', v:1, person:S.people[me] || SETUP[me], runs:S[me]}, null, 1)], {type:'application/json'}), l = document.createElement('a');
  l.href = URL.createObjectURL(f); l.download = `training-backup-${P.iso(today())}.json`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5000);
}
async function restoreFrom(f) {
  let j; try { j = JSON.parse(await f.text()); } catch {}
  if (j?.app !== 'marathon-training' || j.v !== 1) return umsg('That file isn’t a backup from this app.');
  const who = me, jobs = Object.entries(j.runs || {}).filter(([k, v]) => /^[\w-]{1,80}$/.test(k) && v && typeof v === 'object').map(([k, v]) => runJob(who, k, v)).filter(x => x[1]);
  if (j.person) { try { P.build({...BLANK, ...j.person, gear:{...BLANK.gear, ...j.person.gear}}, {}, today()); jobs.unshift(personJob(who, j.person)); } catch { return umsg('The settings in that backup are damaged.'); } }
  if (!jobs.length) return umsg('That backup is empty.');
  await write(jobs, `Backup restored: ${j.person ? 'settings and ' : ''}${jobs.length - (j.person ? 1 : 0) === 1 ? '1 run' : jobs.length - (j.person ? 1 : 0) + ' runs'}.`);
}
$('settings').addEventListener('click', e => { const a = e.target.dataset.acc; if (a === 'save') backup(); if (a === 'out') guard(async () => { await cloud.signOut(); location.reload(); }); });
$('settings').addEventListener('change', e => { if (e.target.id !== 'g-back') return; const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (dirty) return umsg('Save your other changes first.'); umsg(''); restoreFrom(f); });

let begun = false, refused = store.get('tc-no') ? 'This account has no access.' : ''; store.set('tc-no', '');
if (/PASTE/.test(JSON.stringify(window.CONFIG || 'PASTE'))) login('Not set up yet: config.js still has places marked PASTE, or a typing error.');
else if (!window.cloud) login('The app couldn’t load. Reload the page.');
else cloud.onUser(who => {
  if (who === null) { if (begun) location.reload(); else login(refused); return; }
  if (who === '') { refused = 'This account has no access.'; return cloud.signOut().then(() => { store.set('tc-no', '1'); location.reload(); }); }
  if (!begun) { begun = true; start(who); }
});
}
