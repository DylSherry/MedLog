import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import { createApp, makeCode } from './server.mjs';

const dir = process.env.DATA_DIR ?? '/data', SITE = 'https://dylsherry.github.io', APP = `${SITE}/MedLog/`;
const [cmd, url] = process.argv.slice(2);

if (cmd === 'code') {
  // Prints the connection code. Treat it like a password.
  if (!/^https:\/\/[a-z0-9.-]+\.ts\.net(:\d+)?\/?$/i.test(url ?? '')) { console.error('Add your Funnel address, for example: code https://mypi.tail1234.ts.net:8443'); process.exit(1); }
  console.log(`\n${makeCode(url, JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).token)}\n`);
  process.exit(0);
}

const send = (sub, body, item, vapid) => webpush.sendNotification(sub, JSON.stringify({
  // Newer iPhones show this by themselves; other browsers use the app's push.js.
  web_push: 8030, notification: { title: 'MedLog', body, navigate: `${APP}#${item.kind}`, tag: `${item.kind}-${item.at}`, lang: 'en' },
}), { TTL: 4 * 3600, urgency: 'high', timeout: 15_000, vapidDetails: { subject: APP, publicKey: vapid.publicKey, privateKey: vapid.privateKey } });

const app = createApp({ dir, origins: [SITE], send, makeKeys: () => webpush.generateVAPIDKeys() });
app.server.listen(8787, () => console.log('MedLog server is running.'));
const timer = setInterval(() => app.tick().catch((e) => console.log('Something went wrong:', e.message)), 5000);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { clearInterval(timer); app.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
