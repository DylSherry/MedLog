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
  const c = { t: T, sent: [], to: [], fail: null, dir };
  const app = createApp({ dir, origins: [SITE], now: () => c.t, log: () => {}, makeKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }), send: async (s, body, item) => { if (c.fail) throw c.fail; c.to.push(`${item.kind} ${s.endpoint}`); c.sent.push(`${new Date(item.at).toISOString().slice(11, 16)} ${body}`); } });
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

test('a family member sees only the shared list, never backups or reminders', async () => {
  const s = await setup(), seal = (x) => ({ iv: 'i', data: x });
  assert.deepEqual((await s.call('PUT', '/share', { share: seal('L'), alerts: [] })).body, { off: true });
  const t = (await s.call('PUT', '/family', { on: true })).body.token, fam = (m, p, b) => s.call(m, p, b, t);
  assert.notEqual(t, s.app.token());
  await s.call('PUT', '/share', { share: seal('LIST'), alerts: [] });
  assert.deepEqual((await fam('GET', '/share')).body, { key: 'pub', share: seal('LIST'), bought: [], alerts: false });
  for (const [m, p, b] of [['GET', '/backups'], ['GET', '/status'], ['PUT', '/backups', locked], ['PUT', '/reminders', { sub: null, items: [] }], ['PUT', '/family', { on: true }], ['PUT', '/share', { share: seal('x'), alerts: [] }], ['GET', '/bought']]) assert.equal((await fam(m, p, b)).code, 404, `${m} ${p}`);
  // bought items reach the owner once, and go when handled
  await fam('PUT', '/bought', { id: 'b1', ...seal('IRON') }); await fam('PUT', '/bought', { id: 'b1', ...seal('IRON') });
  assert.deepEqual((await s.call('GET', '/bought')).body, { bought: [{ id: 'b1', ...seal('IRON') }], joined: true });
  await s.call('PUT', '/bought/remove', { ids: ['b1'] }); assert.equal((await fam('GET', '/share')).body.bought.length, 0);
  // turning sharing off ends access at once and deletes the list; a new code doesn't revive the old one
  await s.call('PUT', '/family', { on: false }); assert.equal((await fam('GET', '/share')).code, 401);
  assert.doesNotMatch(fs.readFileSync(path.join(s.dir, 'state.json'), 'utf8'), /LIST/);
  await s.call('PUT', '/family', { on: true }); assert.equal((await fam('GET', '/share')).code, 401);
});

test('buying alerts go only to the family phone, once, and dose reminders only to hers', async () => {
  const s = await setup(), t = (await s.call('PUT', '/family', { on: true })).body.token;
  s.app.state(); await s.call('PUT', '/reminders', { sub: sub(1), items: [dose(1)] });
  await s.call('PUT', '/alerts', { sub: sub(2) }, t);
  const share = { share: { iv: 'i', data: 'd' }, alerts: [T + 60_000] };
  await s.call('PUT', '/share', share); s.t += 60_000; await s.app.tick(); await s.call('PUT', '/share', share); await s.app.tick();
  assert.deepEqual(s.sent.sort(), ['05:01 Something needs buying this week. Open MedLog.', '05:01 Time for your 08:00 meds']);
  assert.deepEqual(s.to.sort(), ['buy https://web.push.apple.com/abc2', 'dose https://web.push.apple.com/abc1']);
  s.fail = { statusCode: 410 }; await s.call('PUT', '/share', { ...share, alerts: [s.t + 1000] }); s.t += 2000; await s.app.tick(); s.fail = null;
  assert.equal(s.app.state().family.sub, null); assert.ok(s.app.state().sub, 'her own phone is not affected');
});

test('data from before family sharing still loads', async () => {
  const a = await setup(); await a.call('PUT', '/reminders', { sub: sub(), items: [dose(1)] });
  assert.equal('family' in JSON.parse(fs.readFileSync(path.join(a.dir, 'state.json'), 'utf8')), false);
  const b = await setup(a.dir); b.t += 60_000; await b.app.tick(); assert.equal(b.sent.length, 1);
});

test('the connection code holds the address and secret', () => {
  assert.deepEqual(JSON.parse(Buffer.from(makeCode('https://pi.x.ts.net:8443/', 'tok').split('.')[1], 'base64url')), { u: 'https://pi.x.ts.net:8443', t: 'tok' });
});
