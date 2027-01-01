// Milestones, worked out only from saved runs. None asks for more than the plan, so they reward consistency and not extra kilometres.
const Rewards = (() => {
  const done = p => [...p.runs, ...p.extras].filter(r => r.log?.status === 'done').map(r => ({id:r.id, date:r.date, km:r.log.km ?? r.km, w:r.w, kind:r.kind, title:r.title, log:r.log, L:r.s?.[0]})).sort((x, y) => x.date - y.date);
  const total = l => { let v = 0; return l.map(r => ({date:r.date, v:v += r.km})); };
  const count = l => l.map((r, i) => ({date:r.date ?? r, v:i + 1}));
  const sum = a => a.reduce((x, y) => x + y, 0);
  function fullWeeks(p) {                                   // last day of every week in which each planned run was done
    return p.weeks.filter(w => w.w > 0).map(w => p.runs.filter(r => r.w === w.w)).filter(rs => rs.length && rs.every(r => r.log?.status === 'done')).map(rs => ({w:rs[0].w, date:Math.max(...rs.map(r => r.date))}));
  }
  function build(plans, joint) {                            // joint: days marked as run together
    const got = [], next = [];
    const track = (who, type, steps, ev, cap) => {
      const best = Math.max(0, ...ev.map(e => e.v));
      for (const t of steps.filter(t => t <= cap + .05)) {
        const e = ev.find(e => e.v >= t - .05), m = {id:`${who}-${type}-${t}`, who, type, t};
        if (e) got.push({...m, date:e.date}); else { next.push({...m, v:best, f:best/t}); break; }
      }
    };
    const runs = {}, weeks = {}, plan = {};
    for (const p of ['a', 'b']) {
      const l = runs[p] = done(plans[p]), P = plans[p]; weeks[p] = fullWeeks(P); plan[p] = sum(P.runs.map(r => r.km));
      track(p, 'runs', [1, 10, 25, 50, 75], count(l), P.runs.length);
      track(p, 'km', [50, 100, 250, 500, 750, 1000], total(l), plan[p]);
      track(p, 'long', [10, 15, 20, 25, 30], l.map(r => ({date:r.date, v:r.km})), Math.max(...P.runs.filter(r => r.L !== 'R' && r.s[0] !== 'R').map(r => r.km)));
      track(p, 'weeks', [1, 4, 8, 16, 24, 32], count(weeks[p]), P.weeks.length);
      track(p, 'garmin', [1], count(l.filter(r => r.log.src === 'garmin')), 1);
      for (const r of l) if (r.L === 'R' || 'CKH'.includes(r.L || '-')) got.push({id:`${p}-${r.L === 'R' ? 'race' : 'check'}-${r.id}`, who:p, type:r.L === 'R' ? 'race' : 'check', t:r.L === 'C' ? 5 : r.L === 'K' ? 10 : 21.1, title:r.title, date:r.date});
    }
    const all = [...runs.a, ...runs.b].sort((x, y) => x.date - y.date), days = new Set(runs.b.map(r => r.date));
    track('both', 'km', [100, 250, 500, 1000, 1500], total(all), plan.a + plan.b);
    track('both', 'tog', [1, 5, 10, 20], count([...new Set(runs.a.map(r => r.date))].filter(d => days.has(d) && joint.has(d))), 20);
    track('both', 'weeks', [1, 4, 8, 16, 24], count(weeks.a.filter(x => weeks.b.some(y => y.w === x.w)).map(x => ({date:Math.max(x.date, weeks.b.find(y => y.w === x.w).date)})).sort((x, y) => x.date - y.date)), 24);
    got.sort((x, y) => y.date - x.date || y.t - x.t);
    return {got, next, runs, plan, km:{a:sum(runs.a.map(r => r.km)), b:sum(runs.b.map(r => r.km))}};
  }
  function label(m) {
    const t = m.t, one = t === 1, j = m.who === 'both';
    return m.type === 'runs' ? {big:one ? '1st' : t, unit:one ? 'run' : 'runs', title:one ? 'First run' : `${t} runs`} :
      m.type === 'km' ? {big:t, unit:'km', title:j ? `${t} km together` : `${t} km in total`} :
      m.type === 'long' ? {big:t, unit:'km run', title:`First ${t} km run`} :
      m.type === 'weeks' ? {big:t, unit:one ? 'full week' : 'full weeks', title:(one ? 'First full week' : `${t} full weeks`) + (j ? ', both' : '')} :
      m.type === 'tog' ? {big:one ? '1st' : t, unit:'together', title:one ? 'First run together' : `${t} runs together`} :
      m.type === 'garmin' ? {big:'1st', unit:'upload', title:'First Garmin upload'} :
      m.type === 'check' ? {big:t, unit:'km check', title:m.title} : {big:'✓', unit:'finished', title:`${m.title} finished`};
  }
  return {build, label, done};
})();
if (typeof module !== 'undefined') module.exports = Rewards;

