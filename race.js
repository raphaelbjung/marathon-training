// Race day: splits, gels, the morning and the weather. Only reads the plan; app.js draws it.
const Race = (() => {
  // From rmi.is/en/program and rmi.is/en/service, read 1 January 2027. The organiser may still change the 2027 programme.
  const KNOWN = [{test:c => /reykjav/i.test(c.race) && c.date === '2027-08-21' && c.dist > 42, lat:64.147, lon:-21.942, tz:0,
    start:495, bags:420, closes:930,
    aid:'Gatorade first, then water, about every 4 to 5 km. Bananas and oranges at every other station in the second half.',
    pickup:'Laugardalshöll, in the days before the race.',
    // Stations: the organiser names the streets, not the kilometres. These are where the 2026 course passes them, so about right only. Bergstaðastræti isn't on that course.
    aids:[[2.9, 'Eiðistorg'], [6.7, 'Eiðsgrandi'], [11.1, 'Harpa'], [15.3, 'Sundahöfn'], [19.1, 'Hátún'], [25.1, 'Fossvogur'], [29.7, 'Naustabryggja'], [35.5, 'Langholtsvegur']],
    // Landmarks on the map: [name, x, y, label x, label y, label anchor, always labelled]. Places from Wikipedia, sides and kilometres measured against the track (route/landmarks.py)
    marks:[['Hallgrímskirkja', 437, 246, 420, 290, 'middle', 1], ['Harpa', 408, 148, 424, 122, 'middle', 1], ['Perlan', 474, 389, 492, 398, 'start', 1], ['Stadium', 675, 224, 668, 196, 'middle', 1], ['Airport', 368, 379, 350, 388, 'end', 1],
      ['Tjörnin', 358, 215, 340, 232, 'end', 0], ['Sun Voyager', 459, 179, 478, 116, 'start', 0], ['Höfði', 537, 192, 552, 166, 'start', 0]],
    sights:[[10.5, 'Tjörnin', 'The city pond, on your right.'], [11.2, 'Harpa', 'Glass concert hall, on your left.'], [11.7, 'Sun Voyager', 'Steel ship by the sea, on your left.'], [12.5, 'Höfði', 'White house, on your right.'],
      [18, 'Stadium', 'National football stadium, on your left.'], [22, 'Perlan', 'Glass dome on the hill, on your left.'], [39.9, 'Höfði', 'Now on your left.'], [40.8, 'Sun Voyager', 'Now on your right.']],
    note:'2026 route, to be updated when 2027 is out.',
    climbs:[[13.5, 15.6], [24, 25.8], [31.2, 34.1]],
    points:[[0, 'Start', 'The first 5 km should feel too easy.'], [4.2, 'Western tip', 'Open to the wind. Run in a group.'], [8.5, 'Turn at Grandi', 'Out and back along the harbour.'],
      [10.6, 'City centre', 'Many corners. Check your 10 km time.'], [13.5, 'First climb', 'About 20 m up until km 15.6. Let the pace drop a little.'], [21.0975, 'Half', 'You should still feel in control.'],
      [24, 'Short climb', 'About 12 m up until km 26.'], [26.8, 'Down to the bay', 'Let it roll, don’t push.'], [29.9, 'Eastern turn', 'From here you run back to the city.'],
      [31.2, 'The long climb', 'More than 20 m up until km 34. The hardest part: hold the effort, not the pace.'], [34.2, 'Top of the climb', 'Still rolling until km 37.8. Find your rhythm again.'], [37.8, 'Down to the sea', 'About 20 m down. Short, quick steps.'],
      [39, 'Along the sea', 'Flat and open. Speed up now if you can.'], [41.3, 'Harpa', 'On your right. Less than 1 km, give what is left.'], [42.195, 'Finish', 'Geirsgata.']],
    links:[['Programme', 'https://www.rmi.is/en/program'], ['Course map', 'https://www.rmi.is/en/race-map']]}];
  // start: 08:15, the group for competition tickets, the only kind sold for the marathon (Raphael, 1 January 2027). Starting in another group makes the run invalid.
  const info = c => KNOWN.find(k => k.test(c)) || null;
  const SLOW = 5;                              // first 5 km 5 s/km slower; a gel every 25 minutes in a marathon and 30 in a shorter race, the last at least 25 minutes before the finish
  function build(T, dist) {
    const rp = T/dist, first = rp + SLOW, rest = (T - 5*first)/(dist - 5), at = k => k <= 5 ? k*first : 5*first + (k - 5)*rest, km = t => t <= 5*first ? t/first : 5 + (t - 5*first)/rest;
    const marks = []; for (let k = 5; k < dist - 1; k += 5) marks.push(k); if (dist > 30) marks.push(21.0975); marks.push(dist); marks.sort((a, b) => a - b);
    const gel = dist > 30 ? 1500 : 1800, gels = []; for (let t = gel; t <= T - 1500; t += gel) gels.push({t, km:km(t)});
    return {T, dist, first, rest, at, gels, each:gel/60, rows:marks.map(k => ({km:k, t:at(k), name:k === dist ? 'Finish' : k > 21 && k < 22 ? 'Half' : k + ' km'}))};
  }
  // The course, place by place
  let C; const course = () => C ||= (() => { const c = typeof Course !== 'undefined' ? Course : require('./course.js'); return {w:c.w, h:c.h, land:c.land, roads:c.roads, runways:c.runways, p:c.path.split(' ').map(x => x.split(',').map(Number)), high:c.high.split(',').map(Number)}; })();
  const spot = km => { const p = course().p, m = Math.max(0, Math.min(p.at(-1)[2], km*1000)), i = Math.max(1, p.findIndex(q => q[2] >= m)), a = p[i-1], b = p[i], f = (m - a[2])/((b[2] - a[2]) || 1); return [a[0] + (b[0] - a[0])*f, a[1] + (b[1] - a[1])*f]; };
  const height = km => { const h = course().high, x = Math.max(0, Math.min(h.length - 1, km/42.195*(h.length - 1))), i = Math.min(h.length - 2, Math.floor(x)); return h[i] + (h[i+1] - h[i])*(x - i); };
  const line = (a, b) => 'M' + [spot(a), ...course().p.filter(q => q[2] > a*1000 && q[2] < b*1000), spot(b)].map(q => `${Math.round(q[0])},${Math.round(q[1])}`).join('L');
  const along = (k, B) => [...k.points.map(([km, t, x]) => ({km, t, x, k:'pt'})), ...k.aids.map(([km, n]) => ({km, t:'Water, ' + n, k:'aid'})), ...k.sights.map(([km, t, x]) => ({km, t, x, k:'see'})), ...B.gels.map((g, i) => ({km:g.km, t:`Gel ${i + 1}`, k:'gel'}))].sort((a, b) => a.km - b.km);
  const clock = m => { m = Math.round(m) % 1440; return String(Math.floor(m/60)).padStart(2, '0') + ':' + String(m%60).padStart(2, '0'); };
  // Hourly forecast between start and finish. Numbers only, whatever the service sends.
  function weather(j, from, to) {
    const h = j?.hourly, pick = k => (h?.[k] || []).slice(Math.floor(from/60), Math.ceil(to/60) + 1).filter(Number.isFinite), t = pick('temperature_2m'), w = pick('wind_speed_10m'), g = pick('wind_gusts_10m'), r = pick('precipitation');
    if (!t.length || !w.length) return null;
    const o = {lo:Math.round(Math.min(...t)), hi:Math.round(Math.max(...t)), wind:Math.round(Math.max(...w)), gust:Math.round(Math.max(...g, ...w)), rain:Math.round(r.reduce((s, x) => s + x, 0)*10)/10};
    const warm = o.hi >= 18, cold = o.lo < 6;
    o.wear = (cold ? 'Long sleeves and gloves' : warm ? 'Singlet and shorts, and drink at every station' : 'T-shirt and shorts, with a layer to throw away at the start') + (o.rain >= 1 ? '. A cap against the rain' : '') + '.';
    if (o.wind >= 30) o.note = 'Strong wind: keep the effort even, not the pace.';
    return o;
  }
  // An hourly forecast for the hours a to b of one day.
  function hours(j, iso, a, b, name = '') {
    const h = j?.hourly, T = Array.isArray(h?.time) ? h.time : [], top = a => a.length ? Math.max(...a) : 0;
    const I = T.map((t, i) => [String(t), i]).filter(([t]) => t.slice(0, 10) === iso && +t.slice(11, 13) >= a && +t.slice(11, 13) <= b).map(x => x[1]), pick = k => I.map(i => h[k]?.[i]).filter(Number.isFinite), t = pick('temperature_2m'); if (!t.length) return null;
    const mm = pick('precipitation').reduce((s, x) => s + x, 0), code = pick('weather_code'), W = I.map(i => [h.wind_speed_10m?.[i], h.wind_direction_10m?.[i]]).filter(x => x.every(Number.isFinite));
    let dir = null; if (W.length) { const x = W.reduce((s, [v, d]) => s + v*Math.sin(d*Math.PI/180), 0), y = W.reduce((s, [v, d]) => s + v*Math.cos(d*Math.PI/180), 0); if (Math.hypot(x, y) > .01) dir = Math.round((Math.atan2(x, y)*180/Math.PI + 360) % 360); }   // averaged as arrows: 350° and 10° make north, not south
    return {name, lo:Math.round(Math.min(...t)), hi:Math.round(Math.max(...t)), mm:Math.round(mm*10)/10, snow:code.some(c => c >= 71 && c <= 77 || c === 85 || c === 86), wind:Math.round(top(pick('wind_speed_10m'))), dir};
  }
  // The day in three parts; for today only what is still to come.
  const parts = (j, iso, hour) => [['Morning', 7, 11], ['Afternoon', 12, 17], ['Evening', 18, 21]].filter(x => hour <= x[2]).map(([n, a, b]) => hours(j, iso, Math.max(a, hour || 0), b, n)).filter(Boolean);
  const compass = d => d === null ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d/45) % 8];   // where the wind comes from
  const span = (lo, hi) => (lo === hi ? lo : lo < 0 ? `${lo} to ${hi}` : `${lo}–${hi}`) + '°';
  function brief(P) {                                      // the same for the whole day
    if (!P.length) return null; const wet = P.filter(x => x.mm >= .2), top = P.reduce((a, x) => x.wind > a.wind ? x : a);
    return {temp:span(Math.min(...P.map(x => x.lo)), Math.max(...P.map(x => x.hi))), mm:Math.round(P.reduce((s, x) => s + x.mm, 0)*10)/10, when:(P.some(x => x.snow) ? 'snow' : 'rain') + (wet.length && wet.length < P.length ? ', ' + wet.map(x => x.name.toLowerCase()).join(', ') : ''), wind:top.wind, dir:top.dir};
  }
  const pack = (c, r, n) => [['Hand luggage', [(r.shoe === 2 ? c.gear.fast : c.gear.shoe), 'Race shirt, shorts and socks', `${n} gels you know from long runs, plus 1 spare`, c.gear.watch + ' and charger', 'ID and QR code for the race number']],
    ['Race morning', ['Race number, pinned on', `${n} gels`, 'Watch fully charged', 'Anti-chafing cream', 'Old layer for the start', 'Dry clothes in the bag you hand in']]];
  return {course, spot, height, line, along, info, build, clock, weather, hours, parts, brief, compass, span, pack};
})();
if (typeof module !== 'undefined') module.exports = Race;
