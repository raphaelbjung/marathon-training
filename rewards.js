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