// Routes from Garmin files. The first and last 200 m are dropped before saving, so front doors stay private.
const Route = (() => {
  const R = 6371000, rad = Math.PI/180;
  const dist = (p, q) => { const x = (q[1] - p[1])*rad*Math.cos((p[0] + q[0])/2*rad), y = (q[0] - p[0])*rad; return Math.hypot(x, y)*R; };
  function encode(pts) {
    let o = '', a = 0, b = 0;
    const put = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { o += String.fromCharCode((32 | v & 31) + 63); v >>= 5; } o += String.fromCharCode(v + 63); };
    for (const [x, y] of pts) { const p = Math.round(x*1e5), q = Math.round(y*1e5); put(p - a); put(q - b); a = p; b = q; }
    return o;
  }
  function decode(s) {
    const out = []; let i = 0, a = 0, b = 0;
    const get = () => { let r = 0, h = 0, c; do { c = s.charCodeAt(i++) - 63; r |= (c & 31) << h; h += 5; } while (c >= 32 && i < s.length); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < s.length) { a += get(); b += get(); out.push([a/1e5, b/1e5]); }
    return out;
  }
  function shorten(pts) {
    pts = pts.filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && (p[0] || p[1]));
    const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i-1] + dist(pts[i-1], pts[i]));
    const len = at.at(-1) || 0; if (len < 1000) return null;
    const home = pts[0], end = pts.at(-1), step = Math.max(30, len/350), out = []; let last = -1e9;
    for (let i = 0; i < pts.length; i++) if (at[i] >= 200 && at[i] <= len - 200 && at[i] - last >= step && dist(pts[i], home) >= 200 && dist(pts[i], end) >= 200) { out.push(pts[i]); last = at[i]; }
    return out.length > 5 ? encode(out) : null;
  }
  return {encode, decode, shorten, dist};
})();
if (typeof module !== 'undefined') module.exports.Route = Route;

