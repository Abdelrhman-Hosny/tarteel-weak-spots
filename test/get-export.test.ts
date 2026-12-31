// Runs the export script against a stand-in for Tarteel's website, in a hidden Chrome. Skipped where Chrome is not installed.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sampleZip } from './sample.ts';

const page = (body: string) => `<!doctype html><title>t</title>${body}`;
test('signs in by hand, asks for Quran engagement only, downloads and imports', async (t) => {
  let isSignedIn = false, asked: string[] | null = null, checks = 0;
  const site = createServer((req, res) => {
    const path = req.url!;
    if (path.startsWith('/ask?')) { asked = path.slice(5).split(',').filter(Boolean); return res.end(); }
    if (path === '/export.zip') return res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="e.zip"' }).end(sampleZip());
    res.setHeader('Content-Type', 'text/html');
    if (path === '/export-data' && !isSignedIn) return res.writeHead(302, { Location: '/login?redirectUrl=%2Faccount' }).end();
    if (path.startsWith('/login')) { setTimeout(() => { isSignedIn = true; }, 500); return res.end(page('<script>setTimeout(() => location.href = "/account", 1000)</script>Sign in')); }
    if (path === '/account') return res.end(page('Your account'));
    const status = asked ? (++checks < 2 ? '<p>Export in progress</p>' : '<p>Ready</p><button onclick="location.href=\'/export.zip\'">Download</button>') : '';
    res.end(page(`<button onclick="document.querySelector('form').hidden = false">Request new export</button>${status}
      <form hidden onsubmit="return false">${['ACCOUNT_INFORMATION', 'QURAN_ENGAGEMENT', 'AUDIO'].map((k) => `<button id="export-category-${k}" role="checkbox" aria-checked="true" onclick="this.setAttribute('aria-checked', String(this.getAttribute('aria-checked') !== 'true'))">${k}</button>`).join('')}
      <button onclick="fetch('/ask?' + [...document.querySelectorAll('[aria-checked=true]')].map((b) => b.id.slice(16))).then(() => location.reload())">Request export</button></form>`));
  });
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
  t.after(() => { site.closeAllConnections(); site.close(); });
  const child = spawn(process.execPath, [fileURLToPath(new URL('../engine/get-export.ts', import.meta.url)), '--minutes', '0.5'], { env: { ...process.env, TARTEEL_SITE: `http://127.0.0.1:${(site.address() as AddressInfo).port}`, TARTEEL_HEADLESS: '1' } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  await new Promise((r) => child.on('close', r));
  if (out.includes('Chrome or Edge is needed')) return t.skip('no Chrome or Edge');
  assert.match(out, /SIGN IN/);
  assert.deepEqual(asked, ['QURAN_ENGAGEMENT'], out);
  assert.match(out, /DONE: /, out);
  assert.ok(existsSync(`${process.env.TARTEEL_DATA_DIR}/tarteel.json`));
  assert.ok(!readdirSync(process.env.TARTEEL_DATA_DIR!).includes('export.zip'), 'the full export is deleted after import');
});
