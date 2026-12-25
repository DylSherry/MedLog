// Sends reminders and stores locked backups for one person.
// It knows reminder times, but no medication names, and can't open the backups or the family list it stores.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const MIN = 60_000, HOUR = 60 * MIN;
const LATE = HOUR; // after a power cut, a reminder up to an hour late still helps; older ones are dropped
const KEEP = 26; // backups kept, at most one a day: about half a year of weekly ones
const MAX_BACKUP = 20 * 1024 * 1024;
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

const hash = (s) => createHash('sha256').update(s).digest();
const itemKey = (i) => `${i.kind}:${i.at}`;

export function text(item) {
  if (item.kind === 'stock') return 'Something is running low. Open MedLog to see what to refill.';
  if (item.kind === 'buy') return 'Something needs buying this week. Open MedLog.';
  if (item.kind === 'test') return 'Reminders are working.';
  return `Time for your ${item.label} meds`;
}

export function createApp({ dir, origins, send, makeKeys, now = Date.now, log = console.log }) {
  const file = path.join(dir, 'state.json'), backups = path.join(dir, 'backups');
  fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
  let state;
  if (fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file, 'utf8'));
  else state = { token: randomBytes(32).toString('base64url'), vapid: makeKeys(), sub: null, dead: null, items: [], done: {} };
  const save = () => {
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file); // a power cut leaves the old file or the new one, never half
  };
  save();

  /* ----- reminders ----- */
  const busy = new Set();
  // Two phones can get reminders: hers (kept at the top of the state) and, if she shares, a family member's.
  const phones = () => [state, state.family].filter(Boolean);
  async function push(who, item) {
    const sub = who.sub;
    if (!sub) return 'none';
    try {
      await send(sub, text(item), item, state.vapid);
      return 'sent';
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        if (who.sub === sub) { who.dead = sub.endpoint; who.sub = null; save(); }
        log('A phone no longer accepts reminders. Opening MedLog on it should fix this.');
        return 'gone';
      }
      log(`A reminder couldn't be sent (${e?.statusCode ?? e?.code ?? 'no answer'}).`);
      return 'retry';
    }
  }
  async function tick() {
    await Promise.all(phones().map(tickOne));
  }
  async function tickOne(who) {
    const t = now(), mark = (i) => (who === state ? '' : 'family ') + itemKey(i);
    const due = who.items.filter((i) => i.at <= t && !busy.has(mark(i)));
    await Promise.all(due.map(async (i) => {
      const k = itemKey(i);
      if (t - i.at <= LATE) {
        busy.add(mark(i));
        const r = await push(who, i);
        busy.delete(mark(i));
        if (r === 'retry') return; // tried again on the next tick, until it's an hour late
      }
      who.done[k] = i.at; // each reminder goes out once, even if the phone lists it again
      who.items = who.items.filter((x) => itemKey(x) !== k);
      for (const [old, at] of Object.entries(who.done)) if (at < t - 48 * HOUR) delete who.done[old];
      save();
    }));
  }

  /* ----- backups ----- */
  const list = () => fs.readdirSync(backups).filter((f) => /^\d{13}\.json$/.test(f)).sort().reverse();
  const day = (f) => new Date(+f.slice(0, 13)).toISOString().slice(0, 10);
  function prune() {
    const seen = new Set();
    for (const f of list()) { if (seen.has(day(f)) || seen.size >= KEEP) fs.unlinkSync(path.join(backups, f)); else seen.add(day(f)); }
  }

  /* ----- requests ----- */
  let fails = [];
  /** Who is asking: 'owner' can do everything, 'family' only what familyRoute allows. */
  const roleOf = (req) => {
    const m = /^Bearer (\S{20,200})$/.exec(req.headers.authorization ?? '');
    if (!m) return null;
    if (timingSafeEqual(hash(m[1]), hash(state.token))) return 'owner';
    return state.family && timingSafeEqual(hash(m[1]), hash(state.family.token)) ? 'family' : null;
  };
  const body = (req, max) => new Promise((ok, no) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { no(Object.assign(new Error('Too big'), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { no(Object.assign(new Error('Not valid'), { status: 400 })); } });
    req.on('error', no);
  });
  const bad = () => Object.assign(new Error('Not valid'), { status: 400 });
  const str = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;

  function readSub(s) {
    if (s === null) return null;
    let u;
    try { u = new URL(s.endpoint); } catch { throw bad(); }
    if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname) || !str(s.endpoint, 2000) || !str(s.keys?.p256dh, 200) || !str(s.keys?.auth, 100)) throw bad();
    return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
  }
  function readItems(a) {
    if (!Array.isArray(a) || a.length > 3000) throw bad();
    return a.map((i) => {
      if (!Number.isSafeInteger(i?.at) || !['dose', 'stock'].includes(i.kind) || (i.kind === 'dose' && !/^\d\d:\d\d$/.test(i.label))) throw bad();
      return i.kind === 'dose' ? { at: i.at, kind: 'dose', label: i.label } : { at: i.at, kind: 'stock' };
    });
  }

  /* ----- family view: a locked list this server can't read, and what has been bought ----- */
  const sealed = (x) => { if (!str(x?.iv, 64) || !str(x?.data, 300_000)) throw bad(); return { iv: x.iv, data: x.data }; };
  const ids = (a) => { if (!Array.isArray(a) || a.length > 200 || !a.every((x) => str(x, 64))) throw bad(); return a; };
  const removeBought = async (req) => { const gone = ids((await body(req, 32 * 1024)).ids); state.family.bought = state.family.bought.filter((b) => !gone.includes(b.id)); save(); return { ok: true }; };

  async function familyRoute(req, p) {
    const m = req.method, f = state.family;
    if (m === 'GET' && p === '/share') {
      if (!f.joined) { f.joined = true; save(); }
      return { key: state.vapid.publicKey, share: f.share, bought: f.bought, alerts: !!f.sub };
    }
    if (m === 'PUT' && p === '/alerts') {
      const sub = readSub((await body(req, 16 * 1024)).sub);
      if (state.family !== f) throw Object.assign(new Error('Not allowed'), { status: 401 });
      if (sub && sub.endpoint === f.dead) return { alerts: false, renew: true };
      f.sub = sub; save();
      return { alerts: !!sub };
    }
    if (m === 'PUT' && p === '/bought') {
      const b = await body(req, 32 * 1024), x = { id: ids([b.id])[0], ...sealed(b) };
      if (state.family !== f) throw Object.assign(new Error('Not allowed'), { status: 401 });
      if (!f.bought.some((o) => o.id === x.id)) { if (f.bought.length >= 100) throw bad(); f.bought.push(x); save(); }
      return { ok: true };
    }
    if (m === 'PUT' && p === '/bought/remove') return removeBought(req);
    if (m === 'POST' && p === '/test') { setTimeout(() => push(f, { kind: 'test', at: now() }), 5000).unref?.(); return { ok: !!f.sub }; }
    throw Object.assign(new Error('Not found'), { status: 404 });
  }
  async function ownerFamily(req, p) {
    const m = req.method;
    if (m === 'PUT' && p === '/family') {
      // Starting again always makes a new key, so an old code stops working at once.
      state.family = (await body(req, 1024)).on === true ? { token: randomBytes(32).toString('base64url'), share: null, bought: [], joined: false, sub: null, dead: null, items: [], done: {} } : null;
      save();
      return { token: state.family?.token ?? null };
    }
    const f = state.family;
    if (!f) return { off: true };
    if (m === 'PUT' && p === '/share') {
      const b = await body(req, 400 * 1024), share = sealed(b.share), t = now();
      if (!Array.isArray(b.alerts) || b.alerts.length > 500 || !b.alerts.every(Number.isSafeInteger)) throw bad();
      f.share = share;
      const items = b.alerts.map((at) => ({ at, kind: 'buy' })), waiting = f.items.filter((i) => i.at <= t && t - i.at <= 30_000);
      f.items = [...new Map([...waiting, ...items.filter((i) => i.at > t - 30_000)].filter((i) => !(itemKey(i) in f.done)).map((i) => [itemKey(i), i])).values()].sort((a, c) => a.at - c.at);
      save();
      return { bought: f.bought, joined: f.joined };
    }
    if (m === 'GET' && p === '/bought') return { bought: f.bought, joined: f.joined };
    if (m === 'PUT' && p === '/bought/remove') return removeBought(req);
    throw Object.assign(new Error('Not found'), { status: 404 });
  }

  async function route(req, p) {
    const m = req.method;
    if (['/family', '/share', '/bought', '/bought/remove'].includes(p)) return ownerFamily(req, p);
    if (m === 'GET' && p === '/status') return { key: state.vapid.publicKey, reminders: !!state.sub, backups: list().length };
    if (m === 'PUT' && p === '/reminders') {
      const b = await body(req, 512 * 1024), sub = readSub(b.sub), items = readItems(b.items), t = now();
      if (sub && sub.endpoint === state.dead) return { reminders: false, renew: true };
      state.sub = sub;
      // Reminders due right now but not sent yet stay, so syncing can't swallow one.
      const waiting = sub ? state.items.filter((i) => i.at <= t && (busy.has(itemKey(i)) || t - i.at <= 30_000)) : [];
      const all = new Map([...waiting, ...items.filter((i) => i.at > t - 30_000)].filter((i) => !(itemKey(i) in state.done)).map((i) => [itemKey(i), i]));
      state.items = sub ? [...all.values()].sort((a, b) => a.at - b.at) : [];
      save();
      return { reminders: !!sub, next: state.items[0]?.at ?? null, count: state.items.length };
    }
    if (m === 'POST' && p === '/test') { setTimeout(() => push(state, { kind: 'test', at: now() }), 5000).unref?.(); return { ok: !!state.sub }; }
    if (m === 'PUT' && p === '/backups') {
      const b = await body(req, MAX_BACKUP);
      // Only locked files are accepted, so readable health data can't end up here by mistake.
      if (b.app !== 'medlog-locked' || !str(b.data, MAX_BACKUP) || !str(b.iv, 64) || !str(b.salt, 64) || !Number.isInteger(b.rounds)) throw bad();
      const id = `${now()}.json`, to = path.join(backups, id);
      fs.writeFileSync(`${to}.tmp`, JSON.stringify({ app: b.app, v: b.v, rounds: b.rounds, salt: b.salt, iv: b.iv, data: b.data }), { mode: 0o600 });
      fs.renameSync(`${to}.tmp`, to);
      prune();
      log('Backup saved.');
      return { id: id.slice(0, 13) };
    }
    if (m === 'GET' && p === '/backups') return { backups: list().map((f) => ({ id: f.slice(0, 13), at: +f.slice(0, 13), size: fs.statSync(path.join(backups, f)).size })) };
    const one = /^\/backups\/(\d{13})$/.exec(p);
    if (m === 'GET' && one) {
      const f = path.join(backups, `${one[1]}.json`);
      if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
    }
    throw Object.assign(new Error('Not found'), { status: 404 });
  }

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin, head = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
    if (origin && origins.includes(origin)) Object.assign(head, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST', 'Access-Control-Max-Age': '86400' });
    const reply = (code, o) => { if (!res.headersSent && !res.destroyed) { res.writeHead(code, head); res.end(o === undefined ? undefined : JSON.stringify(o)); } };
    const p = (req.url ?? '/').split('?')[0];
    if (req.method === 'OPTIONS') return reply(204);
    if (req.method === 'GET' && p === '/health') return reply(200, { ok: true });
    const role = roleOf(req);
    if (!role) {
      const t = now();
      fails = fails.filter((x) => x > t - MIN);
      fails.push(t);
      return reply(fails.length > 30 ? 429 : 401, { error: 'Not allowed' });
    }
    try { reply(200, await (role === 'owner' ? route : familyRoute)(req, p)); } catch (e) {
      if (!e.status) log('Something went wrong:', e.message);
      reply(e.status ?? 500, { error: e.status ? e.message : 'Something went wrong' });
    }
  });
  server.requestTimeout = 60_000;
  return { server, tick, token: () => state.token, state: () => state, resetToken: () => { state.token = randomBytes(32).toString('base64url'); save(); } };
}

/** What gets pasted into the app: the address and the secret, in one line. */
export const makeCode = (url, token) => `medlog1.${Buffer.from(JSON.stringify({ u: url.replace(/\/+$/, ''), t: token })).toString('base64url')}`;
