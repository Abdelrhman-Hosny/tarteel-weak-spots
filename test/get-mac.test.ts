// Runs the Mac script on a made-up home folder with a stand-in for the Tarteel app's database.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import './sample.ts';

const HOME = mkdtempSync(join(tmpdir(), 'tarteel-mac-')), databases = join(HOME, 'Library/Containers/A200C95E-0000-4C4C-A1CD-9C12C904773D/Data/Library/Application Support/databases');
const until = async (what: () => boolean) => { while (!what()) await new Promise((r) => setTimeout(r, 30)); };
function run(...args: string[]) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../engine/get-mac.ts', import.meta.url)), ...args], { env: { ...process.env, TARTEEL_MAC_HOME: HOME } }), seen = { out: '' };
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { seen.out += d; });
  return { seen, code: new Promise<number | null>((r) => child.on('close', r)) };
}
const saved = () => JSON.parse(readFileSync(join(process.env.TARTEEL_DATA_DIR!, 'tarteel.json'), 'utf-8'));

test('waits for the app and the sign-in, then keeps what still counts', { timeout: 30_000 }, async () => {
  const check = run('check');
  await check.code;
  assert.match(check.seen.out, /^MAC: .*not installed yet/);
  const { seen, code } = run('--minutes', '0.4');
  await until(() => seen.out.includes('INSTALL'));
  assert.doesNotMatch(seen.out, /OPEN/);
  mkdirSync(join(HOME, 'Applications/Tarteel.app'), { recursive: true });
  await until(() => seen.out.includes('ALLOW'));
  mkdirSync(databases, { recursive: true });
  const db = new DatabaseSync(join(databases, '1_tarteel.db'));
  db.exec(`create table session (id text, startedAt integer, sessionType text, recitationMode text, startSurahNumber integer, startAyahNumber integer, endSurahNumber integer, endAyahNumber integer, isDeleted integer, endedAt integer);
    create table mistake (sessionId text, mistakeType text, positions text, expectedTranscript text, receivedTranscript text, removedAt integer);`);
  const session = (id: string, isDeleted: number, type = 'RECITE', range = [1, 6, 2, 2]) => db.prepare('insert into session values (?, 1767225600000, ?, \'DETECTION\', ?, ?, ?, ?, ?, 1767225900000)').run(id, type, ...range, isDeleted);
  const mistake = (id: string, removedAt: number | null) => db.prepare('insert into mistake values (?, \'MISSED_WORDS\', ?, \'\', null, ?)').run(id, '[{"surahNumber":2,"ayahNumber":2,"wordNumber":1}]', removedAt);
  session('a', 0); mistake('a', null); mistake('a', 1767225700000); mistake('a', 1767999999999);
  await until(() => seen.out.includes('LOADING'));
  session('b', 0, 'LISTEN'); session('gone', 1); mistake('gone', null);
  assert.equal(await code, 0, seen.out);
  const { source, sessions, mistakes } = saved();
  assert.equal(source, 'mac');
  assert.deepEqual(sessions.map((s: any) => [s.id, s.ayahs]), [['a', [6, 7, 8, 9]], ['b', []]]);
  assert.deepEqual(mistakes.map((m: any) => [m.session, m.refs]), [['a', ['2:2:1']], ['a', ['2:2:1']]], 'one corrected while reciting counts; one deleted later or in a deleted session does not');

  db.exec("delete from session where id = 'b'");
  db.close();
  const again = run('--minutes', '0.4');
  assert.equal(await again.code, 1);
  assert.match(again.seen.out, /1 sessions so far, fewer than the 2/);
  assert.equal(saved().sessions.length, 2, 'less data never replaces more');
});
