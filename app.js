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
  const c = cfg(me), dis = view === 'set', raced = plan.runs.find(r => r.s[0] === 'R'), soon = raced && !raced.log?.status && raced.date >= today(), home = view === 'home'; paint(home ? '#f8f2eb' : colorOf(me));
  const at = home ? 'home' : me, left = Math.max(0, P.num(c.date) - today()), days = left === 1 ? 'day' : 'days';
  $('tabs').innerHTML = `<button class="b" data-v="home"${home ? ' aria-current="page"' : ''}><span>Together</span></button>` + ['a','b'].map(p => `<button class="b" data-p="${p}" style="--at:var(--c${p})"${at === p ? ' aria-current="page"' : ''}><i class="dot" style="--c:var(--c${p})"></i><span>${esc(nameOf(p))}</span></button>`).join('');
  $('sub').innerHTML = ['cal', ...(soon || view === 'race' ? ['race'] : []), 'set'].map(v => `<button data-v="${v}" aria-pressed="${view === v}">${{cal:'Training', race:'Race', set:'Settings'}[v]}</button>`).join('');
  $('sub').setAttribute('aria-label', nameOf(me)); $('sub').hidden = $('race').hidden = home;
  const gone = P.num(c.date) < today();
  $('title').textContent = !home ? nameOf(me) : gone ? c.race : left ? `${left} ${days} to ${c.race}` : `Today: ${c.race}`;
  $('race').textContent = `${left} ${days} to go`;
  $('cal').hidden = $('low').hidden = view !== 'cal'; $('home').hidden = !home; $('settings').hidden = !dis; $('rday').hidden = view !== 'race'; if (view !== 'race' || !raced) zoomOut(); if (view === 'race') $('big').open ? stale = true : raced ? drawRace(raced) : $('rday').replaceChildren();
  $('show').textContent = `Show ${nameOf(other())}`; $('show').setAttribute('aria-pressed', showBoth);
  drawStats(c); drawEasy(); drawTrend(); $('pulse').hidden = $('easy').hidden && $('trend').hidden; drawNext(); drawBars(); drawOffer(c); drawGrid(); drawWhy();
  if (!dirty) dis ? soft && $('sform') && ready() && setFor === JSON.stringify(c) + me || (drawSettings(c), setFor = ready() ? JSON.stringify(c) + me : '') : drawPanel(); else drawCheer();
  prize = Rewards.build(plans, new Set(Object.entries(S.together).filter(([, v]) => v.on).map(([k]) => P.num(k)))); if (home) drawHome(); marks();
  if (was && !ae.isConnected) document.querySelector(was)?.focus({preventScroll:true});   // redrawing must not lose keyboard focus
}
let prize = null, setFor = '';
const badge = m => { const l = Rewards.label(m); return `<div class="med" style="--ring:${ring(m.who)}"><b class="n">${esc(l.big)}</b><span>${esc(l.unit)}</span></div>`; };
const whose = m => m.who === 'both' ? 'Both' : nameOf(m.who);
function drawHome() {
  const Z = prize, seg = (p, v, of) => `<i style="--c:var(--c${p});--v:${Math.min(100, v/of*100)}%"></i>`;
  $('htot').innerHTML = `<b class="n">${Math.round(Z.km.a + Z.km.b)} km</b><span>run so far</span>`;
  $('hsum').innerHTML = ['a','b'].map(p => `<button class="who" data-who="${p}"><span class="nm"><i class="dot" style="--c:var(--c${p})"></i>${esc(nameOf(p))}</span><b class="n">${Math.round(Z.km[p])} km</b></button>`).join('');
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
  document.querySelectorAll('[data-map]').forEach(b => b.setAttribute('aria-pressed', b.dataset.map === mode)); $('hmaph').textContent = mode === 'days' ? 'Training days' : 'Training routes';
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
  const cv = $('routes'), w = cv.clientWidth, z = Math.min(3, devicePixelRatio || 1), x = cv.getContext('2d'); if (!w) return;
  const pt = g.t.flatMap(q => q.pts), la = pt.map(q => q[0]), lo = pt.map(q => q[1]), ext = a => a.reduce(([m, n], v) => [Math.min(m, v), Math.max(n, v)], [1e9, -1e9]), [a0, a1] = ext(la), [o0, o1] = ext(lo), f = Math.cos((a0 + a1)/2*Math.PI/180);
  const h = Math.round(Math.max(240, Math.min(cv.clientHeight, w*Math.max(a1 - a0, .004)/Math.max((o1 - o0)*f, .004) + 12))); cv.style.height = h + 'px'; cv.width = w*z; cv.height = h*z; x.scale(z, z);   // no empty bands around wide routes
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
// ---- Cheers: a reaction and short messages on each other's finished runs. One entry per writer and run (together/c-<writer>-<runner>-<run>), so two people writing at once never overwrite each other.
const CHEERS = [['🔥', 'Fire'], ['👏', 'Clap'], ['💪', 'Strong'], ['❤️', 'Love']], DAYMS = 864e5;
const cheerKey = (by, who, id) => `c-${by}-${who}-${id}`, sign = v => CHEERS.some(c => c[0] === v?.r) ? v.r : '', said = v => Array.isArray(v?.m) ? v.m.filter(x => x && typeof x.x === 'string' && x.t > 0) : [];
const cheerOf = (by, who, id) => S.together[cheerKey(by, who, id)], lastOf = v => Math.max(sign(v) ? +v.rt || 0 : 0, ...said(v).map(x => x.t));
// What has been seen is kept per runner, not per device: viewed on the phone means viewed on the computer too.
let own0 = {}, picked = null; try { own0 = JSON.parse(store.get('tc-cheer')) || {}; } catch {}
const seenKey = () => 's-' + Data.mine, seenAt = k => Math.max(own0[k] || 0, +S.together[seenKey()]?.v?.[k] || 0);
const drafts = {};
const doneRun = (p, id) => [...plans[p].runs, ...plans[p].extras].find(r => r.id === id && r.log?.status === 'done');
const unseen = () => !ready() || !Data.mine ? [] : Object.entries(S.together).map(([k, v]) => { const m = k.match(/^c-([ab])-([ab])-(.+)$/); return m && m[1] !== Data.mine && {k, v, who:m[2], id:m[3], t:lastOf(v)}; }).filter(h => h && h.t > seenAt(h.k) && doneRun(h.who, h.id)).sort((x, y) => y.t - x.t);
function noted() {                                        // the open run counts as viewed
  const h = unseen().find(h => h.who === me && h.id === sel); if (!h) return false;
  const cheered = sign(h.v) && +h.v.rt > seenAt(h.k); own0[h.k] = h.t; store.set('tc-cheer', JSON.stringify(own0));
  const v = {...S.together[seenKey()]?.v}; for (const k in own0) v[k] = Math.max(v[k] || 0, own0[k]); S.together[seenKey()] = {v}; Data.save('together/' + seenKey(), {v}).catch(() => {});
  if (cheered) setTimeout(() => burst(sign(h.v), document.querySelector('#cheer .got span')), 350);
  return true;
}
const icon = h => { const w = said(h.v).at(-1); return w && w.t >= (sign(h.v) ? +h.v.rt || 0 : 0) ? '💬' : sign(h.v); };
const popped = new Set();
function marks() {                                        // what is new, next to the runner's name and on the run, until that run is opened
  const U = unseen(), put = (b, h, at, tab) => { b.querySelector('.fresh')?.remove(); if (!h) return; const id = `${tab}${h.k}${h.t}`, first = !popped.has(id); popped.add(id);
    at.insertAdjacentHTML('beforeend', `<span class="fresh${first ? ' pop' : ''}">${tab ? `<span class="vh">, new ${icon(h) === '💬' ? 'message' : 'reaction'} </span>` : ''}${icon(h)}</span>`); };
  document.querySelectorAll('#tabs [data-p]').forEach(b => put(b, U.find(h => h.who === b.dataset.p), b, 1));
  document.querySelectorAll('#grid [data-id]').forEach(b => { const h = U.find(h => h.who === me && h.id === b.dataset.id); if (!h) return; const m = b.querySelector('.m'); m.textContent = m.textContent.replace(/^(✓|💬|🔥|👏|💪|❤️)\s*/u, ''); put(b, h, m, 0); m.prepend(m.lastChild); b.setAttribute('aria-label', b.getAttribute('aria-label') + `, new ${icon(h) === '💬' ? 'message' : 'reaction'}`); });
}
function burst(t, at) {
  if (!at?.animate || matchMedia('(prefers-reduced-motion:reduce)').matches) return; const q = at.getBoundingClientRect(), x = q.left + q.width/2, y = q.top + q.height/2;
  for (let i = 0; i < 12; i++) {
    const e = document.createElement('i'), a = -Math.PI/2 + (Math.random() - .5)*2.2, v = 70 + Math.random()*110, X = Math.cos(a)*v, Y = Math.sin(a)*v; e.className = 'fly'; e.ariaHidden = 'true'; e.textContent = t; e.style.left = x + 'px'; e.style.top = y + 'px'; document.body.append(e);
    e.animate([{transform:'translate(-50%,-50%) scale(.4)', opacity:1}, {transform:`translate(calc(-50% + ${X}px),calc(-50% + ${Y}px)) scale(1)`, opacity:1, offset:.55}, {transform:`translate(calc(-50% + ${X*1.15}px),calc(-50% + ${Y + 50}px)) scale(.9)`, opacity:0}], {duration:1100 + Math.random()*400, easing:'cubic-bezier(.2,.7,.4,1)'}).onfinish = () => e.remove();
  }
}
function drawCheer() {
  const box = $('cheer'); if (!box) return; if (picked === me + sel && view === 'cal' && !document.hidden && (!phone.matches || isOpen()) && noted()) drawGrid(); const I = Data.mine, O = I === 'a' ? 'b' : 'a', own = me === I, mineV = cheerOf(I, me, sel), theirs = cheerOf(O, me, sel), got = own ? sign(theirs) : sign(mineV);
  const talk = [...said(mineV).map(x => ({...x, by:I})), ...said(theirs).map(x => ({...x, by:O}))].sort((x, y) => x.t - y.t), typing = document.activeElement?.id === 'say';
  if (!I || own && !got && !talk.length) { box.innerHTML = ''; return; }              // nothing to answer yet
  const h = (own ? got ? `<p class="got"><span>${got}</span>from ${esc(nameOf(O))}</p>` : '' : `<div class="cheers" role="group" aria-label="Cheer this run">${CHEERS.map(([c, n]) => `<button type="button" data-cheer="${c}" aria-label="${n}" aria-pressed="${got === c}">${c}</button>`).join('')}</div>`)
    + (talk.length ? `<ul aria-label="Comments">${talk.map((x, i) => { const d = new Date(x.t), day = P.num(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`), head = `${esc(nameOf(x.by))} <span>${day === today() ? '' : dm(day) + ', '}${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</span>`; return `<li class="${x.by === I ? 'my' : ''}"><small>${head}</small><p style="background:${mix(colorOf(x.by), '#403c39', .3)}">${esc(x.x)}</p>${x.by === I ? `<button type="button" class="un" data-unsay="${x.t}" aria-label="Remove this comment">×</button>` : ''}</li>`; }).join('')}</ul>` : '')
    + `<form id="sayf"><input id="say" maxlength="140" autocomplete="off" enterkeyhint="send" aria-label="Comment for ${esc(nameOf(O))}" placeholder="Write a comment"><button class="b" type="submit">Send</button></form>`;
  if (box.dataset.h === h) return; box.dataset.h = h; box.innerHTML = h; $('say').value = drafts[me + sel] || ''; if (typing) $('say').focus({preventScroll:true});
}
async function cheer(change) {
  if (!ready()) return msg('Saved data is still loading. Try again in a moment.'), false;
  const k = cheerKey(Data.mine, me, sel), old = S.together[k], v = {...(sign(old) ? {r:old.r, rt:+old.rt || Date.now()} : {}), m:said(old).map(({t, x}) => ({t, x}))}; change(v);
  const put = x => { if (x) S.together[k] = x; else delete S.together[k]; soft = true; try { draw(); } finally { soft = false; } }, now = v.r || v.m.length ? v : null; put(now);
  try { if (await Data.save('together/' + k, now) === 'queued') msg('No connection. It will be sent once you’re online.'); return true; }
  catch { put(old); msg('That didn’t send. Check your connection and try again.'); return false; }
}
$('panel').addEventListener('click', e => {
  const c = e.target.closest('[data-cheer]'), u = e.target.closest('[data-unsay]');
  if (c) { const t = c.dataset.cheer, on = c.getAttribute('aria-pressed') !== 'true'; if (on) burst(t, c); cheer(v => { if (on) { v.r = t; v.rt = Date.now(); } else { delete v.r; delete v.rt; } }); }
  if (u) cheer(v => { v.m = v.m.filter(x => x.t !== +u.dataset.unsay); });
});
$('panel').addEventListener('submit', async e => {
  if (e.target.id !== 'sayf') return; e.preventDefault(); e.stopImmediatePropagation(); const k = me + sel, t = $('say').value.trim().slice(0, 140); if (!t) return;
  drafts[k] = ''; $('say').value = ''; if (!await cheer(v => { v.m = [...v.m, {t:Date.now(), x:t}].slice(-20); })) { drafts[k] = t; if ($('say') && me + sel === k) $('say').value = t; }
});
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
  b.hidden = !r || view !== 'cal'; if (!r) return; const w = airFor(r);
  const q = w?.parts && Race.brief(w.parts);                 // only the essentials: reasons and details are one tap away
  b.dataset.id = r.id; b.innerHTML = `<span>${r.date === t ? 'Today' : 'Next: ' + long(r.date)}${startOf(r) ? ', ' + startOf(r) : ''}</span><b>${kmf(r.km)} km, ${esc(r.title)}</b><span>${esc(r.pace.replace(/, then \d+ × 20 seconds.*/, ''))}</span>${q ? three(q) : ''}`;
}
function drawStats(c) {
  const s = plan.stats, j = plan.judge, nt = plan.nextTest;
  const st = {none:'', behind:'behind', stretch:P.hm(c.target) + ' is a stretch', on:'on target', ahead:'ahead'}[j.state];
  const shoes = [[c.gear.shoe, s.shoe1], ...(c.gear.fast ? [[c.gear.fast, s.shoe2]] : [])];
  const tr = s.easyNow && s.easyBefore ? Math.round(s.easyNow - s.easyBefore) : null;
  const row = (n, v, x, id) => `<div><span>${n}</span><div><b class="n"${id ? ` id="${id}"` : ''}>${esc(v)}</b>${x ? `<small>${esc(x)}</small>` : ''}</div></div>`;
  $('stats').innerHTML = row('Target', P.hms(c.target), '', 'goal') + (j.test ? row('Estimate', `${P.hm(j.fast)}–${P.hm(j.safe)}`, st) : row('Estimate', '–', nt ? `after ${dm(nt.date)}` : ''));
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
  put('stats2', M);
}
function drawBars() {
  const W = plan.weeks, max = Math.max(...W.map(w => Math.max(w.target, w.done))), cur = find(sel), cw = cur ? cur.w : -1;
  $('bars').style.gridTemplateColumns = `repeat(${W.length},minmax(0,1fr))`;
  $('bars').innerHTML = W.map(w => `<div class="${cw === w.w ? 'on' : ''}"><i style="height:${Math.max(w.target, w.done)/max*100}%"><i style="height:${w.done/Math.max(w.target, w.done, 1)*100}%"></i></i></div>`).join('');
  const at = Math.max(0, W.findIndex(x => x.w === cw)), w = W[at], [a, b] = lim(), k = $('wk');
  k.min = 0; k.max = W.length - 1; k.value = at; k.style.setProperty('--tw', k.clientWidth/W.length + 'px');
  k.setAttribute('aria-valuetext', `${w.w ? 'Week ' + w.w : 'Opening days'}, ${kmf(w.target)} km planned, ${kmf(w.done)} km run`);
  $('c1').textContent = MON[a%12]; $('c2').textContent = MON[b%12];
  const now = today() >= w.start && today() < w.start + 7;
  $('weekcap').innerHTML = `<span>${now ? 'This week' : w.w ? `Week ${w.w}, ${w.phase.toLowerCase()}` : 'Opening days'}</span><b class="n">${kmf(w.done)}</b><i>of ${kmf(w.target)} km</i>`;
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
      return `<button class="r ${r.kind} ${st === 'skipped' ? 'skipped' : ''}" data-id="${esc(r.id)}" aria-pressed="${r.id === sel}" aria-label="${esc(long(d) + ', ' + kmf(km) + ' km, ' + r.title + (st ? ', ' + st : '') + (tg ? ', together' : ''))}"><span class="n">${kmf(km)}</span><em>${SHORT[r.kind] || ''}</em><span class="m">${st === 'done' ? sign(cheerOf(other(), me, r.id)) || '✓ ' : ''}${tg ? '+1' : ''}</span></button>`;
    }).join('') + (!rs.length && can() ? `<button class="add" data-new="${d}" aria-label="Add a run on ${long(d)}">+</button>` : '') + f.map(r => `<div class="fr" title="${esc(nameOf(other()) + ': ' + r.title)}"><i class="dot" style="--c:var(--c${other()});display:inline-block;margin-right:5px"></i><i style="font-style:normal">${esc(nameOf(other()).slice(0, 8))} </i>${kmf(r.log?.km ?? r.km)}${r.log?.status === 'done' ? ' ✓' : ''}</div>`).join('') + '</div>';
  }
  $('grid').innerHTML = h; marks();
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
function goals(r, B) {                                   // the target pace of each kilometre: [fastest, slowest], or null where it can't be known
  const L = r.extra || r.log.test ? '' : r.s[0], mid = (r.p?.E[0] + r.p?.E[1])/2; let km = 0; const five = x => [x - 5, x + 5];
  return B.map(q => { const at = km + .5; km += q.m/1000;
    if (L === 'E' || L === 'S') return r.p.E;
    if (L === 'T' || L === 'M') { const f = r.p[L]; return q.v <= f[1] + 10 ? f : q.v >= r.p.E[0] - 10 ? r.p.E : null; }   // a kilometre that is part fast, part easy has no single target
    if (L === 'C' || L === 'K') return at < 2 ? r.p.E : five((r.secs - 2*mid)/(L === 'K' ? 10 : 5));
    if (L === 'H') return five(r.secs/r.km);
    if (L === 'R') return five(r.p.rp + (at < 5 ? 5 : 0));
    return null; });
}
function laps(r) {                                       // one step per kilometre, as wide as it took, so it lines up with the heart rate curve above. Grey: target
  const B = Pulse.laps(r.log.ks); if (r.log.status !== 'done' || B.length < 2) return '';
  const G = goals(r, B), L = r.extra ? 'E' : r.s[0], race = 'CKHR'.includes(L), e = 'EHR'.includes(L) && Pulse.even(r.log.ks), all = [...B.map(q => q.v), ...G.flatMap(g => g || [])].map(v => 1/v);
  const mid = [...all].sort((a, b) => a - b)[all.length >> 1], hi = Math.max(...all), lo = Math.max(mid*.6, Math.min(...all)), at = v => Math.round(Math.max(0, Math.min(100, 6 + (1/v - lo)/(hi - lo || 1)*88))*10)/10;
  const off = B.map((q, i) => { const g = G[i]; return !g ? 0 : q.v < g[0] - 5 ? Math.round(q.v - g[0]) : q.v > g[1] + 5 ? Math.round(q.v - g[1]) : 0; }), n = f => off.filter((x, i) => f(x) && B[i].m === 1000).length, fast = n(x => x < 0), slow = n(x => x > 0), N = B.filter(q => q.m === 1000).length;
  const word = x => x < 0 ? race ? 'faster' : 'too fast' : 'slower', say = i => `Km ${i + 1}: ${P.mmss(B[i].v)}${G[i] ? off[i] ? `, ${Math.abs(off[i])} s ${word(off[i])}` : ', on target' : ''}`;
  const head = !G.some(Boolean) ? 'Pace per km' : !fast && !slow ? 'Pace on target' : [fast && `${race ? 'Faster' : 'Too fast'} in ${fast}`, slow && `${fast ? 'slower' : 'Slower'} in ${slow}`].filter(Boolean).join(', ') + ` of ${N} km`;
  const sets = [...new Set(G.filter(Boolean).map(g => P.rng(...g)))], big = e && (Math.abs(e.first) >= Math.abs(e.last) ? ['First', e.first] : ['Last', e.last]);
  return `<div class="ks"><b>${head}</b><div class="kv" role="img" aria-label="${B.map((q, i) => say(i)).join('. ')}">${B.map((q, i) => { const g = G[i], y = at(q.v), o = off[i], edge = o && at(o < 0 ? g[0] : g[1]);
    return `<i data-k="${say(i)}" style="flex:${q.s}"${o ? ` class="${o < 0 ? race ? 'good' : 'fast' : 'slow'}"` : ''}>${g ? `<u style="bottom:${at(g[1])}%;height:${Math.max(5, at(g[0]) - at(g[1]))}%"></u>` : ''}${o ? `<s style="bottom:${Math.min(y, edge)}%;height:${Math.abs(y - edge)}%"></s>` : ''}<b style="bottom:${y}%"></b></i>`; }).join('')}</div><div class="cap"><span>${sets.length ? `Target ${sets.slice(0, 2).join(' and ')}/km` : 'Tap for each km'}</span></div></div>${big && Math.abs(big[1]) >= 10 ? `<p class="note">${big[0]} ${e.k === 1 ? 'km' : e.k + ' km'} ${Math.abs(big[1])} s/km ${big[1] < 0 ? 'faster' : 'slower'} than the rest.${big[0] === 'First' && big[1] < 0 && !r.log.test ? ' Start slower next time.' : ''}</p>` : ''}`;
}
const touchLap = e => { const b = e.target.closest?.('.kv'); if (!b) return; const i = [...b.children].find(x => e.clientX <= x.getBoundingClientRect().right) || b.lastChild; b.querySelector('.on')?.classList.remove('on'); i.classList.add('on'); b.closest('.ks').querySelector('.cap span').textContent = i.dataset.k; };
$('panel').addEventListener('pointerdown', touchLap); $('panel').addEventListener('pointermove', touchLap);

// ---- Race day
let sky = null, asked = '';
const packed = () => { try { const x = JSON.parse(store.get('tc-pack-' + me)); return Array.isArray(x) ? x : []; } catch { return []; } };
async function forecast(k, c) {                           // the place is the race's, not yours. The last forecast stays readable without a connection
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${k.lat}&longitude=${k.lon}&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m&start_date=${c.date}&end_date=${c.date}`, r = await fetch(u, {cache:'no-store', referrerPolicy:'no-referrer'});
  if (!r.ok) throw Error('weather'); return r.json();
}
function askSky(k, c) {
  const key = c.date + '|' + P.iso(today()) + '|' + new Date().getHours(); if (asked === key) return; asked = key;
  try { const o = JSON.parse(store.get('tc-sky')); if (o?.date === c.date) sky = o; } catch {}
  forecast(k, c).then(j => { sky = {date:c.date, at:Date.now(), j}; store.set('tc-sky', JSON.stringify(sky)); if (view === 'race') draw(); }).catch(() => { asked = ''; if (view === 'race' && !sky) $('sky')?.replaceChildren('No forecast right now.'); });
}
// ---- Weather for the next runs, up to a week ahead: at the town from Settings, otherwise about where that runner last ran (rounded to some 10 km)
let air = null, airAsked = '';
async function airAt([la, lo]) {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=temperature_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m&forecast_days=8&timezone=auto`, {cache:'no-store', referrerPolicy:'no-referrer'});
  if (!r.ok) throw Error('weather'); return r.json();
}
async function findTown(t) {                              // {town, at}, or null if there is no such place
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(t)}`, {referrerPolicy:'no-referrer'}); if (!r.ok) throw Error('town');
  const x = (await r.json())?.results?.[0]; return x && Number.isFinite(x.latitude) && Number.isFinite(x.longitude) ? {town:String(x.name).slice(0, 60), at:[Math.round(x.latitude*10)/10, Math.round(x.longitude*10)/10]} : null;
}
function spotOf() {
  const c = cfg(me); if (c.town && Array.isArray(c.at) && c.at.length === 2 && c.at.every(Number.isFinite)) return {at:c.at, name:c.town};
  const r = [...plan.runs, ...plan.extras].filter(r => r.log?.status === 'done' && typeof r.log.route === 'string').sort((x, y) => y.date - x.date)[0], q = r && Route.decode(r.log.route)[0];
  return q && q.every(Number.isFinite) ? {at:q.map(x => Math.round(x*10)/10), name:'where you last ran'} : null;
}
function startOf(r) {                                    // '18:00', or '': the usual start time of that training day. A moved run keeps the time of its new day, or else of its own
  const c = cfg(me), t = Array.isArray(c.times) ? c.times : [], at = d => t[c.days.indexOf(dow(d))]; if (!r || r.s?.[0] === 'R') return '';
  const x = at(r.date) || (r.plan ? at(r.plan) : ''); return /^\d\d:\d\d$/.test(x || '') ? x : '';
}
function airFor(r) {                                      // {parts, name}, or null while there is nothing to show
  if (!r || r.log?.status || r.date < today() || r.date > today() + 7) return null;
  const race = r.s?.[0] === 'R' && Race.info(cfg(me)), p = race ? {at:[race.lat, race.lon], name:'at the race'} : spotOf(); if (!p) return {none:true};
  const key = p.at.join(), old = () => air?.key === key ? air : null; if (!old()) try { const o = JSON.parse(store.get('tc-air')); if (o?.key === key) air = o; } catch {}
  const ask = key + '|' + Math.floor(Date.now()/36e5);
  if (ready() && airAsked !== ask && !(old() && Math.abs(Date.now() - air.t) < 36e5)) { airAsked = ask; airAt(p.at).then(j => { air = {key, t:Date.now(), j}; store.set('tc-air', JSON.stringify(air)); drawNext(); drawAir(); }).catch(() => {}); }
  const t = startOf(r); if (t && old()) {                  // the hours of the run itself, unless they have passed
    const a = +t.slice(0, 2)*60 + +t.slice(3), b = Math.min(1439, a + (r.secs || 3600)/60), now = new Date(), q = r.date === today() && now.getHours()*60 + now.getMinutes() > b ? null : Race.hours(air.j, P.iso(r.date), Math.floor(a/60), Math.floor(b/60)); if (q) return {parts:[q], name:p.name, time:t};
  }
  const Q = old() ? Race.parts(air.j, P.iso(r.date), r.date === today() ? new Date().getHours() : 0) : []; return Q.length ? {parts:Q, name:p.name} : null;
}
const blow = d => d === null ? '' : `<i class="blow" style="transform:rotate(${(d + 180) % 360}deg)" aria-hidden="true">↑</i>`;   // points the way the wind blows
const three = q => `<span class="wx1"><span><strong>${q.temp}</strong>temperature</span><span><strong>${q.mm} mm</strong>${q.when}</span><span><strong>${q.wind} km/h</strong>wind ${Race.compass(q.dir)} ${blow(q.dir)}</span></span>`;
function drawAir() {
  const b = $('air'); if (!b) return; const w = airFor(find(sel));
  b.innerHTML = !w ? '' : w.none ? can() ? '<p class="note"><button class="link" type="button" data-town="1">Add your town to see the weather</button></p>' : ''
    : `${w.time ? `<div class="air one">${three(Race.brief(w.parts))}</div>` : `<div class="air">${w.parts.map(x => `<div><span>${x.name}</span><b class="n">${Race.span(x.lo, x.hi)}</b><span>${x.mm} mm${x.snow ? ' snow' : ''}</span><span>${x.wind} km/h</span><span>${Race.compass(x.dir)} ${blow(x.dir)}</span></div>`).join('')}</div>`}<p class="osm">Forecast for ${w.time ? w.time + ', ' : ''}${esc(w.name)}, <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></p>`;
}
document.addEventListener('click', e => { if (e.target.closest('[data-town]')) guard(() => { sheet(false); go('set'); const t = $('s-town'); t.closest('details').open = true; t.focus(); }); });
function raceDay(r) {
  const c = cfg(me), k = Race.info(c), T = Math.round(r.p.rp*c.dist), B = Race.build(T, c.dist);
  return {c, k, B, T, start:k ? k.start : null};
}
function drawRace(r) {
  const {c, k, B, T, start} = raceDay(r), left = r.date - today(), done = packed(), cl = (t, s = start) => Race.clock(s + t/60), lists = Race.pack(c, r, B.gels.length), all = lists.flatMap(x => x[1].map(i => x[0] + i));
  let wx = '';
  if (k) {
    if (left <= 15 && left >= 0) askSky(k, c);
    const w = left <= 15 && sky?.date === c.date && Race.weather(sky.j, start, start + T/60);
    wx = `<section><h2>Weather</h2>${w ? `<div class="stats wx"><div><b class="n">${w.lo === w.hi ? w.lo : w.lo + '–' + w.hi}°</b><span>during the race</span></div><div><b class="n">${w.wind} km/h</b><span>wind, gusts ${w.gust}</span></div><div><b class="n">${w.rain} mm</b><span>rain</span></div></div><p class="note">${w.wear}${w.note ? ' ' + w.note : ''}</p><p class="note small">${left > 5 ? 'An early forecast, it can still change. ' : ''}<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, ${dm(Math.floor(sky.at/864e5))}</p>` : `<p class="note" id="sky">${left > 15 ? `The forecast appears on ${dm(r.date - 15)}.` : 'Loading the forecast…'}</p>`}</section>`;
  }
  const X = km => km/c.dist*100, half = B.rows.find(x => x.name === 'Half');
  $('rday').innerHTML = `<div class="in"><div class="rh"><p class="when">${long(r.date)}${k ? `, start ${cl(0)}` : ''}</p><b class="n huge">${P.hms(T)}</b><p class="sub">${P.mmss(B.rest)}/km, after 5 km at ${P.mmss(B.first)}/km</p>${Math.abs(T - c.target) > 60 ? `<p class="note">Based on your current fitness. Your target is ${P.hms(c.target)}.</p>` : ''}</div>
${k ? routeBox(k, B, cl) : `<section><h2>Splits and gels</h2><div class="way" role="img" aria-label="Gels at ${B.gels.map(g => 'km ' + Math.round(g.km)).join(', ')}"><div class="ln">${B.rows.slice(0, -1).filter(x => x !== half).map(x => `<i style="left:${X(x.km)}%"></i>`).join('')}</div>${B.gels.map(g => `<b style="left:${X(g.km)}%"><span>${Math.round(g.km)}</span></b>`).join('')}</div>
`}${k ? '<details class="fs"><summary>Splits per 5 km</summary>' : ''}<table><thead><tr><th scope="col">Distance</th><th scope="col">Time</th>${k ? '<th scope="col">Clock</th>' : ''}<th scope="col">Gel at</th></tr></thead><tbody>${B.rows.map((x, i) => { const g = B.gels.filter(g => g.km <= x.km && g.km > (i ? B.rows[i - 1].km : 0)); return `<tr${x.name === 'Finish' || x === half ? ' class="hl"' : ''}><th scope="row">${x.name}</th><td>${P.hms(x.t)}</td>${k ? `<td>${cl(x.t)}</td>` : ''}<td>${g.map(g => P.hms(g.t).slice(0, -3)).join(', ')}</td></tr>`; }).join('')}</tbody></table>${k ? '</details>' : ''}
<p class="note">A gel with water every ${B.each} minutes${B.each === 25 ? ', about 60 g of carbohydrate an hour if a gel has 25 g' : ''}. Only use what worked in your long runs.${k ? ` Aid stations: ${k.aid}` : ''}</p><button class="b" type="button" data-pic="1">Picture for your lock screen</button></section>
${wx}
<section><h2>Race morning</h2><dl class="tl">${(k ? [[start - 180, 'Breakfast, as before your long runs'], [k.bags, 'Bag storage opens'], [start - 30, 'Short walk or jog, then to the start'], [start, 'Start. The first 5 km should feel too easy'], [start + T/60, 'Finish'], [k.closes, 'Timing stops']] : [['3 h before', 'Breakfast, as before your long runs'], ['30 min before', 'Short walk or jog, then to the start'], ['Start', 'The first 5 km should feel too easy']]).map(([t, x]) => `<dt>${typeof t === 'number' ? Race.clock(t) : t}</dt><dd>${x}</dd>`).join('')}</dl>${k ? `<p class="note lk">Race number: ${k.pickup} ${k.links.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join(' ')}</p>` : ''}</section>
<section><div class="chead"><h2>Packing</h2><span id="pkn">${all.filter(x => done.includes(x)).length} / ${all.length}</span></div>${lists.map(([n, l]) => `<h3>${n}</h3>${l.map(i => `<label class="ck"><input type="checkbox" data-pack="${esc(n + i)}"${done.includes(n + i) ? ' checked' : ''}>${esc(i)}</label>`).join('')}`).join('')}</section></div>`;
  here();
}
$('rday').addEventListener('change', e => { const k = e.target.dataset.pack; if (!k) return; const x = new Set(packed()); e.target.checked ? x.add(k) : x.delete(k); store.set('tc-pack-' + me, JSON.stringify([...x])); $('pkn').textContent = `${$('rday').querySelectorAll('[data-pack]:checked').length} / ${$('rday').querySelectorAll('[data-pack]').length}`; });
$('rday').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.pic) picture(); });
$('panel').addEventListener('click', e => { if (e.target.dataset.race) guard(() => { sheet(false); go('race'); }); });
// The route: drag along the height profile, or tap a key point, to see where you are, what to do and how much is left
let spotKm = 0;
function routeBox(k, B, cl) {
  const C = Race.course(), A = Race.along(k, B), W = 1000, H = 100, top = Math.max(...C.high) + 4, hx = km => km/B.dist*W, hy = m => H - m/top*H, prof = (a, b) => { const o = []; for (let x = a; x < b; x += .2) o.push(x); o.push(b); return o.map(x => `${hx(x).toFixed(1)},${hy(Race.height(x)).toFixed(1)}`).join('L'); };
  const pin = (x, y, t, c = '') => `<g class="pin${c}" data-at="${Math.round(x)} ${Math.round(y)}">${t}</g>`;
  const dot = a => { const [x, y] = Race.spot(a.km); return pin(x, y, `<circle class="${a.k}" cx="${Math.round(x)}" cy="${Math.round(y)}" r="${a.k === 'gel' ? 12 : 9}"/>`); };
  const num = [5, 10, 15, 20, 25, 30, 35, 40].map(n => { const [x, y] = Race.spot(n), [u, v] = Race.spot(n - .3), [p, q] = Race.spot(n + .3), l = Math.hypot(p - u, q - v) || 1, s = [5, 20, 35].includes(n) ? -1 : 1; return pin(x, y, `<text x="${Math.round(x + (v - q)/l*34*s)}" y="${Math.round(y + (p - u)/l*34*s + 10)}">${n}</text>`); }).join('');
  return `<section id="way2"><h2>The route</h2><p class="old">${k.note}</p><div class="mapbox"><svg class="map" viewBox="0 0 ${C.w} ${C.h}" role="img" aria-label="Map of the course"><path class="land" d="${C.land}"/><path class="street" d="${C.roads}"/><path class="strip" d="${C.runways}"/><path class="road" d="${Race.line(0, B.dist)}"/><path class="run" id="ahead" d=""/>${k.climbs.map(([a, b]) => `<path class="up" d="${Race.line(a, b)}"/>`).join('')}<path class="was" id="behind" d=""/>${A.filter(a => a.k === 'gel' || a.k === 'aid').map(dot).join('')}${num}${[[0, 'Start', 40, 58], [B.dist, 'Finish', -70, -6]].map(([n, t, dx, dy]) => { const [x, y] = Race.spot(n); return pin(x, y, `<text x="${Math.round(x + dx)}" y="${Math.round(y + dy)}">${t}</text>`); }).join('')}${k.marks.map(([n, x, y, u, v, w, on]) => `<g class="pin mk${on ? ' on' : ''}" data-at="${x} ${y}" data-mk="${n}">${n === 'Hallgrímskirkja' ? `<path d="M${x - 15},${y + 16}C${x - 6},${y + 10} ${x - 4},${y - 4} ${x},${y - 22}C${x + 4},${y - 4} ${x + 6},${y + 10} ${x + 15},${y + 16}Z"/>` : `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="3" transform="rotate(45 ${x} ${y})"/>`}<text x="${u}" y="${v}" style="text-anchor:${w}">${n}</text></g>`).join('')}<g class="pin" id="me2"><circle class="me" r="17"/></g></svg><button type="button" class="b grow" id="grow" aria-label="Enlarge the map"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg></button></div>
<div class="prof"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="hill" d="M0,${H}L${prof(0, B.dist)}L${W},${H}Z"/>${k.climbs.map(([a, b]) => `<path class="up" d="M${hx(a)},${H}L${prof(a, b)}L${hx(b)},${H}Z"/>`).join('')}</svg>${A.filter(a => a.k === 'gel' || a.k === 'aid').map(a => `<i class="${a.k}" style="left:${a.km/B.dist*100}%"></i>`).join('')}<em id="here"></em><b class="grip" id="grip"></b><input type="range" id="along" min="0" max="${B.dist}" step="0.1" value="${spotKm}" aria-label="Position on the course"></div>
<div class="leg2"><span class="gel">Gel</span><span class="aid">Water, about</span><span class="up">Climb</span><span class="see">Landmark</span></div><p class="osm">Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></p>
<div class="now2" aria-live="off"><div class="fig"><b class="n" id="n-km"></b><b class="n t" id="n-left"></b></div><p class="pace" id="n-time"></p><p id="n-do"></p></div></section>
<section><details class="fs"><summary>Point by point</summary><ol class="pts">${A.map(a => `<li><button type="button" class="${a.k}" data-km="${a.km}"><span class="n">${a.km > 42 ? '42.2' : a.km === 21.0975 ? '21.1' : kmf(a.km)}</span><span><b>${a.t}</b>${a.x ? `<small>${a.x}</small>` : ''}</span><span class="tm">${P.hms(B.at(a.km))}<small>${kmf(Math.max(0, B.dist - a.km))} km left</small></span></button></li>`).join('')}</ol></details>`;
}
function here() {
  const r = plan.runs.find(r => r.s[0] === 'R'), {k, B, start} = raceDay(r); if (!k || !$('along')) return;
  const km = spotKm, [x, y] = Race.spot(km), A = Race.along(k, B), last = A.filter(a => a.k === 'pt' && a.km <= km + .05).at(-1), next = A.find(a => a.km > km + .05 && a.k !== 'see'), see = A.find(a => a.k === 'see' && a.km > km - .15 && a.km < km + 1.5), t = B.at(km);
  $('me2').dataset.at = `${x} ${y}`; $('me2').firstChild.setAttribute('cx', x); $('me2').firstChild.setAttribute('cy', y); $('behind').setAttribute('d', km > .05 ? Race.line(0, km) : ''); $('ahead').setAttribute('d', km < B.dist - .05 ? Race.line(km, B.dist) : '');
  $('here').style.left = km/B.dist*100 + '%'; $('along').value = km; $('n-km').textContent = `Km ${km.toFixed(1)}`; $('n-left').textContent = `${Math.max(0, B.dist - km).toFixed(1)} km left`;
  $('n-time').textContent = `${P.hms(t)}, at ${Race.clock(start + t/60)}. ${Math.round(Race.height(km))} m high`; $('along').setAttribute('aria-valuetext', `Km ${km.toFixed(1)}, ${last.t}`);
  $('n-do').innerHTML = `<strong>${last.t}.</strong> ${last.x || ''}${next ? `<br>Next: ${next.t[0].toLowerCase() + next.t.slice(1)} in ${Math.max(.1, next.km - km).toFixed(1)} km` : ''}${see ? `<br>Look for ${see.t}: ${see.x[0].toLowerCase() + see.x.slice(1)}` : ''}`;
  document.querySelectorAll('.mk').forEach(g => { const on = see?.t === g.dataset.mk; g.classList.toggle('now', on); });
  if ($('big').open) { eye.x = x; eye.y = y; frame(); }
}
document.addEventListener('input', e => { if (e.target.id === 'along') { spotKm = +e.target.value; here(); } });
// The profile answers anywhere, not only on its handle. A vertical swipe still scrolls the page: the browser then cancels the touch and the old place comes back.
let held = null;
const slide = e => { const q = $('along').parentNode.getBoundingClientRect(), a = $('along'); spotKm = Math.round(Math.max(0, Math.min(1, (e.clientX - q.left)/q.width))*a.max*10)/10; if (spotKm > a.max - .15) spotKm = +a.max; here(); };
document.addEventListener('pointerdown', e => { if (e.target.id !== 'grip' || !e.isPrimary || e.button) return; held = {id:e.pointerId, km:spotKm}; e.target.setPointerCapture(e.pointerId); slide(e); });
document.addEventListener('pointermove', e => { if (held?.id === e.pointerId) slide(e); });
document.addEventListener('pointerup', e => { if (held?.id === e.pointerId) held = null; });
document.addEventListener('pointercancel', e => { if (held?.id === e.pointerId) { spotKm = held.km; held = null; if ($('along')) here(); } });
// Large map: the same map, profile and text move into a full-screen dialog and back. eye = middle of the view and its width, in map units.
let stale = false, home2 = []; const eye = {x:500, y:286, w:430}, fingers = new Map();
function frame() {
  const m = $('big').querySelector('.map'), C = Race.course(); if (!m) return; const q = m.getBoundingClientRect(); if (!q.width || !q.height) return;
  eye.w = Math.max(130, Math.min(eye.w, C.w, C.h*q.width/q.height)); const h = eye.w*q.height/q.width, u = eye.w/q.width, f = Math.min(1, u*.54);
  eye.x = Math.max(eye.w/2, Math.min(C.w - eye.w/2, eye.x)); eye.y = Math.max(h/2, Math.min(C.h - h/2, eye.y));
  m.setAttribute('viewBox', `${eye.x - eye.w/2} ${eye.y - h/2} ${eye.w} ${h}`); m.style.setProperty('--f', f);
  m.querySelectorAll('.pin').forEach(g => { const [x, y] = g.dataset.at.split(' '); g.setAttribute('transform', `translate(${x} ${y}) scale(${f}) translate(${-x} ${-y})`); });
}
function zoomIn() {
  if ($('big').open) return; home2 = ['.mapbox', '.prof', '.now2'].map(c => { const n = $('way2').querySelector(c), mark = document.createComment(''); n.replaceWith(mark); $('big').append(n); return [n, mark]; });
  eye.w = 1e4; $('big').showModal(); here(); try { history.pushState({map:1}, ''); } catch {}
}
function zoomOut() { if ($('big').open) $('big').close(); }
$('big').addEventListener('close', () => {
  fingers.clear(); held = null; const m = $('big').querySelector('.map'), C = Race.course(); m.setAttribute('viewBox', `0 0 ${C.w} ${C.h}`); m.style.removeProperty('--f'); m.querySelectorAll('.pin').forEach(g => g.removeAttribute('transform'));
  home2.forEach(([n, mark]) => mark.replaceWith(n)); home2 = []; try { if (history.state?.map) history.back(); } catch {}
  if (stale) { stale = false; draw(); }
});
addEventListener('popstate', zoomOut); addEventListener('resize', () => { if ($('big').open) frame(); });
const zoom = (k, px, py) => { const q = $('big').querySelector('.map').getBoundingClientRect(), dx = px === undefined ? 0 : px - q.left - q.width/2, dy = py === undefined ? 0 : py - q.top - q.height/2, u = eye.w/q.width, x = eye.x + dx*u, y = eye.y + dy*u; eye.w *= k; frame(); const v = eye.w/q.width; eye.x = x - dx*v; eye.y = y - dy*v; frame(); };
$('big').addEventListener('click', e => { const b = e.target.closest('[data-zoom]'); if (b) zoom(+b.dataset.zoom); });
$('big').addEventListener('pointerdown', e => { if (e.target.closest('.map')) { fingers.set(e.pointerId, [e.clientX, e.clientY]); e.target.closest('.map').setPointerCapture(e.pointerId); } });
$('big').addEventListener('pointermove', e => {
  const a = fingers.get(e.pointerId); if (!a) return; const b = [e.clientX, e.clientY], o = [...fingers].find(([id]) => id !== e.pointerId)?.[1], u = eye.w/$('big').querySelector('.map').getBoundingClientRect().width; fingers.set(e.pointerId, b);
  if (o) { const was = Math.hypot(a[0] - o[0], a[1] - o[1]), now = Math.hypot(b[0] - o[0], b[1] - o[1]); eye.x -= (b[0] - a[0])/2*u; eye.y -= (b[1] - a[1])/2*u; if (was > 10 && now > 10) return zoom(was/now, (b[0] + o[0])/2, (b[1] + o[1])/2); }
  else { eye.x -= (b[0] - a[0])*u; eye.y -= (b[1] - a[1])*u; }
  frame();
});
['pointerup', 'pointercancel'].forEach(t => $('big').addEventListener(t, e => fingers.delete(e.pointerId)));
$('big').addEventListener('dblclick', e => { if (e.target.closest('.map')) zoom(.5, e.clientX, e.clientY); });
$('big').addEventListener('wheel', e => { if (e.target.closest('.map')) { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY))*.005), e.clientX, e.clientY); } }, {passive:false});
$('rday').addEventListener('click', e => { if (e.target.closest('.mapbox')) zoomIn(); });
$('rday').addEventListener('click', e => { const b = e.target.closest('[data-km]'); if (b) { spotKm = +b.dataset.km; here(); $('way2').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'}); } });
function picture() {                                      // splits and gels as a phone wallpaper; the top third stays free for the clock
  const {c, k, B, T, start} = raceDay(plan.runs.find(r => r.s[0] === 'R')), v = document.createElement('canvas'), x = v.getContext('2d'); v.width = 1170; v.height = 2532;
  const F = (w, s, col) => { x.font = `${w} ${s}px "Hanken Grotesk",sans-serif`; x.fillStyle = col; }, acc = colorOf(me), ink = '#f8f2eb', soft = '#d6cdc3';
  x.fillStyle = '#34312f'; x.fillRect(0, 0, 1170, 2532); x.textBaseline = 'alphabetic';
  F(600, 92, ink); x.fillText(P.hms(T), 110, 900); F(500, 46, soft); x.textAlign = 'right'; x.fillText(`${P.mmss(B.first)}, then ${P.mmss(B.rest)}/km`, 1060, 896); x.textAlign = 'left';
  const top = 1000, h = Math.min(118, 1180/B.rows.length);
  B.rows.forEach((r, i) => { const y = top + i*h + h*.5, hl = r.name === 'Half' || r.name === 'Finish', g = B.gels.filter(g => g.km <= r.km && g.km > (i ? B.rows[i - 1].km : 0));
    F(hl ? 700 : 500, 54, hl ? ink : soft); x.fillText(r.name, 110, y); F(hl ? 700 : 600, 62, ink); x.fillText(P.hms(r.t), 400, y);
    if (g.length) { F(600, 46, acc); x.textAlign = 'right'; x.fillText('Gel at ' + g.map(q => P.hms(q.t).slice(0, -3)).join(', '), 1060, y); x.textAlign = 'left'; } });
  $('pic').querySelector('img').src = v.toDataURL('image/png'); $('pic').showModal();
}
function drawEasy() {                                     // the last easy and long runs next to each other: how much of each was above the easy limit
  const max = cfg(me).hrMax, R = max ? [...plan.runs, ...plan.extras].filter(r => calm(r) && r.log?.status === 'done' && Pulse.over(r.log.hb, max) !== null).sort((x, y) => x.date - y.date).slice(-8) : [];
  $('easy').hidden = !R.length; $('easyn').textContent = ''; if (!R.length) return;
  const n = R.slice(-3).filter(r => Pulse.high(r.log, max)).length;
  $('easyh').textContent = 'Share of each easy run that was too high'; $('easyn').classList.toggle('up', plan.now.slow || n > 0); $('easyn').textContent = plan.now.slow ? 'Easy pace 15 s/km slower' : n ? `${n} of the last ${Math.min(3, R.length)} too high` : 'On track';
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
  let h = `<div class="sh"><i class="grab"></i><button class="b" id="close" type="button" data-close="1">Close</button><p class="when">${long(r.date)}${!l.status && !isNew && startOf(r) ? ', ' + startOf(r) : ''}${r.w > 0 && !r.extra ? ' · week ' + r.w : ''}</p></div><h2>${esc(r.title)}</h2>`;
  if (r.eased && !r.notes.includes(r.eased)) r.notes.push(r.eased);
  const loud = r.notes.filter(n => /pain/.test(n)), quiet = r.notes.filter(n => !/pain/.test(n));   // pain advice is never folded away
  if (r.plan && r.plan !== r.date) quiet.unshift(`${l.status === 'done' ? 'Planned for' : 'Moved from'} ${long(r.plan)}.`);
  if (!r.extra) h += `<div class="fig"><b class="n">${kmf(r.km)} km</b><b class="n t">about ${dur(r.secs)}</b></div><p class="pace">${esc(r.pace)}</p>${r.fuel && !l.status ? `<p class="note">${esc(r.fuel)}</p>` : ''}<div id="air"></div>`;
  h += loud.map(n => `<p class="note"><strong>${esc(n)}</strong></p>`).join('');
  const info = r.extra ? '' : `<details id="about"><summary>Goal and gear</summary><dl><dt>Goal</dt><dd>${esc(r.aim)}</dd><dt>Gear</dt><dd>${esc(r.gear.join(', '))}</dd></dl>${quiet.map(n => `<p class="note">${esc(n)}</p>`).join('')}</details>`;
  if (l.status) h += `<div class="res"><p class="note"><strong>${l.status === 'skipped' ? 'Skipped' : 'Done'}</strong>${l.status === 'done' ? ': ' + kmf(l.km) + ' km' + (l.sec ? ` in ${P.hms(l.sec)}, ${P.mmss(l.sec/l.km)}/km` : '') + (l.hr ? `, ${+l.hr} bpm` : '') + (l.check ? `. ${L === 'K' ? 10 : 5} km in ${P.mmss(l.check)}` : '') : ''}${l.effort ? '. Felt ' + ({easy:'easy', right:'right', hard:'too hard'}[l.effort] || '') : ''}${l.pain ? '. Pain' : ''}${l.src ? '. From Garmin' : ''}${l.note ? '<br>' + esc(l.note) : ''}</p>` + compare(r) + heart(r) + laps(r) + '</div>';
  if (l.status === 'done') h += '<div id="cheer"></div>';
  if ('CK'.includes(L || '-') && l.status === 'done' && !l.check) h += `<p class="note"><strong>Add your ${L === 'K' ? 10 : 5} km time below.</strong> The plan needs it.</p>`;
  if (L === 'R' && !l.status) h += '<button class="b p" type="button" data-race="1" style="margin-bottom:16px">Race day plan</button>';
  if (!isNew) h += togetherBox(r);
  h += info;
  if (can()) {
    const shoe = l.shoe || r.shoe || 1, ahead = r.date >= today() && !l.status && !isNew, saved = l.status === 'skipped' || l.effort && !('CK'.includes(L || '-') && !l.check), ex = t => phone.matches ? t.replace(/:/g, '.') : t;
    h += `<details id="log" ${ahead || saved ? '' : 'open'}><summary>${saved ? 'Edit result' : 'Log run'}</summary><form id="form" novalidate><div class="act" style="margin:0 0 6px"><label class="b up">${l.src ? 'Replace Garmin file' : 'Upload Garmin file'}<input type="file" id="g-one" accept=".tcx,.csv,.zip"></label></div><p class="err" id="upmsg" role="alert"></p><p class="hint">TCX or CSV from Garmin Connect. <button class="link" type="button" data-garmin="1">How to</button></p><div class="two"><label>Date<input type="date" id="f-date" max="${P.iso(today())}" value="${P.iso(Math.min(r.date, today()))}"></label><label>Distance, km<input id="f-km" inputmode="decimal" value="${esc(l.km ?? (r.km ? kmf(r.km) : ''))}"></label><label>Time (${ex('1:11:04')})<input id="f-time" inputmode="decimal" value="${l.sec ? P.hms(l.sec).replace(/^0:/, '') : ''}"></label>${'CK'.includes(L || '-') ? `<label>${L === 'K' ? 10 : 5} km time (${ex(L === 'K' ? '50:00' : '24:00')})<input id="f-check" inputmode="decimal" value="${l.check ? P.mmss(l.check) : ''}"></label>` : ''}<label>Felt<select id="f-effort">${[['','Choose'],['easy','Easy'],['right','About right'],['hard','Too hard']].map(([v, t]) => `<option value="${v}" ${v === (l.effort || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
<label class="ck"><input type="checkbox" id="f-pain" ${l.pain ? 'checked' : ''}>Pain changed how I ran</label>${r.extra ? `<label class="ck"><input type="checkbox" id="f-test" ${l.test ? 'checked' : ''}>Race or all-out test</label>` : ''}
<details ${l.note ? 'open' : ''}><summary>${g.fast ? 'Shoes and note' : 'Note'}</summary>${g.fast ? `<label>Shoes<select id="f-shoe"><option value="1" ${shoe === 1 ? 'selected' : ''}>${esc(g.shoe)}</option><option value="2" ${shoe === 2 ? 'selected' : ''}>${esc(g.fast)}</option></select></label>` : ''}<label>Note, visible to both<textarea id="f-note" rows="2" maxlength="500">${esc(l.note)}</textarea></label></details>
<div class="act"><button class="b p" type="submit">Save</button>${r.extra ? '' : '<button class="b" type="button" data-do="skip">Skipped</button>'}${l.status ? `<button class="b" type="button" data-do="clear">${r.extra ? 'Delete' : 'Clear'}</button>` : ''}</div></form></details>`;
    if (!r.extra && !l.status && L !== 'R') h += `<details id="mv"><summary>Move</summary><label>New date, up to 6 days away<input type="date" id="f-move" min="${P.iso(r.plan - 6)}" max="${P.iso(r.plan + 6)}" value="${P.iso(r.date)}"></label><button class="b" type="button" data-do="move" style="margin-bottom:20px">Move run</button></details>`;
  }
  if (!(soft && h === shown && $('panel').firstChild)) { shown = h; $('panel').innerHTML = h; }
  drawAir(); drawCheer();
}
const RADIO = [['faster','Faster target','You confirm each new target.'],['relax','Easier training','Fewer fast sessions, same target.'],['mix','Mix','Half and half.']];
function drawSettings(c) {
  const f = (id, l, v, a = '') => `<label>${l}<input id="s-${id}" value="${esc(v)}" ${a}></label>`, dec = 'inputmode="decimal"', g = c.gear;
  const opt = (id, l, o, v) => `<label>${l}<select id="s-${id}">${o.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const days = DOW.map((d, i) => [i, d]), top = Math.max(0, ...Object.values(S[me]).map(l => l.hx || 0));
  $('settings').innerHTML = `<form id="sform" novalidate>
<details class="fs" open><summary>Race and target</summary><fieldset aria-label="Race and target">${f('name', 'Name', c.name, 'maxlength="30"')}${f('town', 'Town, for the weather', c.town || '', 'maxlength="60"')}${f('race', 'Race', c.race, 'maxlength="60"')}${f('date', 'Race date', c.date, 'type="date"')}${opt('dist', 'Distance', [[42.195,'Marathon'],[21.0975,'Half marathon']], c.dist)}${f('target', 'Target time (3:50:00)', P.hms(c.target))}</fieldset></details>
<details class="fs" open><summary>Your colour</summary><fieldset aria-label="Your colour"><div class="sw">${COLORS.map(([n, x]) => `<label><input type="radio" name="accent" value="${x}" aria-label="${n}" title="${n}${x === colorOf(other()) ? ', taken' : ''}" ${x === colorOf(me) ? 'checked' : ''} ${x === colorOf(other()) ? 'disabled' : ''}><span style="--c:${x}"></span></label>`).join('')}</div><p class="hint w" style="margin:10px 0 0">Dimmed: taken by ${esc(nameOf(other()))}</p></fieldset></details>
<details class="fs"><summary>When ahead of target</summary><fieldset aria-label="When you’re ahead of your target"><div class="w">${RADIO.map(([k, t, d]) => `<label class="rad"><input type="radio" name="mode" id="s-mode-${k}" value="${k}" ${c.mode === k ? 'checked' : ''}><span><b>${t}</b>${d}</span></label>`).join('')}</div></fieldset></details>
<details class="fs"><summary>Training weeks</summary><fieldset aria-label="Starting level and weeks">${f('start', 'Training starts', c.start, 'type="date"')}${f('startKm', 'Current km per week', c.startKm, dec)}${f('longest', 'Longest recent run, km', c.longest, dec)}${f('peak', 'Km in the biggest week, without the fourth run', c.peak, dec)}<div class="when2">${opt('d0', 'Faster session on', days, c.days[0])}${f('t0', 'Start time', c.times?.[0] || '', 'type="time" aria-label="Start time, faster session"')}</div><div class="when2">${opt('d1', 'Medium run on', days, c.days[1])}${f('t1', 'Start time', c.times?.[1] || '', 'type="time" aria-label="Start time, medium run"')}</div><div class="when2">${opt('d2', 'Long run on', days, c.days[2])}${f('t2', 'Start time', c.times?.[2] || '', 'type="time" aria-label="Start time, long run"')}</div>${opt('fourth', 'Easy fourth run', [[0,'No'],[20,'In the last 14 weeks'],[1,'Every week']], c.fourth)}${f('commute', 'Commute run, km (0 for none)', c.commute, dec)}</fieldset></details>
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
function pick(id) { guard(() => { sel = id; picked = me + id; msg(''); const isNew = noted(); draw(); sheet(true); if (phone.matches) $('panel').focus({preventScroll:true}); if (isNew) $('cheer')?.scrollIntoView({block:'center'}); }); }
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
$('tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; guard(() => { msg(''); if (b.dataset.v) return go('home'); const p = b.dataset.p, again = view !== 'home' && p === me; if (p !== me) sel = null; me = p; store.set('tc-me', me); const n = unseen().find(h => h.who === p); if (!n) return go(again ? 'cal' : kept[p]); ym = clampYm(ymOf(doneRun(p, n.id).date)); go('cal'); document.querySelector('#grid .fresh')?.scrollIntoView({block:'center'}); }); };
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
$('panel').addEventListener('input', e => { if (e.target.id === 'say') { drafts[me + sel] = e.target.value; return; } if (e.target.id !== 'f-join' && e.target.type !== 'file') dirty = true; });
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
$('panel').addEventListener('click', e => { const hx = +e.target.dataset.hx; if (hx) guard(() => write([personJob(me, {...cfg(me), setup:2, accent:colorOf(me), hrMax:hx})], `Maximum heart rate is now ${hx} bpm.`, true)); });
$('panel').addEventListener('click', e => { if (e.target.dataset.hr) guard(() => { sheet(false); go('set'); $('hrset').open = true; $('hrset').scrollIntoView(); $('s-hrMax').focus({preventScroll:true}); }); });
$('panel').addEventListener('click', e => {
  if (e.target.dataset.close) return shut();
  const a = e.target.dataset.do, run = a && find(sel); if (!run) return;
  const none = {status:null, km:null, sec:null, check:null, effort:null, pain:null, note:null, test:null, shoe:null, hr:null, src:null, imp:null, route:null, hb:null, dr:null, hx:null, hc:null, ks:null};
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
  const c = {setup:2, accent:document.querySelector('[name=accent]:checked')?.value || colorOf(me), name:v('name'), race:v('race'), date:v('date'), dist, target, mode:document.querySelector('[name=mode]:checked').value, start:v('start'), startKm:n('startKm'), longest:n('longest'), peak:n('peak'), days, times:['t0', 't1', 't2'].map(v), fourth:+v('fourth'), commute:num0('commute'), hrMax:Math.round(num0('hrMax')),
    gear:{shoe:v('shoe'), shoeKm:num0('shoeKm'), fast:v('fast'), fastKm:num0('fastKm'), fastFrom:v('fastFrom'), watch:v('watch'), vest:$('s-vest').checked}};
  if (old.seen && old.target === target) c.seen = old.seen;
  const t = v('town'); if (t && t === old.town && old.at) Object.assign(c, {town:t, at:old.at});
  else if (t) { msg('Looking up the town…'); let x; try { x = await findTown(t); } catch { return msg('The town couldn’t be looked up. Check your connection, or leave it empty.'); } if (!x) { mark('s-town', 'No such place found. Try the nearest larger town.'); $('s-town').focus(); return msg(''); } Object.assign(c, x); }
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
  if (await write([runJob(who, to, {status:'done', km, sec, hr:x.hr > 0 ? Math.round(x.hr) : null, src:'garmin', imp, date:iso, route:x.route || null, hb:x.hb || null, dr:x.dr ?? null, hx:x.hx || null, hc:x.hc || null, ks:x.ks || null, shoe:S[who][to]?.shoe || r.shoe || 1})], '')) {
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
async function hub(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/garmin.yml/${path}`, {method, cache:'no-store', headers:{Accept:'application/vnd.github+json', Authorization:'Bearer ' + S.together.github.key}, ...(body && {body:JSON.stringify(body)})});
  if (!r.ok) throw Object.assign(Error('github'), {status:r.status});
  return method !== 'GET' ? null : (await r.json()).workflow_runs?.[0];
}
function askKey(t) { $('gkm').textContent = t; $('gkm').hidden = !t; if (!$('gar').open) $('gar').showModal(); $('gkh').scrollIntoView(); $('gk').focus({preventScroll:true}); }
async function refresh() {
  if ($('sync').getAttribute('aria-busy') === 'true') return;
  if (!ready()) return msg('Saved data is still loading. Try again in a moment.');
  if (!S.together.github?.key) return askKey('');
  const had = new Set(uploads()); spin(true); msg('Checking Garmin…');
  try {
    const last = (await hub('runs?per_page=1'))?.id || 0, end = Date.now() + 240000; let run;
    try { await hub('dispatches', {ref:'main'}); } catch (e) { if (e.status !== 422) throw e; await hub('enable', null, 'PUT'); await hub('dispatches', {ref:'main'}); }   // GitHub pauses the job after 60 days without a change to the repository: wake it up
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