// Heart rate, summed up per run. plan.js uses it to slow down easy runs. Second-by-second values are never saved.
//   hb  time and distance per 5 bpm, after the first 10 minutes: "135:420:1150,140:…" (bpm:seconds:metres). '-' = the file has no usable heart rate
//   dr  second half against first half: how many % higher the heart rate was for the same pace
//   hx  highest average over 30 seconds
//   hc  the curve: 60 averages over equal parts of the running time
//   ks  seconds per kilometre, without pauses: "371,365,163/420" (the last one is a part: 163 s for 420 m). Needs no heart rate
const Pulse = (() => {
  const WARM = 600, CUT = 60;
  // Zones as shares of the maximum. Easy: up to where breathing first gets harder (Sports 2026, 14(1), 29). Race pace: Daniels. Threshold: Olympiatoppen zone 4.
  // Intervals, checks and races have none: heart rate lags behind there.
  const ZONE = {E:[0, .8], S:[0, .8], M:[.8, .89], T:[.87, .92]}, HIGH = .3;     // an easy run is too high with more than 30% of its time above the limit
  function laps(pts) {
    const P = pts.filter(p => Number.isFinite(p.t) && Number.isFinite(p.d)), out = []; let d = 0, t = 0;
    for (let i = 1; i < P.length; i++) {
      let dt = P[i].t - P[i-1].t, m = P[i].d - P[i-1].d; if (!(dt > 0 && m > 0 && m/dt < 9) || dt > 30 || m/dt < .5) continue;      // standing still doesn't count, walking does
      while (d + m >= 1000) { const k = (1000 - d)/m; out.push(Math.round(t + dt*k)); dt -= dt*k; m -= 1000 - d; d = t = 0; }
      d += m; t += dt;
    }
    if (d >= 200) out.push(`${Math.round(t)}/${Math.round(d)}`);
    return out.length > 1 ? out.join(',') : '-';
  }
  const readLaps = ks => String(ks || '').split(',').map(x => { const [s, m = 1000] = x.split('/').map(Number); return {s, m, v:s/m*1000}; }).filter(q => q.s > 0 && q.m > 0 && q.v > 110 && q.v < 2100);
  // How even a run was: the first or last quarter against all the rest. null = fewer than 5 full kilometres
  function even(ks) {
    const F = readLaps(ks).filter(q => q.m === 1000).map(q => q.v), n = F.length, k = Math.max(1, Math.round(n/4)), avg = a => a.reduce((s, x) => s + x, 0)/a.length; if (n < 5) return null;
    return {k, first:Math.round(avg(F.slice(0, k)) - avg(F.slice(k))), last:Math.round(avg(F.slice(-k)) - avg(F.slice(0, -k)))};
  }
  const sum = pts => ({...beat(pts), ks:laps(pts)});
  function beat(pts) {                                      // pts: [{t seconds, d metres, hr}] in order
    const S = []; let run = 0, seen = 0;
    const P = pts.filter(p => Number.isFinite(p.t) && Number.isFinite(p.d));
    for (let i = 1; i < P.length; i++) {
      const a = P[i-1], b = P[i], dt = b.t - a.t, m = b.d - a.d;
      if (!(dt > 0 && dt <= 30) || !(m/dt >= 1.4 && m/dt < 9)) continue;     // pauses, walking and broken recordings
      run += dt; if (!(a.hr >= 40 && a.hr <= 230 && b.hr >= 40 && b.hr <= 230)) continue;
      seen += dt; S.push({at:run, dt, m, hr:(a.hr + b.hr)/2});
    }
    const use = S.filter(s => s.at > WARM), T = use.reduce((x, s) => x + s.dt, 0);
    if (T < 600 || seen < .8*run) return {hb:'-'};
    const bins = {}; for (const s of use) { const k = Math.floor(s.hr/5)*5, q = bins[k] ||= [0, 0]; q[0] += s.dt; q[1] += s.m; }
    const out = {hb:Object.entries(bins).filter(([, q]) => q[0] >= 5).map(([k, q]) => `${k}:${Math.round(q[0])}:${Math.round(q[1])}`).join(',') || '-'};
    const c = Array.from({length:CUT}, () => [0, 0]); for (const s of S) { const q = c[Math.min(CUT - 1, Math.floor((s.at - s.dt/2)/run*CUT))]; q[0] += s.dt; q[1] += s.dt*s.hr; }
    out.hc = c.map(q => q[0] ? Math.round(q[1]/q[0]) : '').join(',');
    let hx = 0, j = 0, w = 0, h = 0; for (let i = 0; i < S.length; i++) { w += S[i].dt; h += S[i].dt*S[i].hr; while (w - S[j].dt >= 30) { w -= S[j].dt; h -= S[j].dt*S[j].hr; j++; } if (w >= 30 && S[i].at - S[j].at <= 45) hx = Math.max(hx, h/w); }
    if (hx) out.hx = Math.round(hx);
    if (T >= 2700) {                                        // needs 45 minutes after the warm-up
      let t = 0; const H = [[0, 0], [0, 0]]; for (const s of use) { const q = H[t < T/2 ? 0 : 1]; q[0] += s.m; q[1] += s.hr*s.dt; t += s.dt; }
      out.dr = Math.round((H[0][0]/H[0][1]/(H[1][0]/H[1][1]) - 1)*1000)/10;
    }
    return out;
  }
  const read = hb => String(hb || '').split(',').map(x => x.split(':').map(Number)).filter(q => q.length === 3 && q.every(Number.isFinite));
  const zone = (L, max) => ZONE[L] && max ? ZONE[L].map(x => Math.round(x*max)) : null;
  function split(hb, z) {                                   // seconds below, in and above a zone; the 5 bpm around its edges are divided evenly
    const o = {below:0, in:0, above:0, all:0}, part = (k, x) => Math.max(0, Math.min(1, (x - k)/5));
    for (const [k, s] of read(hb)) { const lo = part(k, z[0]), hi = part(k, z[1]); o.below += s*lo; o.in += s*(hi - lo); o.above += s*(1 - hi); o.all += s; }
    return o;
  }
  const over = (hb, max) => { const o = max ? split(hb, zone('E', max)) : {all:0}; return o.all ? o.above/o.all : null; };   // share of an easy run above its limit
  const high = (l, max) => (over(l.hb, max) ?? 0) > HIGH;
  function trend(runs) {                                    // easy and long runs: [{ym, hb}]. Pace within the same 10 bpm, for each month with 20 minutes in it
    const M = {}; for (const r of runs) for (const [k, s, m] of read(r.hb)) { const q = (M[r.ym] ||= {})[k] ||= [0, 0]; q[0] += s; q[1] += m; }
    const at = (ym, b) => [b, b + 5].reduce((x, k) => { const q = M[ym][k] || [0, 0]; return [x[0] + q[0], x[1] + q[1]]; }, [0, 0]);
    let best = null;
    for (let b = 80; b <= 200; b += 5) { const l = Object.keys(M).map(ym => [+ym, ...at(ym, b)]).filter(x => x[1] >= 1200 && x[2] > 0), t = l.reduce((x, q) => x + q[1], 0); if (l.length && (!best || l.length > best.l.length || l.length === best.l.length && t > best.t)) best = {b, l, t}; }
    return best && {bpm:best.b + 5, months:best.l.sort((x, y) => x[0] - y[0]).map(([ym, s, m]) => ({ym, pace:s/m*1000}))};
  }
  return {sum, laps:readLaps, even, zone, split, over, high, trend};
})();
if (typeof module !== 'undefined') module.exports.Pulse = Pulse;
