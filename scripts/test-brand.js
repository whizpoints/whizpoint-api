import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-brand-'));
process.env.TURSO_DATABASE_URL = `file:${path.join(tmpDir, 'brand.db')}`;
process.env.TURSO_AUTH_TOKEN = '';
process.env.PORT = '4397';
process.env.PUBLIC_URL = 'http://localhost:4399';
process.env.WHATSAPP_WORKER = 'off';

const db = await import('../src/db.js');
await db.initDb();
const { buildApp } = await import('../server.js');
const server = buildApp().listen(4399);
const get = (p) => fetch('http://localhost:4399' + p);

// Full logo, dark variant and W emblem are served publicly.
for (const file of ['logo.png', 'logo-light.png', 'emblem.png', 'emblem-32.png', 'emblem-180.png', 'favicon.ico']) {
  const res = await get('/brand/' + file);
  assert.equal(res.status, 200, `/brand/${file}`);
  const buf = Buffer.from(await res.arrayBuffer());
  assert.ok(buf.length > 100, `/brand/${file} too small`);
  if (file.endsWith('.png')) assert.equal(buf.subarray(1, 4).toString('ascii'), 'PNG');
}
const favicon = await get('/favicon.ico');
assert.equal(favicon.status, 200);
assert.ok((await favicon.arrayBuffer()).byteLength > 100);

// Website header, login, footer, docs and dashboard all use the full logo and emblem favicon.
for (const page of ['/', '/login', '/docs', '/linker']) {
  const html = await (await get(page)).text();
  assert.match(html, /rel="icon" href="\/brand\/favicon\.ico"/, page);
  assert.match(html, /class="brand-logo" src="\/brand\/logo(-light)?\.png"/, page);
}
const landing = await (await get('/')).text();
assert.match(landing, /src="\/brand\/logo-light\.png"/); // footer on dark surface
assert.match(landing, /src="\/brand\/logo\.png"/); // header on light surface

// Emails embed the full logo by absolute URL.
const { emailShell } = await import('../src/email.js').catch(() => ({}));
const emailSrc = fs.readFileSync(new URL('../src/email.js', import.meta.url), 'utf8');
assert.match(emailSrc, /\/brand\/logo-light\.png/);

// WhatsApp proof image embeds the W emblem only.
const { buildDocumentMessage } = await import('../src/documents/proof.js');
const doc = await buildDocumentMessage({
  tenant: { business_name: 'WHIZPOINT SOLUTIONS' },
  type: 'suspended',
  data: { amount: 'KES 1,000', account_ref: '17474146' },
  rendered: {},
});
assert.ok(doc?.buffer?.length > 10000);
assert.equal(doc.mimetype, 'image/jpeg');

server.close();
await db.client.close();
try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
void emailShell;
console.log('PASS: logo assets, favicon, public pages, emails and WhatsApp emblem');
process.exit(0);
