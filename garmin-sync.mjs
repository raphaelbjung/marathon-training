// Automatic upload: copies new runs from Garmin into the training calendar. Started by .github/workflows/garmin.yml.
// Needs two repository secrets: GARMIN_KEY_A (the runner's Garmin Personal API key) and FIREBASE_KEY (a Firebase service account key).
// The logs of a public repository are public. So this prints fixed sentences only: never a run, a route, a date, a name or an answer from a server.
import { createRequire } from 'node:module';
import { createSign } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), P = require('./plan.js'), { Route, Pulse } = require('./rewards.js');

const GARMIN = 'https://personal.connectapi.garmin.com';
class Stop extends Error { constructor(text, bad) { super(text); this.bad = bad; } }   // bad: someone has to fix something, so the job turns red

// ---- Garmin
async function garmin(key) {
  const check = r => { if (r.ok) return r; throw r.status === 429 || r.status >= 500 ? new Stop('Garmin is busy. The next run of this job tries again.') : new Stop(`Garmin refused the request (code ${r.status}).`, true); };
  const r = await fetch(GARMIN + '/personalapitoken-service/personal-api/personal-api-key/token', { method:'POST', headers:{ accept:'*/*', authorization:'ApiKey ' + key } });
  if (r.status >= 400 && r.status < 500 && r.status !== 429) throw new Stop('Garmin doesn’t accept the key. It may have expired: create a new one and replace the secret.', true);
  let pass = (await check(r).text()).trim();
  if (/^[{"]/.test(pass)) { const j = JSON.parse(pass); pass = typeof j === 'string' ? j : j.access_token || j.accessToken || j.token; }
  return async path => check(await fetch(GARMIN + path, { headers:{ accept:'*/*', authorization:'Bearer ' + pass } }));
}
async function list(get, from) {                          // runs since that day, oldest first
  const all = [], end = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  for (let start = 0; start < 500; start += 50) {
    const r = await get(`/activitylist-service/activities/search/activities?start=${start}&limit=50&startDate=${from}&endDate=${end}`), j = r.status === 204 ? [] : await r.json();
    const l = Array.isArray(j) ? j : Object.values(j || {}).find(Array.isArray);
    if (!l) throw new Stop('Garmin’s activity list looks different than expected.', true);
    all.push(...l); if (l.length < 50) break;
  }
  return all.filter(a => /^\d+$/.test(a?.activityId) && /run/i.test(a.activityType?.typeKey || '') && /^\d{4}-\d\d-\d\d/.test(a.startTimeLocal || ''))
    .map(a => ({ gid:String(a.activityId), at:a.startTimeLocal, date:P.num(a.startTimeLocal.slice(0, 10)), km:a.distance/1000, sec:a.duration, hr:a.averageHR }))
    .sort((x, y) => x.at < y.at ? -1 : 1);
}
// ---- The route, from the watch's own FIT file inside a zip
export function unzip(b) {
  if (b.length > 12 && b.toString('latin1', 8, 12) === '.FIT') return b;
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return null;
  for (let i = 0, o = b.readUInt32LE(e + 16); i < b.readUInt16LE(e + 10); i++) {
    const n = b.readUInt16LE(o + 28), name = b.toString('utf8', o + 46, o + 46 + n), size = b.readUInt32LE(o + 20), at = b.readUInt32LE(o + 42), how = b.readUInt16LE(o + 10);
    if (/\.fit$/i.test(name)) { const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), part = b.subarray(s, s + size); return how ? inflateRawSync(part, { maxOutputLength:5e7 }) : part; }
    o += 46 + n + b.readUInt16LE(o + 30) + b.readUInt16LE(o + 32);
  }
  return null;
}
// All "record" messages (number 20): field 253 time, 0 latitude, 1 longitude, 5 distance in cm, 3 heart rate
export function records(f) {
  const out = []; let base = 0;
  while (base + 12 < f.length && f.toString('latin1', base + 8, base + 12) === '.FIT') {
    let i = base + f[base], clock = 0; const end = Math.min(f.length, i + f.readUInt32LE(base + 4)), defs = {};
    while (i < end) {
      const h = f[i++], short = h & 0x80, type = short ? h >> 5 & 3 : h & 15;
      if (!short && h & 0x40) {
        const big = f[i + 1] === 1, mesg = big ? f.readUInt16BE(i + 2) : f.readUInt16LE(i + 2), n = f[i + 4], fields = []; i += 5;
        for (let k = 0; k < n; k++, i += 3) fields.push([f[i], f[i + 1]]);
        if (h & 0x20) { const m = f[i++]; for (let k = 0; k < m; k++, i += 3) fields.push([-1, f[i + 1]]); }
        defs[type] = { big, mesg, fields };
      } else {
        const d = defs[type]; if (!d) throw new Error('fit'); const v = {};
        if (short) clock += (h & 31) - (clock & 31) + ((h & 31) < (clock & 31) ? 32 : 0);        // short time stamp: only the last 5 bits
        for (const [no, size] of d.fields) {
          if (size === 4 && (no === 253 || no === 5)) { const x = d.big ? f.readUInt32BE(i) : f.readUInt32LE(i); if (x !== 0xffffffff) v[no] = x; }
          else if (size === 4 && (no === 0 || no === 1)) { const x = d.big ? f.readInt32BE(i) : f.readInt32LE(i); if (x !== 0x7fffffff) v[no] = x*180/2**31; }
          else if (size === 1 && no === 3 && f[i] !== 255) v[3] = f[i];
          i += size;
        }
        if (v[253] !== undefined) clock = v[253];
        if (d.mesg === 20) out.push({ t:clock || NaN, d:v[5] === undefined ? NaN : v[5]/100, hr:v[3], la:v[0], lo:v[1] });
      }
    }
    base = end + 2;
  }
  return out;
}
export const points = f => records(f).filter(p => p.la !== undefined && p.lo !== undefined).map(p => [p.la, p.lo]);
async function detail(get, gid) {                         // {} for a file that can't be read: the run itself still counts
  const b = Buffer.from(await (await get('/download-service/files/activity/' + gid)).arrayBuffer());
  try { const f = unzip(b); return f ? { route:Route.shorten(points(f)), ...Pulse.sum(records(f)) } : { hb:'-', ks:'-' }; } catch { console.log('One run’s file could not be read. The run is saved without route and heart rate.'); return { hb:'-', ks:'-' }; }
}

// ---- Firestore, through its REST interface
const enc = v => v === null ? { nullValue:null } : typeof v === 'string' ? { stringValue:v } : typeof v === 'boolean' ? { booleanValue:v } : Number.isInteger(v) ? { integerValue:String(v) } : typeof v === 'number' ? { doubleValue:v }
  : Array.isArray(v) ? { arrayValue:{ values:v.map(enc) } } : { mapValue:{ fields:fields(v) } };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = v => 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? +v.doubleValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'mapValue' in v ? plain(v.mapValue.fields) : Object.values(v)[0];
const plain = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
async function store(json) {
  let k; try { k = JSON.parse(json); } catch {}
  if (!k?.private_key || !k.client_email || !k.project_id) throw new Stop('The secret FIREBASE_KEY isn’t a complete key file. Paste the whole file, from { to }.', true);
  const now = Math.floor(Date.now()/1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), aud = 'https://oauth2.googleapis.com/token';
  const body = b64({ alg:'RS256', typ:'JWT' }) + '.' + b64({ iss:k.client_email, scope:'https://www.googleapis.com/auth/datastore', aud, iat:now, exp:now + 600 });
  let sign; try { sign = createSign('RSA-SHA256').update(body).sign(k.private_key, 'base64url'); } catch { throw new Stop('The secret FIREBASE_KEY is damaged. Paste the whole file again.', true); }
  const t = await fetch(aud, { method:'POST', body:new URLSearchParams({ grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion:body + '.' + sign }) });
  if (!t.ok) throw t.status >= 500 ? new Stop('Google is busy. The next run of this job tries again.') : new Stop('Google doesn’t accept FIREBASE_KEY. Create a new key file and replace the secret.', true);
  const head = { authorization:'Bearer ' + (await t.json()).access_token, 'content-type':'application/json' }, base = `projects/${k.project_id}/databases/(default)/documents`, root = 'https://firestore.googleapis.com/v1/' + base;
  const ask = async (path, o = {}) => {
    const r = await fetch(root + path, { ...o, headers:head }); if (r.ok || r.status === 404 && !o.method) return r;
    const changed = r.status === 409 || /FAILED_PRECONDITION/.test(await r.text());                                        // edited on the page while this was working
    throw changed || r.status >= 500 || r.status === 429 ? new Stop('The database was busy. The next run of this job tries again.') : new Stop(`The database refused the request (code ${r.status}).`, true);
  };
  return {
    async get(path) { const r = await ask('/' + path); return r.status === 404 ? null : plain((await r.json()).fields); },
    async all(path) { const out = {}; let page = ''; do { const j = await (await ask(`/${path}?pageSize=300${page && '&pageToken=' + encodeURIComponent(page)}`)).json(); for (const d of j.documents || []) out[d.name.split('/').pop()] = { v:plain(d.fields), t:d.updateTime }; page = j.nextPageToken; } while (page); return out; },
    // Refuses to overwrite something that was changed on the page in the meantime
    set:(path, v, was) => ask(':commit', { method:'POST', body:JSON.stringify({ writes:[{ update:{ name:`${base}/${path}`, fields:fields(v) }, ...(was === undefined ? {} : { currentDocument:was ? { updateTime:was } : { exists:false } }) }] }) })
  };
}

// ---- One runner
const clean = v => Object.fromEntries(Object.entries(v).filter(([, x]) => ![null, '', false, undefined].includes(x)));
async function sync(who, key, db) {
  const d = new Date(), today = P.day(d.getFullYear(), d.getMonth() + 1, d.getDate()), cfg = P.settings(who, await db.get('people/' + who));
  const saved = await db.all(`people/${who}/runs`), logs = Object.fromEntries(Object.entries(saved).map(([id, x]) => [id, x.v]));
  // Runs handled before are remembered, so a run you delete in the app doesn't come back. The page itself can't see this list.
  const done = new Set((await db.get('sync/' + who))?.done || []), from = P.build(cfg, logs, today).from - 7, get = await garmin(key);
  const all = (await list(get, P.iso(from))).filter(x => x.date >= from && x.date <= today), found = all.filter(x => !done.has(x.gid));
  // Runs saved before the app kept heart rate or the pace of each kilometre: add them once
  for (const x of all.filter(x => done.has(x.gid)).slice(-40)) {
    const day = P.iso(x.date), id = Object.keys(logs).find(k => logs[k].src === 'garmin' && !(logs[k].hb && logs[k].ks) && P.same(logs[k], day, Math.round(x.km*100)/100, Math.round(x.sec), `${day}-${Math.round(x.sec)}`));
    if (id) { const { route, ...heart } = await detail(get, x.gid), v = clean({ ...logs[id], ...heart, route:logs[id].route || route }); await db.set(`people/${who}/runs/${id}`, v, saved[id].t); logs[id] = v; }
  }
  for (const x of found) {
    if (P.isRun(x) && P.place(P.build(cfg, logs, today), logs, x)) {
      const { id, log } = P.place(P.build(cfg, logs, today), logs, { ...x, ...await detail(get, x.gid) }), v = clean({ ...logs[id], ...log });
      await db.set(`people/${who}/runs/${id}`, v, saved[id]?.t || null); logs[id] = v;
    }
    else if (P.isRun(x)) {                                // typed in by hand before: keep that entry and add the route
      const day = P.iso(x.date), typed = Object.keys(logs).find(id => logs[id].date === day && !logs[id].src && P.same(logs[id], day, x.km, x.sec, ''));
      const more = typed && clean(await detail(get, x.gid));
      if (more) { const v = { ...logs[typed], ...more, src:'garmin' }; await db.set(`people/${who}/runs/${typed}`, v, saved[typed].t); logs[typed] = v; }
    }
    done.add(x.gid); await db.set('sync/' + who, { done:[...done].slice(-400) });
  }
}
export async function main(env = process.env) {
  const jobs = ['a', 'b'].map(w => [w, (env['GARMIN_KEY_' + w.toUpperCase()] || '').trim()]).filter(j => j[1]);
  if (!jobs.length) throw new Stop('The secret GARMIN_KEY_A is missing.', true);
  if (!(env.FIREBASE_KEY || '').trim()) throw new Stop('The secret FIREBASE_KEY is missing.', true);
  const db = await store(env.FIREBASE_KEY);
  // One runner's trouble, such as an expired key, must not hold up the other
  const failed = [];
  for (const [who, key] of jobs) try { await sync(who, key, db); } catch (e) { failed.push([who, e]); }
  if (!failed.length) return console.log('Done. The calendar is up to date.');
  if (jobs.length > 1) for (const [who] of failed) console.log(`Runner ${who.toUpperCase()} was not updated. The reason is below.`);
  if (failed.length < jobs.length) console.log('The other runner is up to date.');
  if (failed.length > 1) say(failed[0][1]);
  throw failed.at(-1)[1];
}
function say(e) {
  console.log(e instanceof Stop ? e.message : e instanceof TypeError && e.message === 'fetch failed' ? 'No connection. The next run of this job tries again.' : `Something unexpected went wrong (${e.name}).`);
  if (!(e instanceof Stop) ? e.message !== 'fetch failed' : e.bad) process.exitCode = 1;
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main().catch(say);
