// Reads a Tarteel data export (the zip, or its unzipped folder) and keeps only what the cards need: sessions and mistakes.
// Run: node engine/import.ts <export.zip | folder>
// On a Mac with the Tarteel app, engine/get-mac.ts reads the app's own database instead.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { AYAHS, fromTarteel } from './quran.ts';
import { saveImported, updateState, type Imported, type MistakeKind } from './store.ts';

const KINDS = ['PEEKED_WORDS', 'INCORRECT_WORDS', 'MISSED_WORDS', 'EXTRA_WORDS', 'INCORRECT_TASHKEEL'];
const MAX_FILE_BYTES = 500_000_000;
export class ImportError extends Error {}

/** One file out of a zip, found by the end of its name; null when it is not there. */
export function unzipFile(zip: Buffer, nameEnd: string): Buffer | null {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new ImportError('That file is not a zip. Please use the file you downloaded from Tarteel.');
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const method = zip.readUInt16LE(at + 10), packed = zip.readUInt32LE(at + 20), size = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28), skip = zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32), local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf-8', at + 46, at + 46 + nameLength);
    if (name === nameEnd || name.endsWith('/' + nameEnd)) {
      if (size > MAX_FILE_BYTES) throw new ImportError(`${nameEnd} is too large to open.`);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const bytes = zip.subarray(start, start + packed);
      return method === 0 ? bytes : inflateRawSync(bytes, { maxOutputLength: MAX_FILE_BYTES });
    }
    at += 46 + nameLength + skip;
  }
  return null;
}

interface RawMistake { session_id: string; mistake_type: string; positions: { surah_number: number; ayah_number: number; word_number: number }[]; expected: string; received: string; created: string }
interface RawSession { session_id: string; started_at: string; ayahs?: number[]; session_type?: string; recitation_mode?: string }

export function convert(rawSessions: RawSession[], rawMistakes: RawMistake[]): Imported {
  if (!Array.isArray(rawSessions) || !Array.isArray(rawMistakes)) throw new ImportError('The export does not look the way Tarteel exports usually do.');
  // Tarteel only checks for mistakes in some sessions. Reading and listening must not count as reciting an ayah without one.
  const isChecked = (s: RawSession) => (s.session_type ?? 'RECITE') === 'RECITE' && (s.recitation_mode ?? 'DETECTION') === 'DETECTION';
  const sessions = rawSessions.map((s) => ({ id: s.session_id, at: Date.parse(s.started_at), ayahs: isChecked(s) ? s.ayahs ?? [] : [] })).filter((s) => s.id && s.at);
  const startedAt = new Map(sessions.map((s) => [s.id, s.at]));
  const mistakes = rawMistakes.flatMap((m) => {
    const at = startedAt.get(m.session_id);
    const refs = [...new Set((m.positions ?? []).map((p) => fromTarteel(p.surah_number, p.ayah_number, p.word_number)).filter((r) => r !== null))];
    if (!at || !refs.length || !KINDS.includes(m.mistake_type)) return [];
    return [{ session: m.session_id, kind: m.mistake_type as MistakeKind, at, refs, expected: m.expected ?? '', said: m.received ?? '' }];
  });
  if (rawMistakes.length && !mistakes.length) throw new ImportError('None of the mistakes in this export could be read. Tarteel may have changed its format.');
  return { importedAt: new Date().toISOString(), source: 'export', sessions, mistakes };
}

export function save(imported: Imported): Imported {
  saveImported(imported);
  updateState((s) => { s.events.imported = imported.importedAt; });
  return imported;
}
export function importExport(open: (name: string) => Buffer | null): Imported {
  const parse = (name: string) => {
    const file = open(name);
    if (!file) throw new ImportError(`This export has no ${name}. On Tarteel's page, keep "Quran engagement" ticked and request it again.`);
    return JSON.parse(file.toString('utf-8'));
  };
  return save(convert(parse('sessions.json'), parse('mistakes.json')));
}
export const importZip = (zip: Buffer) => importExport((name) => unzipFile(zip, name));

