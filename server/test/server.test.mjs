import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { createApp, makeCode } from '../server.mjs';

const T = Date.UTC(2026, 11, 25, 5, 0), SITE = 'https://dylsherry.github.io';
const sub = (n = 1) => ({ endpoint: `https://web.push.apple.com/abc${n}`, keys: { p256dh: 'p', auth: 'a' } });
const locked = { app: 'medlog-locked', v: 1, rounds: 1, salt: 's', iv: 'i', data: 'xxxx' };
const open = [];
afterEach(() => open.splice(0).forEach((s) => s.close()));

async function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medlog-'))) {
  const c = { t: T, sent: [], fail: null, dir };
  const app = createApp({ dir, origins: [SITE], now: () => c.t, log: () => {}, makeKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }), send: async (s, body, item) => { if (c.fail) throw c.fail; c.sent.push(`${new Date(item.at).toISOString().slice(11, 16)} ${body}`); } });
  await new Promise((r) => app.server.listen(0, r)); open.push(app.server);
  const call = async (method, p, body, token = app.token(), origin = SITE) => { const r = await fetch(`http://127.0.0.1:${app.server.address().port}${p}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), Origin: origin }, body: body && JSON.stringify(body) }); return { code: r.status, cors: r.headers.get('access-control-allow-origin'), body: await r.json().catch(() => null) }; };
  return Object.assign(c, { app, call });
}
const dose = (min, label = '08:00') => ({ at: T + min * 60_000, kind: 'dose', label });

test('refuses anyone without the secret, and other websites', async () => {
  const s = await setup();
  for (const t of ['', 'x'.repeat(43)]) assert.equal((await s.call('GET', '/backups', null, t)).code, 401);
  assert.equal((await s.call('GET', '/status', null, undefined, 'https://evil.example')).cors, null);
  assert.equal((await s.call('GET', '/status')).cors, SITE);
  for (let i = 0; i < 40; i++) await s.call('GET', '/status', null, 'y'.repeat(43));
  assert.equal((await s.call('GET', '/status', null, 'y'.repeat(43))).code, 429);
  assert.equal((await s.call('GET', '/status')).code, 200); // guessing never locks the phone out
});

test('sends each reminder once, on time', async () => {
  const s = await setup();
  await s.call('PUT', '/reminders', { sub: sub(), items: [dose(1), dose(60, '09:00')] });
  await s.app.tick(); assert.equal(s.sent.length, 0);
  s.t += 60_000; await s.app.tick(); await s.app.tick();
  assert.deepEqual(s.sent, ['05:01 Time for your 08:00 meds']);
  await s.call('PUT', '/reminders', { sub: sub(), items: [dose(1), dose(60, '09:00')] }); await s.app.tick();
  assert.equal(s.sent.length, 1);
});

test('syncing at the exact minute does not swallow a reminder', async () => {
  const s = await setup();
  await s.call('PUT', '/reminders', { sub: sub(), items: [dose(1)] });
  s.t += 62_000; await s.call('PUT', '/reminders', { sub: sub(), items: [] });
  await s.app.tick(); assert.equal(s.sent.length, 1);
});

test('drops a reminder when the dose is already marked', async () => {
  const s = await setup();
  await s.call('PUT', '/reminders', { sub: sub(), items: [dose(10)] });
  await s.call('PUT', '/reminders', { sub: sub(), items: [] });
  s.t += 11 * 60_000; await s.app.tick(); assert.equal(s.sent.length, 0);
});

test('survives a restart: sends slightly late ones, skips old ones', async () => {
  const a = await setup();
  await a.call('PUT', '/reminders', { sub: sub(), items: [dose(1, '07:01'), dose(100, '08:40')] });
  const b = await setup(a.dir); assert.equal(b.app.token(), a.app.token());
  b.t = T + 120 * 60_000; await b.app.tick(); await b.app.tick();
  assert.deepEqual(b.sent.map((x) => x.slice(6)), ['Time for your 08:40 meds']);
});

test('tries again when the internet is down, without sending twice', async () => {
  const s = await setup();
  await s.call('PUT', '/reminders', { sub: sub(), items: [dose(1)] });
  s.t += 60_000; s.fail = { code: 'ENOTFOUND' }; await s.app.tick(); s.fail = null;
  await s.app.tick(); await s.app.tick(); assert.equal(s.sent.length, 1);
});

test('asks the phone to renew when its subscription has ended', async () => {
  const s = await setup();
  await s.call('PUT', '/reminders', { sub: sub(), items: [dose(1)] });
  s.t += 60_000; s.fail = { statusCode: 410 }; await s.app.tick(); s.fail = null;
  assert.equal((await s.call('GET', '/status')).body.reminders, false);
  assert.equal((await s.call('PUT', '/reminders', { sub: sub(), items: [] })).body.renew, true);
  assert.equal((await s.call('PUT', '/reminders', { sub: sub(2), items: [dose(60)] })).body.reminders, true);
});

test('only accepts real push services and sensible items', async () => {
  const s = await setup();
  for (const e of ['http://web.push.apple.com/a', 'https://192.168.0.1/x', 'https://push.apple.com.evil.example/', 'nope']) assert.equal((await s.call('PUT', '/reminders', { sub: { ...sub(), endpoint: e }, items: [] })).code, 400, e);
  assert.equal((await s.call('PUT', '/reminders', { sub: sub(), items: [{ at: T, kind: 'dose', label: 'Iron tablets' }] })).code, 400);
});

test('stores locked backups, refuses readable ones, and keeps 26 days', async () => {
  const s = await setup();
  assert.equal((await s.call('PUT', '/backups', { app: 'medlog', data: {} })).code, 400);
  for (let i = 0; i < 30; i++) { await s.call('PUT', '/backups', { ...locked, data: `n${i}`, secret: 'extra' }); s.t += 1000; await s.call('PUT', '/backups', { ...locked, data: `m${i}` }); s.t += 7 * 864e5; }
  const l = (await s.call('GET', '/backups')).body.backups; assert.equal(l.length, 26);
  assert.deepEqual((await s.call('GET', `/backups/${l[0].id}`)).body, { ...locked, data: 'm29' });
  assert.equal((await s.call('GET', '/backups/..%2f..%2fstate')).code, 404);
});

test('the connection code holds the address and secret', () => {
  assert.deepEqual(JSON.parse(Buffer.from(makeCode('https://pi.x.ts.net:8443/', 'tok').split('.')[1], 'base64url')), { u: 'https://pi.x.ts.net:8443', t: 'tok' });
});
