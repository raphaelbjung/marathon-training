// Training plans and the rules that adjust them. No page code here, so it can be tested on its own.
// build(cfg, logs, today): cfg = one person's settings, logs = that person's saved runs by id.
const Plan = (() => {
  const day = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;  // whole days, no time zones
  const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const num = s => day(...s.split('-').map(Number));
  const dow = n => (new Date(n * 864e5).getUTCDay() + 6) % 7;  // Monday = 0
  const mmss = s => { s = Math.round(s); return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0'); };
  const hms = s => { s = Math.round(s); return Math.floor(s/3600) + ':' + String(Math.floor(s%3600/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0'); };
  const hm = s => hms(Math.round(s/60)*60).slice(0, 4);
  const rng = (a, b) => mmss(a) + '–' + mmss(b);
  const sum = a => a.reduce((x, y) => x + y, 0);
  const pulse = () => typeof Pulse !== 'undefined' ? Pulse : require('./rewards.js').Pulse;
  const MAR = 42.195, HALF = 21.0975;

  // Template: 33 weeks of [faster, medium, long] runs, each [km, session].
  // E easy, S strides, T threshold, I intervals, M race pace, C 5 km check, K 10 km check, H half check, R race
  const E = ['E'], S = n => ['S', n], T = (t, q) => ['T', t, q], I = (t, q) => ['I', t, q], M = (t, q) => ['M', t, q];
  const TPL = [null,
    [[4,E],[4,E],[5,E]], [[4,E],[5,E],[6,E]], [[5,E],[5,E],[7,E]], [[4,E],[4,E],[6,E]],
    [[5,S(4)],[6,E],[8,E]], [[6,S(4)],[6,E],[9,E]], [[6,S(6)],[7,E],[10,E]], [[5,S(4)],[5,E],[8,E]],
    [[7,T('3 × 1 km',3)],[7,E],[11,E]], [[7,T('4 × 1 km',4)],[8,E],[12,E]], [[8,T('2 × 2 km',4)],[8,E],[13,E]],
    [[7,['C']],[5,E],[14,E]], [[8,T('3 × 1.5 km',4.5)],[9,E],[15,E]], [[8,T('2 × 2.5 km',5)],[13,E],[16.5,E]],
    [[8,I('5 × 800 m',4)],[13,E],[18,E]], [[9,T('2 × 3 km',6)],[10,M('the last 3 km',3)],[19.5,E]],
    [[8,S(6)],[8,M('the last 3 km',3)],[14,E]], [[6,T('2 km',2)],[4,E],[21.1,['H']]],
    [[5,E],[8,E],[14,E]], [[8,I('5 × 800 m',4)],[13,M('4 km',4)],[18,E]], [[9,T('3 × 2 km',6)],[13,M('5 km',5)],[20,E]],
    [[8,S(6)],[9,E],[14,E]], [[9,I('5 × 1 km',5)],[13,M('6 km',6)],[22,E]], [[9,T('2 × 3 km',6)],[13,E],[24,M('the last 6 km',6)]],
    [[10,T('3 × 2 km',6)],[13,M('7 km',7)],[26,E]], [[12,['K']],[9,E],[18,E]], [[10,I('6 × 1 km',6)],[13,M('8 km',8)],[28,E]],
    [[10,T('3 × 2 km',6)],[13,E],[30,M('km 18 to 28',10)]], [[8,S(6)],[10,E],[20,E]], [[10,T('2 × 3 km',6)],[13,E],[30,M('2 × 7 km',14)]],
    [[9,T('5 × 1 km',5)],[10,E],[20,M('8 km',8)]], [[7,M('3 km',3)],[8,E],[13,E]], [[6,M('2 km',2)],[3,E],[42.2,['R']]]
  ];
  const HTPL = TPL.slice(0, 19);                                             // half marathon: weeks 1–18
  [[[7,['C']],[7,E],[10,E]], [[8,T('3 × 1.5 km',4.5)],[13,E],[12,E]], [[8,T('2 × 2.5 km',5)],[13,E],[14,E]], [[8,I('5 × 800 m',4)],[13,E],[16,E]], [[7,S(6)],[8,E],[12,E]]].forEach((w, i) => { HTPL[12 + i] = w; });
  HTPL[17] = [[7,T('2 × 2 km',4)],[8,M('the last 2 km',2)],[12,E]];
  HTPL[18] = [[6,M('2 km',2)],[3,E],[21.1,['R']]];
  const LIGHT = new Set([4,8,12,17,18,19,22,26,29,31,32,33]);
  const FIX = 'CKHR', isFix = s => FIX.includes(s[0]), isHard = s => 'TIM'.includes(s[0]);
  const SLOT = ['q','m','l'];

  const phaseOf = (t, half) => t < 1 ? 'Hold steady' : t < 9 ? 'Rebuild' : half ? (t < 17 ? 'Base' : 'Taper') : t < 19 ? 'Base and half marathon' : t < 31 ? 'Marathon-specific' : 'Taper';
  const best4 = (arr, w) => Math.max(...arr.slice(Math.max(0, w - 4), w));

  // The person's original plan, before any results
  function original(c) {
    const half = c.dist < 30, tpl = half ? HTPL : TPL, R = tpl.length - 1, pkT = half ? 15 : 30, pkKm = half ? 37 : 53;
    const start = num(c.start), race = num(c.date), raceMon = race - dow(race), w1 = start + (7 - dow(start)) % 7;
    const N = Math.max(1, (raceMon - w1)/7 + 1), t0 = Math.max(1, R - N + 1), k = c.peak/pkKm;
    const total = t => sum(tpl[t].map(r => r[0]));
    const ex = c.startKm - total(t0)*k, out = [];
    const vol = [c.startKm], lng = [c.longest];
    // Days left before the first full week: a run on the start date itself, then the usual days, with a day of rest between
    const lead = w1 > start ? [1, 2].map(j => [j, w1 - 7 + c.days[j], j + 2]).filter(x => x[1] >= start) : [];
    if (w1 > start && lead[0]?.[1] !== start) lead.splice(0, lead.length, [0, start, 3], ...lead.filter(x => x[1] > start + 1));
    for (const [j, d, km] of lead) {
      out.push({id:iso(w1 - 7) + '-' + SLOT[j], w:0, t:0, slot:SLOT[j], date:d, km:Math.max(3, Math.round(km*Math.max(1, c.startKm/13*.8))), s:E});
    }
    for (let i = 1; i <= N; i++) {
      const mon = w1 + 7*(i - 1), t = R - (N - i), hold = t < 1, tt = hold ? ((t - 1) % 4 + 4) % 4 + 1 : t;
      const p = Math.min(1, Math.max(0, (t - t0)/Math.max(1, pkT - t0)));
      let want = hold ? c.startKm*(tt === 4 ? .8 : 1) : total(t)*k + ex*(1 - p)*(LIGHT.has(t) && ex > 0 ? .75 : 1);
      const row = tpl[tt].map(r => i < 3 && 'CKH'.includes(r[1][0]) ? [Math.min(r[0], 10), E] : r);   // no all-out check in the first two weeks
      const fixed = hold ? 0 : sum(row.filter(r => isFix(r[1])).map(r => r[0])), rest = sum(row.map(r => r[0])) - fixed;
      if (i > 1) want = Math.min(want, Math.max(c.startKm, best4(vol, i))*1.15 + 1.5);
      const f = Math.max(.1, (want - fixed)/rest), wk = [];
      row.forEach(([km0, s0], j) => {
        let s = hold ? E : s0, km = isFix(s) ? km0 : Math.max(3, km0 % 1 ? Math.round(km0*f*2)/2 : Math.round(km0*f)), d = mon + c.days[j];
        if (j === 2 && !isFix(s)) km = Math.min(km, half ? 20 : 32, Math.max(5, Math.round(best4(lng, i) + 3)));
        if (t === R) { if (s[0] === 'R') d = race; else if (j === 1) d = race - 2; else d = Math.min(d, race - 4); if (j < 2) km = Math.min(km, km0 + 2); }
        if (isHard(s) && j === 2 && (s[2] > km/2 || (t === 28 && km !== 30))) { const q = Math.round(km*.4); s = M(`${q} km near the end`, q); }
        if (isHard(s) && km < s[2] + 2.5) s = E;
        if (j === 1 && c.commute && Math.abs(km - c.commute) <= 1) km = c.commute;
        wk.push({id:iso(mon) + '-' + SLOT[j], w:i, t, slot:SLOT[j], date:d, km, s, hold});
      });
      if (c.fourth && t >= c.fourth && t < (half ? R - 2 : R - 1) && !wk.some(r => 'HR'.includes(r.s[0]))) {
        const free = [0,1,2,3,4,5,6].filter(x => !c.days.includes(x));
        const x = free.find(x => x === (c.days[0] + 1) % 7) ?? free[0];
        wk.push({id:iso(mon) + '-a', w:i, t, slot:'a', date:mon + x, km:Math.max(4, Math.min(9, Math.round((t > 20 && t < 31 ? 7 : 5)*k))), s:E});
      }
      vol[i] = sum(wk.filter(r => r.slot !== 'a').map(r => r.km)); lng[i] = Math.max(...wk.map(r => r.km));
      out.push(...wk);
    }
    // The last days before the race: nothing the day before, short runs only, one run a day. Matters for races early in the week.
    const used = new Set(), runs = out.filter(r => r.date >= start && r.date <= race).sort((a, b) => a.date - b.date).filter(r => {
      const gap = race - r.date; if (r.s[0] === 'R') return true;
      if (gap < 2 || used.has(r.date)) return false;
      used.add(r.date); if (gap < 6 && !r.hold) { r.km = Math.min(r.km, gap < 3 ? 4 : 8); if (isFix(r.s) || isHard(r.s) && r.km < r.s[2] + 2.5) r.s = E; }
      return true;
    });
    return {runs, N, w1, half, R, start};
  }

  // Race-time estimate from one all-out test: Riegel's formula, and a cautious end
  function predict(c, km, sec) {
    const fast = sec*Math.pow(c.dist/km, 1.06), same = Math.abs(km - c.dist) < 1;
    return {fast, safe:fast + (same ? 0 : c.dist > 30 ? 600 : 180)};
  }
  const TOL = 90, GAIN = 120;

  // What the latest test means for the target. mode: faster | relax | mix
  function judge(c, test) {
    if (!test) return {state:'none', relax:0, train:c.target};
    const p = predict(c, test.km, test.sec), gain = c.target - p.safe;
    const state = p.fast > c.target + TOL ? 'behind' : gain >= GAIN ? 'ahead' : p.safe <= c.target + TOL ? 'on' : 'stretch';
    const key = test.id + ':' + Math.round(test.sec), seen = c.seen === key;
    const o = {state, ...p, test, key, gain, relax:0, propose:0, train:state === 'behind' ? p.fast : c.target};
    if (state === 'ahead') {
      const cut = c.mode === 'faster' ? gain : c.mode === 'mix' ? gain/2 : 0;
      const to = Math.ceil((c.target - cut)/60)*60;
      if (cut && !seen && c.target - to >= 60) o.propose = to;
      const left = c.mode === 'relax' ? gain : c.mode === 'mix' ? (seen ? gain : gain/2) : 0;
      o.relax = left >= 360 ? 2 : left >= GAIN/2 ? 1 : 0;
    }
    return o;
  }

  // Damaged entries must never break the page: without a usable date they are ignored, without a usable distance the planned one counts.
  const tidy = logs => Object.fromEntries(Object.entries(logs || {}).filter(([, l]) => l && typeof l === 'object' && (!l.date || /^\d{4}-\d\d-\d\d$/.test(l.date) && Number.isFinite(num(l.date))))
    .map(([id, l]) => { const o = {...l}; for (const k of ['km', 'sec', 'check', 'hr']) if (k in o && !(Number.isFinite(o[k]) && o[k] > 0)) delete o[k]; return [id, o]; }));

  function build(c, logs, today) {
    logs = tidy(logs);
    const base = original(c), ids = new Map(base.runs.map(r => [r.id, r]));
    const why = [], actual = [c.startKm], target = [c.startKm], longest = [c.longest], bw = [c.startKm], bl = [c.longest], out = [];
    const say = (d, t) => { if (!why.some(y => y.t === t)) why.push({d, t}); };
    const wkOf = d => Math.max(0, Math.floor((d - base.w1)/7) + 1);
    // Extra runs, and logged runs whose slot no longer exists after a settings change
    const extras = Object.entries(logs).filter(([id, l]) => l.status === 'done' && l.date && !ids.has(id))
      .map(([id, l]) => ({id, extra:true, date:num(l.date), log:l, km:l.km || 0, w:wkOf(num(l.date))}));
    const when = r => logs[r.id]?.date ? num(logs[r.id].date) : r.date;
    const ran = [...base.runs.map(r => ({r, l:logs[r.id], d:when(r)})), ...extras.map(x => ({r:{id:x.id, s:E, km:x.km, slot:'x'}, l:x.log, d:x.date}))]
      .filter(x => x.l?.status === 'done').sort((a, b) => a.d - b.d);
    const tests = ran.map(x => {
      const L = x.r.s[0];
      const [km, sec, name] = L === 'C' ? [5, x.l.check, '5 km'] : L === 'K' ? [10, x.l.check, '10 km'] : L === 'H' ? [x.l.km >= 20.5 ? HALF : 0, x.l.km > 21.5 ? x.l.sec*HALF/x.l.km : x.l.sec, 'half marathon'] :
        x.l.test && x.l.km >= 4.9 ? [x.l.km, x.l.sec, x.l.km + ' km'] : [0];
      return km && sec && sec/km >= 150 && sec/km <= 900 ? {id:x.r.id, d:x.d, km, sec, name} : null;
    }).filter(Boolean);
    const testAt = d => tests.filter(t => t.d < d).at(-1);
    const round5 = x => Math.round(x/5)*5;
    const known = new Map();
    // An easy run counts as too hard if it felt so, or if heart rate was too high although the pace was right. Too fast a pace is no reason to plan slower ones.
    const heavy = x => x.l.effort === 'hard' ? 'felt' : pulse().high(x.l, c.hrMax) && x.l.sec && x.l.sec/x.l.km >= paces(x.d).E[0] - paces(x.d).slow - 5 ? 'heart' : '';
    function paces(d) { if (!known.has(d)) known.set(d, work(d)); return known.get(d); }
    function work(d) {
      const j = judge(c, testAt(d)), rp = j.train/c.dist;                    // race pace to train at
      const mp = c.dist > 30 ? rp : j.train*Math.pow(MAR/c.dist, 1.06)/MAR;   // marathon equivalent, for the other paces
      const easy = ran.filter(x => x.d < d && 'ES'.includes(x.r.s[0]) && !x.l.test).slice(-3);
      const load = easy.map(heavy).filter(Boolean), slow = load.length >= 2 ? 15 : 0, slowBy = !slow ? '' : load.every(x => x === 'heart') ? 'heart rate was too high in two of your last three easy runs' : load.includes('heart') ? 'two of your last three easy runs were too hard, by feel or by heart rate' : 'two of your last three easy runs felt too hard';
      return {j, rp, slow, slowBy, E:[round5(mp*1.1315) + slow, round5(mp*1.2383) + slow], M:[rp - 2, rp + 3], T:[round5(mp*.9326), round5(mp*.9632)], I:[round5(mp*.8714), round5(mp*.902)]};
    }
    let fastNo = 0;
    const first = base.runs[0]?.w ?? 1;
    for (let w = first; w <= base.N; w++) {
      const rs = base.runs.filter(r => r.w === w).map(r => ({...r, was:{km:r.km, s:r.s}, plan:r.date, date:when(r), log:logs[r.id], notes:[]}));
      const total = sum(rs.map(r => r.km));
      let f = 1, longCap = Infinity;
      if (w > 1) {
        let miss = 0;
        while (w - 1 - miss >= 1 && actual[w-1-miss] < target[w-1-miss]*.5) miss++;
        const cap = Math.max(13, miss ? best4(actual, w)*[1, 1, .8, .65][Math.min(miss, 3)] : best4(actual, w)*1.15 + 1);
        const capBase = Math.max(13, best4(bw, w)*1.15 + 1);                  // what the original plan was allowed
        if (cap < capBase - .5 && total > cap + .5) f = cap/total;
        const step = x => Math.max(x + 1.5, x*1.1), lc = step(best4(longest, w));   // about 10% at a time: bigger jumps in one run went with more injuries (Frandsen 2025)
        if (lc < step(best4(bl, w)) - .5) longCap = lc;
        if (f < 1) say(rs[0].plan, miss ? `Week ${w} drops to about ${Math.round(cap)} km because you missed most of ${miss === 1 ? 'the week before' : `the ${miss} weeks before`}.`
          : `Week ${w} drops to about ${Math.round(cap)} km, a safe step up from what you ran in the last four weeks.`);
      }
      for (const r of rs) {
        r.p = paces(r.date);
        if (!isFix(r.s)) {
          if (f < 1) r.km = Math.max(3, Math.round(r.km*f));
          if (r.slot === 'l' && r.km > longCap) {
            r.km = Math.max(4, Math.floor(longCap*2 + .01)/2);
            say(r.plan, `The long run in week ${w} is ${r.km} km instead of ${r.was.km}, a safe step up from your longest recent run.`);
          }
          const hurt = Object.entries(logs).some(([id, l]) => { const d = l.date ? num(l.date) : ids.get(id)?.date; return l.pain && d < r.date && d >= r.date - 7; });
          const tired = ran.filter(x => x.d < r.date && x.d >= r.date - 10 && !isFix(x.r.s) && !x.l.test && x.l.effort === 'hard').length >= 2;
          const fast = 'TI'.includes(r.s[0]);
          if (hurt) {
            r.km = Math.max(3, Math.round(r.km*.8)); r.s = E;
            r.notes.push('Easier because you logged pain. Skip it if the pain changes how you run, and see a physiotherapist if it lasts more than a week.');
            say(r.date, 'Runs in the 7 days after logged pain are easy and about 20% shorter.');
          } else if (r.slot === 'q' && isHard(r.s) && tired) {
            r.s = E; r.notes.push('Easy this time, because two or more recent runs felt too hard.');
            say(r.date, `The faster session in week ${w} is easy, because two or more runs in the 10 days before felt too hard.`);
          } else if (fast && r.p.j.relax) {
            fastNo++;
            if (r.p.j.relax === 2 ? fastNo % 3 : fastNo % 2) {
              r.s = S(6); r.km = Math.max(4, Math.round(r.km*.8));
              r.notes.push('Relaxed, because you’re ahead of your target.');
              say(r.p.j.test.d + .5, `You’re ahead, so ${r.p.j.relax === 2 ? 'two in three' : 'every second'} faster session${r.p.j.relax === 2 ? 's become' : ' becomes'} easy. Long runs stay.`);
            }
          }
          if (isHard(r.s) && r.km < r.s[2] + 2.5) { r.s = E; r.notes.push('Easy, because the shorter distance leaves no room for the faster part.'); }
          if (r.slot === 'm' && c.commute && Math.abs(r.km - c.commute) <= 1) { r.km = c.commute; r.commute = true; }
          if (r.km !== r.was.km) r.notes.unshift(`Was ${r.was.km} km in the original plan.`);
        }
        const L = r.s[0];
        if ('CKHR'.includes(L) && !r.log?.status) {
          if (Object.entries(logs).some(([id, l]) => { const d = l.date ? num(l.date) : ids.get(id)?.date; return l.pain && d < r.date && d >= r.date - 7; })) r.notes.push(L === 'R' ? 'You logged pain this week. Start only if you can run without it.' : 'You logged pain this week. Skip this check, or move it, unless you can run without pain.');
          if (L === 'H' && w > 1 && best4(longest, w) < 14) r.notes.push(`Your longest recent run is ${Math.round(best4(longest, w)*10)/10} km. Take this one easy, or skip it.`);
        }
        r.kind = L === 'R' ? 'race' : 'CKH'.includes(L) ? 'check' : 'TI'.includes(L) ? 'fast' : L === 'M' ? 'mp' : r.slot === 'l' && w ? 'long' : 'easy';
        if (r.kind === 'long' && r.s[0] === 'E' && !r.log?.status) {
          const last = ran.filter(x => x.d < r.date && x.r.slot === 'l' && x.r.s[0] === 'E').at(-1);
          if (last && last.l.dr >= 5 && !out.some(x => x.kind === 'long' && !x.log?.status && x.date > last.d)) {
            r.ease = `Start at ${mmss(r.p.E[1])}/km, because heart rate climbed ${Math.round(last.l.dr)}% in your last long run.`; r.notes.push(r.ease);
            say(r.date, 'The next long run starts slower, because heart rate climbed late in the last one.');
          }
        }
        if (r.p.slow && 'ES'.includes(r.s[0]) && !r.log?.status) r.eased = `15 seconds per km slower, because ${r.p.slowBy}.`;
        describe(r, c, base);
        out.push(r);
      }
      const val = r => r.log?.status === 'skipped' ? (r.slot === 'a' ? r.km : 0) :   // the fourth run is optional: skipping it changes nothing else
        r.log?.status === 'done' ? (r.log.km ?? r.km) : r.km;
      const ex = extras.filter(x => x.date >= base.start && (x.w === w || (w === first && x.w < first)));   // earlier runs are kept, but don't change the plan
      target[w] = sum(rs.map(r => r.km)); actual[w] = sum(rs.map(val)) + sum(ex.map(x => x.km));
      longest[w] = Math.max(0, ...rs.map(val), ...ex.map(x => x.km));
      bw[w] = total; bl[w] = Math.max(0, ...rs.map(r => r.was.km));
      if (w === 0) { actual[0] = Math.max(actual[0], c.startKm); longest[0] = Math.max(longest[0], c.longest); bw[0] = c.startKm; bl[0] = c.longest; }
    }
    const now = paces(9e9), j = now.j;
    if (j.test) {
      const a = `Your ${j.test.name} in ${j.test.sec < 3600 ? mmss(j.test.sec) : hms(j.test.sec)} points to ${hm(j.fast)}–${hm(j.safe)}.`;
      say(j.test.d, a + (j.state === 'behind' ? ` That’s behind your target, so faster paces and race pace now follow your current fitness (${rng(...now.M)}/km). Your target stays ${hms(c.target)}.` : j.state === 'on' ? ' That fits your target.' : j.state === 'stretch' ? ' Your target is a stretch, but possible.' : ' You’re ahead of your target.'));
    }
    if (now.slow) say(9e6, 'Easy pace is 15 seconds per km slower, because ' + now.slowBy + '.');
    const kmDone = r => r.log?.status === 'done' ? (r.log.km ?? r.km) : 0;
    const weeks = [];
    for (let w = first; w <= base.N; w++) {
      const rs = out.filter(r => r.w === w);
      weeks.push({w, t:rs[0]?.t, start:base.w1 + 7*(w-1), target:target[w], phase:w ? phaseOf(rs[0]?.t ?? 1, base.half) : 'Opening days', done:sum(rs.map(kmDone)) + sum(extras.filter(x => x.date >= base.start && (x.w === w || (w === first && x.w < first))).map(x => x.km))});
    }
    return {from:base.start, runs:out, extras, weeks, why:why.sort((a, b) => a.d - b.d), judge:j, now, tests, first, half:base.half, N:base.N,
      nextTest:out.find(r => r.date >= today && 'CKH'.includes(r.s[0]) && !r.log?.status), open:out.filter(r => r.date < today && !r.log?.status), stats:stats(c, out, extras, ran, today)};
  }

  function stats(c, runs, extras, ran, today) {
    const due = runs.filter(r => (r.date < today || (r.date === today && r.log?.status)) && !(r.slot === 'a' && r.log?.status === 'skipped')), done = due.filter(r => r.log?.status === 'done');
    const kmRun = sum(ran.map(x => x.l.km ?? x.r.km));
    const pace = (a, b) => { const x = ran.filter(x => x.d > today - a && x.d <= today - b && x.l.sec && x.l.km && 'ES'.includes(x.r.s[0]) && !x.l.test); return x.length >= 2 ? sum(x.map(y => y.l.sec))/sum(x.map(y => y.l.km)) : null; };
    const shoe = n => (n === 1 ? c.gear.shoeKm : c.gear.fastKm || 0) + sum(ran.filter(x => (x.l.shoe || 1) === n).map(x => x.l.km ?? 0));
    let streak = 0;
    for (const r of [...due].sort((a, b) => b.date - a.date)) { if (r.log?.status === 'done') streak++; else break; }
    return {due:due.length, done:done.length, kmDue:sum(due.map(r => r.km)), kmRun, extra:extras.length, longest:Math.max(0, ...ran.map(x => x.l.km ?? 0)), peakLong:Math.max(0, ...runs.filter(r => r.s[0] !== 'R').map(r => r.km)),
      easyNow:pace(28, 0), easyBefore:pace(56, 28), shoe1:shoe(1), shoe2:shoe(2), streak, total:runs.length};
  }

  function describe(r, c, base) {
    const p = r.p, L = r.s[0], t = r.s[1], early = r.t < 9, g = c.gear, race = base.half ? 'Race pace' : 'Marathon pace';
    const easy = `${rng(...p.E)}/km`;
    r.shoe = g.fast && 'TIMCKHR'.includes(L) && (!g.fastFrom || iso(r.date) >= g.fastFrom) ? 2 : 1;
    r.title = L === 'R' ? c.race : L === 'H' ? 'Half marathon check' : L === 'C' ? '5 km check' : L === 'K' ? '10 km check' :
      L === 'T' ? `Threshold ${t}` : L === 'I' ? `Intervals ${t}` : L === 'M' ? `${race}, ${t}` : L === 'S' ? `Easy + ${t} strides` : r.slot === 'a' ? 'Easy run, optional' : r.slot === 'l' && r.w ? 'Long run, easy' : 'Easy run';
    const need = d => c.target*Math.pow(d/c.dist, 1.06);
    const sure = (c.target - 600)*Math.pow(HALF/c.dist, 1.06) + 30;            // a half this fast still fits the target with the cautious 10 minutes added
    r.pace = L === 'R' ? `First 5 km at ${rng(p.rp + 3, p.rp + 8)}, then ${rng(p.rp - 2, p.rp)}/km` :
      L === 'H' ? `As hard as you can sustain. ${hm(sure)} or faster supports your target, ${hm(need(HALF))} makes it a stretch` :
      L === 'C' ? `2 km easy, then 5 km hard and even. Your target needs about ${mmss(need(5))}` :
      L === 'K' ? `2 km easy, then 10 km hard and even. Your target needs about ${mmss(need(10))}` :
      L === 'T' ? `${t} at ${rng(...p.T)}/km, comfortably hard. The rest at ${easy}` :
      L === 'I' ? `${t} at ${rng(...p.I)}/km, hard but even. The rest at ${easy}` :
      L === 'M' ? `${t[0].toUpperCase() + t.slice(1)} at ${rng(...p.M)}/km. The rest at ${easy}` :
      L === 'S' ? `${easy}, then ${t} × 20 seconds fast and relaxed` : easy;
    if (early && 'ES'.includes(L)) r.pace += '. Go by feel; slower is fine';
    const mid = (p.E[0] + p.E[1])/2, q = r.s[2] || 0;
    r.secs = L === 'R' ? c.target : L === 'H' ? need(HALF) : L === 'C' ? need(5) + 2*mid : L === 'K' ? need(10) + 2*mid :
      q*(L === 'T' ? p.T[0] + 5 : L === 'I' ? p.I[0] + 5 : p.rp) + (r.km - q)*mid;
    r.aim = L === 'R' ? `Finish in ${hms(c.target)} or faster. Start patient.` :
      'CKH'.includes(L) ? 'Test your fitness. The result decides whether you’re ahead of your target.' :
      L === 'T' ? 'Raise the pace you can hold for a long time.' : L === 'I' ? 'Build speed, so race pace feels easier.' :
      L === 'M' ? (r.slot === 'l' ? 'Practise race pace on tired legs, with race fuelling.' : 'Learn what race pace feels like.') :
      L === 'S' ? 'Easy distance, with short strides to keep your legs quick.' : r.w === 0 ? 'Start gently, and finish feeling you could do more.' :
      r.t === base.R ? 'Loosen your legs before the race.' : r.t > base.R - 3 ? 'Stay fresh while the training sinks in.' :
      r.slot === 'l' ? 'Build endurance. Being able to talk matters more than pace.' : early ? 'Make running a habit, without injury.' : 'Add distance without adding fatigue.';
    // Race fuelling is built up over the season, counted with 25 g of carbohydrate per gel
    if (r.km >= 14 && !'HR'.includes(L)) {
      const each = r.t < 19 ? 40 : r.t < 25 ? 30 : 25, n = Math.max(1, Math.floor((r.secs/60 - 15)/each));
      r.gels = n; r.fuel = n === 1 ? `1 gel after ${each} minutes, to get used to it.` : `A gel every ${each} minutes, ${n} in total. About ${Math.round(150/each)*10} g of carbohydrate an hour.`;
    }
    const a = [r.shoe === 2 ? g.fast : g.shoe, g.watch], long = r.km >= 14 && !'HR'.includes(L);
    if (r.commute && g.vest) a.push('Vest for phone, keys and a layer');
    if (long) a.push(g.vest ? 'Vest with water' : 'Water', r.gels === 1 ? '1 gel' : r.gels + ' gels');
    if ('HR'.includes(L)) a.push('Gels');
    r.gear = a.filter(Boolean);
    if (r.commute) r.notes.push('Run the commute one way, ideally home from work.');
    else if (r.slot === 'm' && c.commute && r.w && r.km < c.commute && !base.runs.some(x => x.w === r.w && 'HR'.includes(x.s[0]))) r.notes.push('You can run this as part of the commute.');
  }
  // Where an uploaded run belongs: that day's open run, else a run missed in the 3 days before,
  // else tomorrow's run if the distance is close. null = extra run.
  function match(plan, date, km) {
    const open = plan.runs.filter(r => !r.log?.status);
    return open.find(r => r.date === date) || open.filter(r => r.date < date && r.date >= date - 3).at(-1) ||
      (date >= plan.from && open.find(r => r.date === date + 1 && Math.abs(r.km - km) <= r.km*.3)) || null;
  }
  // ---- Settings. Kept here because the page and the Garmin job (garmin-sync.mjs) both need them.
  const BLANK = {name:'Runner', race:'Marathon', date:'2027-08-21', dist:42.195, target:14400, mode:'mix', start:'2027-01-04', startKm:15, longest:6, peak:53, days:[1,4,6], times:['','',''], fourth:0, commute:0, hrMax:0, gear:{shoe:'Running shoes', shoeKm:0, fast:'', fastKm:0, fastFrom:'', watch:'Watch', vest:false}};
  // Each runner's starting setup. Anything saved in Settings wins over it.
  const SETUP = {
    a: {"race": "Reykjavik Marathon", "date": "2027-08-21", "dist": 42.195, "target": 13800, "mode": "mix", "start": "2027-01-01", "startKm": 13, "longest": 5, "peak": 53, "days": [1, 4, 6], "fourth": 20, "name": "Raphael", "commute": 13, "gear": {"fast": "Lighter pair", "fastFrom": "2027-04-26", "fastKm": 0, "shoe": "Glycerin Max 2", "shoeKm": 8, "vest": true, "watch": "Garmin Instinct 2"}},
    b: {"race": "Reykjavik Marathon", "date": "2027-08-21", "dist": 42.195, "target": 13800, "mode": "mix", "start": "2027-01-01", "startKm": 13, "longest": 5, "peak": 53, "days": [1, 4, 6], "fourth": 20, "name": "Manuel", "commute": 0, "gear": {"fast": "", "fastFrom": "", "fastKm": 0, "shoe": "Everyday shoes", "shoeKm": 0, "vest": false, "watch": "Garmin watch"}}
  };
  // Before the setup was built in, the form saved its placeholders too. Those don't count; from now on a save is marked (setup:1) and counts in full.
  const unset = (v, blank) => Object.fromEntries(Object.entries(v).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(blank[k])));
  function settings(who, saved) {
    const v = {...saved}, k = v.setup ? x => x : unset;
    if (!(v.setup > 1) && !v.fourth) delete v.fourth;                          // saved before the fourth run became part of the plan: that “No” was only the old default
    return {...BLANK, ...SETUP[who], ...k(v, BLANK), name:v.name && v.name !== BLANK.name ? v.name : SETUP[who].name, gear:{...BLANK.gear, ...SETUP[who].gear, ...k(v.gear || {}, BLANK.gear)}};
  }

  // ---- Runs from Garmin, uploaded or automatic
  // The same run, even if it comes once as TCX and once as CSV. Two runs on one day (a commute both ways) stay two runs.
  const same = (l, day, km, sec, imp) => l.imp === imp || l.status === 'done' && l.date === day && (l.src ? Math.abs(l.sec - sec) <= 3 && Math.abs(l.km - km) < .1 : Math.abs(l.km - km) < .3);
  const isRun = x => x && Number.isFinite(x.date) && x.km > .3 && x.km < 100 && x.sec > 60 && x.sec/x.km > 140;     // leaves out rides and broken recordings
  // Where a run {date, km, sec, hr, route} is saved, and as what. null = already saved.
  function place(plan, logs, x) {
    const km = Math.round(x.km*100)/100, sec = Math.round(x.sec), day = iso(x.date), imp = `${day}-${sec}`;
    if (Object.values(logs).some(l => same(l, day, km, sec, imp))) return null;
    const r = match(plan, x.date, km);
    return {id:r ? r.id : 'x-' + imp, r, log:{status:'done', km, sec, hr:x.hr > 0 ? Math.round(x.hr) : null, src:'garmin', imp, date:day, route:x.route || null, hb:x.hb || null, dr:x.dr ?? null, hx:x.hx || null, hc:x.hc || null, ks:x.ks || null, shoe:r?.shoe || 1}};
  }
  return {BLANK, SETUP, settings, same, isRun, place, match, build, original, predict, judge, iso, num, day, dow, mmss, hms, hm, rng, MAR, HALF};
})();
if (typeof module !== 'undefined') module.exports = Plan;
