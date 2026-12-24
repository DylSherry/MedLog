import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import * as webpush from 'web-push';

const main = new URL('../main.mjs', import.meta.url).pathname;

test('the real program starts, prints a code and stops cleanly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medlog-')), env = { ...process.env, DATA_DIR: dir };
  const p = spawn(process.execPath, [main], { env });
  await new Promise((ok, no) => { p.stdout.on('data', (d) => /running/.test(d) && ok()); p.stderr.on('data', (d) => no(new Error(String(d)))); });
  assert.equal((await fetch('http://127.0.0.1:8787/health')).status, 200);
  const code = execFileSync(process.execPath, [main, 'code', 'https://mypi.tail1.ts.net:8443'], { env }).toString().trim();
  const { t } = JSON.parse(Buffer.from(code.split('.')[1], 'base64url'));
  const r = await fetch('http://127.0.0.1:8787/status', { headers: { Authorization: `Bearer ${t}` } });
  assert.equal(Buffer.from((await r.json()).key, 'base64url').length, 65);
  assert.equal(fs.statSync(path.join(dir, 'state.json')).mode & 0o077, 0);
  p.kill('SIGTERM');
  assert.equal(await new Promise((ok) => p.on('exit', ok)), 0);
});

test('the notification library accepts what we send', () => {
  const e = crypto.createECDH('prime256v1'), v = webpush.generateVAPIDKeys();
  e.generateKeys();
  const r = webpush.generateRequestDetails({ endpoint: 'https://web.push.apple.com/x', keys: { p256dh: e.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }, '{}', { TTL: 60, urgency: 'high', vapidDetails: { subject: 'https://dylsherry.github.io/MedLog/', ...v } });
  assert.equal(r.headers['Content-Encoding'], 'aes128gcm');
});
