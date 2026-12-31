// Made-up recitations for the tests: no real person's data.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.TARTEEL_DATA_DIR = mkdtempSync(join(tmpdir(), 'tarteel-weak-spots-test-'));
const { zip } = await import('../engine/apkg.ts');
const DAY = 86_400_000, NOW = Date.parse('2026-01-31T08:00:00Z');

/** Five sessions of 6:144 that peek at word 24 (فمن), and say ربك for word 36 (الله) in two; one session with a single slip elsewhere. */
export function sampleZip(): Buffer {
  const sessions = [0, 1, 2, 3, 4].map((n) => ({ session_id: `s${n}`, started_at: new Date(NOW - n * DAY).toISOString(), ended_at: new Date(NOW - n * DAY + 600_000).toISOString(), duration_ms: 600_000, session_type: 'RECITE', recitation_mode: 'DETECTION', is_memorization: true, has_audio: false, start_surah: 6, start_ayah: 143, end_surah: 6, end_ayah: 145, ayahs: [932, 933, 934] }));
  const mistake = (n: number, type: string, ayah: number, word: number, expected: string, received: string) => ({ session_id: `s${n}`, mistake_type: type, positions: [{ surah_number: 6, ayah_number: ayah, word_number: word }], start_time_ms: 1000, end_time_ms: 2000, expected, received, created: new Date(NOW - n * DAY).toISOString() });
  const mistakes = [
    ...[0, 1, 2, 3, 4].map((n) => mistake(n, 'PEEKED_WORDS', 144, 24, 'فَمَنْ', '')),
    ...[0, 1, 2].map((n) => mistake(n, 'INCORRECT_WORDS', 144, 36, 'اللَّهَ', 'رَبَّكَ')),
    mistake(1, 'INCORRECT_WORDS', 145, 3, 'أَجِدُ', 'أَرَى'),
  ];
  return zip([['data/sessions.json', Buffer.from(JSON.stringify(sessions))], ['data/mistakes.json', Buffer.from(JSON.stringify(mistakes))], ['data/searches.json', Buffer.from('["private"]')]]);
}
