import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sampleZip } from './sample.ts';

const { updateState } = await import('../engine/store.ts');
const PORT = 4391, URL_ = `http://localhost:${PORT}`;
const server = spawn(process.execPath, [fileURLToPath(new URL('../engine/server.ts', import.meta.url)), '--port', String(PORT), '--no-open'], { env: process.env });
before(() => new Promise<void>((r) => server.stdout.on('data', () => r())));
after(() => { server.kill(); });
const send = (method: string, path: string, body?: unknown, headers = {}) => fetch(URL_ + path, { method, headers, body: body instanceof Buffer ? new Uint8Array(body) : body === undefined ? undefined : JSON.stringify(body) });
const state = async () => (await send('GET', '/api/state')).json();

// Tests never reach the internet: the cards simply get no meaning.
const OFFLINE = 'data:text/javascript,globalThis.fetch=async()=>{throw new Error("offline")}';
test('from the file to the Anki deck, and then forgotten', async () => {
  assert.equal((await state()).data, null);
  assert.equal((await send('POST', '/api/import', Buffer.from('nope'))).status, 400);
  assert.equal((await send('POST', '/api/import', sampleZip())).status, 200);
  assert.equal((await state()).report, 'none');
  assert.equal((await send('GET', '/what-to-fix')).status, 404);
  writeFileSync(join(process.env.TARTEEL_DATA_DIR!, 'what-to-fix.html'), 'page');
  assert.equal(await (await send('GET', '/what-to-fix')).text(), 'page');
  assert.equal((await state()).report, 'old');
  const { spots } = await (await send('GET', '/api/spots')).json();
  assert.equal(spots.length, 1);
  assert.equal((await send('POST', '/api/picks', { picks: [] })).status, 400);
  assert.equal((await send('POST', '/api/picks', { picks: [spots[0].id] })).status, 200);
  const { cards: [card] } = await state();
  assert.equal((await send('GET', '/weak-spots.apkg')).status, 404);
  // Without a review: undecided cards are kept, and a dropped one stays dropped.
  const keepAll = () => assert.equal(spawnSync(process.execPath, ['--import', OFFLINE, fileURLToPath(new URL('../engine/cards.ts', import.meta.url)), 'keep'], { env: process.env }).status, 0);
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
  assert.equal((await (await send('GET', '/api/spots')).json()).spots.length, 0, 'a spot with a fresh card is not offered again');
  for (const name of ['section-2.142-252.json', 'section-2.142-252.html']) writeFileSync(join(process.env.TARTEEL_DATA_DIR!, name), 'x');
  await send('POST', '/api/forget');
  for (const name of ['section-2.142-252.json', 'section-2.142-252.html']) assert.ok(!existsSync(join(process.env.TARTEEL_DATA_DIR!, name)), `${name} is deleted too`);
  const empty = await state();
  assert.deepEqual([empty.data, empty.cards, empty.report], [null, [], 'none']);
});
test('other websites cannot reach the app', async () => {
  assert.equal((await send('GET', '/api/state', undefined, { Origin: 'https://evil.example' })).status, 403);
  const status = await new Promise((r) => request({ port: PORT, host: '127.0.0.1', path: '/api/state', headers: { Host: 'evil.example' } }, (res) => { res.resume(); r(res.statusCode); }).end());
  assert.equal(status, 403);
  for (const path of ['/..%2fdata%2fstate.json', '/../package.json', '/data/state.json']) assert.equal((await send('GET', path)).status, 404);
});
