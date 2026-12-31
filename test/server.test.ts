import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sampleZip } from './sample.ts';

const { loadImported, updateState } = await import('../engine/store.ts'), { importZip } = await import('../engine/import.ts'), { currentSpots } = await import('../engine/cards.ts');
const PORT = 4391, URL_ = `http://localhost:${PORT}`;
const server = spawn(process.execPath, [fileURLToPath(new URL('../engine/server.ts', import.meta.url)), '--port', String(PORT), '--no-open'], { env: process.env });
before(() => new Promise<void>((r) => server.stdout.on('data', () => r())));
after(() => { server.kill(); });
const send = (method: string, path: string, body?: unknown, headers = {}) => fetch(URL_ + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
const state = async () => (await send('GET', '/api/state')).json();

// Tests never reach the internet: the cards simply get no meaning.
const OFFLINE = 'data:text/javascript,globalThis.fetch=async()=>{throw new Error("offline")}';
const run = (script: string, ...args: string[]) => spawnSync(process.execPath, ['--import', OFFLINE, fileURLToPath(new URL(`../engine/${script}`, import.meta.url)), ...args], { env: process.env });
test('from the file to the Anki deck, and then forgotten', async () => {
  assert.deepEqual((await state()).cards, []);
  importZip(sampleZip());
  // The agent finds the spots and drafts the cards; the page only shows them.
  assert.match(run('analyze.ts').stdout.toString(), /by surah: Al-An'am \(6\) 1\n/);
  assert.equal(run('cards.ts', 'pick').status, 1);
  assert.equal(run('cards.ts', 'pick', currentSpots()[0].id).status, 0);
  assert.equal((await state()).areCardsReady, false);
  const { cards: [card] } = await state();
  assert.equal((await send('GET', '/weak-spots.apkg')).status, 404);
  // Without a review: undecided cards are kept, and a dropped one stays dropped.
  const keepAll = () => assert.equal(run('cards.ts', 'keep').status, 0);
  assert.equal((await send('PUT', `/api/verdicts/${card.id}`, { verdict: 'drop', hash: card.hash })).status, 200);
  keepAll();
  assert.equal((await state()).cards[0].verdict.verdict, 'drop');
  assert.equal((await send('PUT', `/api/verdicts/${card.id}`, { hash: card.hash })).status, 200);
  keepAll();
  assert.equal((await state()).cards[0].verdict.verdict, 'keep');
  assert.equal((await send('GET', '/weak-spots.apkg')).status, 200);
  assert.equal((await send('PUT', `/api/verdicts/${card.id}`, { hash: card.hash })).status, 200);
  assert.equal((await send('PUT', `/api/verdicts/${card.id}`, { verdict: 'keep', hash: 'old' })).status, 409);
  assert.equal((await send('PUT', `/api/verdicts/${card.id}`, { verdict: 'keep', hash: card.hash })).status, 200);
  assert.equal((await send('GET', '/weak-spots.apkg')).status, 200);
  assert.equal((await state()).cards[0].isInAnki, false);
  updateState((s) => { s.inAnki[card.id] = card.hash; });
  assert.equal((await state()).cards[0].isInAnki, true, 'the page stops offering the file');
  assert.match(run('analyze.ts').stdout.toString(), /by surah: none/, 'a spot with a fresh card is not offered again');
  for (const name of ['section-2.142-252.json', 'section-2.142-252.html']) writeFileSync(join(process.env.TARTEEL_DATA_DIR!, name), 'x');
  assert.equal(run('forget.ts').status, 1, 'only after a yes');
  assert.equal((await state()).cards.length, 1);
  assert.equal(run('forget.ts', 'yes').status, 0);
  for (const name of ['section-2.142-252.json', 'section-2.142-252.html']) assert.ok(!existsSync(join(process.env.TARTEEL_DATA_DIR!, name)), `${name} is deleted too`);
  assert.deepEqual([(await state()).cards, loadImported()], [[], null]);
});
test('other websites cannot reach the app', async () => {
  assert.equal((await send('GET', '/api/state', undefined, { Origin: 'https://evil.example' })).status, 403);
  const status = await new Promise((r) => request({ port: PORT, host: '127.0.0.1', path: '/api/state', headers: { Host: 'evil.example' } }, (res) => { res.resume(); r(res.statusCode); }).end());
  assert.equal(status, 403);
  for (const path of ['/..%2fdata%2fstate.json', '/../package.json', '/data/state.json']) assert.equal((await send('GET', path)).status, 404);
});