const NO_ACCESS = 'macOS did not allow reading the Tarteel app\'s data. Quit and reopen the app your AI agent runs in, try again and press Allow. Or get the data from Tarteel\'s website instead.';

/** The Tarteel app's own database on an Apple silicon Mac, the last used account first; null when there is none yet. */
export function findMacDatabase(containers: string): string | null {
  // iPhone and iPad apps are in folders named by a long random id. The first look inside makes macOS ask the person for permission.
  const ids = existsSync(containers) ? readdirSync(containers).filter((c) => /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/i.test(c)) : [];
  let isRefused = false;
  const files = ids.flatMap((id) => {
    const dir = join(containers, id, 'Data/Library/Application Support/databases');
    try {
      return readdirSync(dir).filter((f) => f.endsWith('_tarteel.db')).map((f) => ({ path: join(dir, f), at: statSync(join(dir, f)).mtimeMs }));
    } catch (e) {
      if (['EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) isRefused = true;
      return [];
    }
  });
  if (!files.length && isRefused) throw new ImportError(NO_ACCESS);
  return files.sort((x, y) => y.at - x.at)[0]?.path ?? null;
}

/** Reads the app's database, never writes to it. Unlike the export, it knows which mistakes were removed. 
 * Tarteel removes a mistake during the session when the words are then said right. That was still a slip, so it counts, as it does in
 * the export. One removed after the session was taken out by hand, so it does not. */
export async function readMac(path: string): Promise<Imported> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const sessions = db.prepare('select id, startedAt, sessionType, recitationMode, startSurahNumber, startAyahNumber, endSurahNumber, endAyahNumber from session where isDeleted = 0').all() as any[];
    const mistakes = db.prepare('select sessionId, mistakeType, positions, expectedTranscript, receivedTranscript from mistake join session on session.id = sessionId where removedAt is null or removedAt <= endedAt').all() as any[];
    const ayahs = (s: any) => {
      const from = AYAHS.indexOf(`${s.startSurahNumber}:${s.startAyahNumber}`), to = AYAHS.indexOf(`${s.endSurahNumber}:${s.endAyahNumber}`);
      return from < 0 || to < from ? [] : Array.from({ length: to - from + 1 }, (_, n) => from + n + 1);
    };
    const imported = convert(
      sessions.map((s) => ({ session_id: s.id, started_at: new Date(s.startedAt).toISOString(), session_type: s.sessionType, recitation_mode: s.recitationMode, ayahs: ayahs(s) })),
      mistakes.map((m) => ({
        session_id: m.sessionId, mistake_type: m.mistakeType, expected: m.expectedTranscript, received: m.receivedTranscript, created: '',
        positions: (JSON.parse(m.positions ?? '[]') as any[]).map((p) => ({ surah_number: p.surahNumber, ayah_number: p.ayahNumber, word_number: p.wordNumber })),
      })),
    );
    return { ...imported, source: 'mac' };
  } finally {
    db.close();
  }
}

export function describe(i: Imported): string {
  const days = i.sessions.map((s) => s.at).sort((a, b) => a - b), day = (t: number) => new Date(t).toISOString().slice(0, 10);
  return `${i.sessions.length} sessions and ${i.mistakes.length} mistakes` + (days.length ? `, from ${day(days[0])} to ${day(days.at(-1)!)}` : '');
}

if (import.meta.main) {
  const path = process.argv[2];
  try {
    if (!path) throw new ImportError('Usage: node engine/import.ts <export.zip | folder>');
    if (!existsSync(path)) throw new ImportError(`No such file: ${path}`);
    const imported = statSync(path).isDirectory() ? importExport((name) => [join(path, name), join(path, 'data', name)].filter(existsSync).map((p) => readFileSync(p))[0] ?? null)
      : importZip(readFileSync(path));
    console.log(`Imported ${describe(imported)}.`);
  } catch (e) {
    if (!(e instanceof ImportError)) throw e;
    console.error(e.message);
    process.exit(1);
  }
}
