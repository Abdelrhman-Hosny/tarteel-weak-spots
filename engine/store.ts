// Everything the app saves is a JSON file in data/, which git ignores. Nothing here talks to the internet.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Tests must never touch the person's own data.
if (process.env.NODE_TEST_CONTEXT && !process.env.TARTEEL_DATA_DIR) throw new Error('Tests need TARTEEL_DATA_DIR; import test/sample.ts before the engine.');
export const DATA_DIR = process.env.TARTEEL_DATA_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
export const dataPath = (name: string) => join(DATA_DIR, name);

export type MistakeKind = 'PEEKED_WORDS' | 'INCORRECT_WORDS' | 'MISSED_WORDS' | 'EXTRA_WORDS' | 'INCORRECT_TASHKEEL';
export interface Mistake { session: string; kind: MistakeKind; at: number; refs: string[]; expected: string; said: string }
export interface Session { id: string; at: number; ayahs: number[] }
export interface Imported { importedAt: string; source: 'export' | 'mac'; sessions: Session[]; mistakes: Mistake[] }

/** One wording they mix this up with, in its own closed part. `phrase` (8:53:1-2) is the wording: the card counts its places and names them all.
 * `places` are the ones shown, closest first; `weak` are the words to color. `note` is a line of its own above them. */
export interface SimilarGroup { phrase: string; note?: string; places: { from: string; to: string; weak?: string[] }[] }
/** Word for word from a published tafsir or translation; engine/tafsir.ts fills it in. */
export interface Meaning { ayah: string; text: string; footnotes?: string; source: string }
export interface CardSpec {
  id: string;
  batch: number;
  createdAt: string;
  spot: string;
  lang: 'ar' | 'en';
  /** [first, last] word shown on the front; null when the passage opens a surah */
  cue: [string, string] | null;
  /** [first, last] word to recite */
  recite: [string, string];
  weak: string[];
  /** Only when the person asked for this longer card */
  isLong?: boolean;
  /** What goes wrong, in the closed "My mistake" part of the back. `right`: the right words, 6:121:17 or 6:121:17-19. `said`: what they say instead, copied from the
   * evidence or named as {surah:ayah:word}; left out when they get stuck there or skip it. */
  mistakes?: { right: string; said?: string }[];
  /** What the weak ayahs mean, in a closed part. Fetched, never written by hand. */
  meaning?: Meaning[];
  /** Lines on the back. {6:121:17} or {6:121:17-19} becomes the bold mushaf words. */
  rules: string[];
  similar: SimilarGroup[];
  /** A short quote from a book, in Arabic, with its Quran words as references */
  quote?: { text: string; source: string };
  /** The agent's answer to a Fix or Comment */
  reply?: string;
}
export interface Verdict { verdict: 'keep' | 'fix' | 'drop' | 'comment'; dropReason?: 'known' | 'not-worth'; comment?: string; hash: string; at: string }
export interface State {
  lang: 'ar' | 'en';
  picks: string[];
  verdicts: Record<string, Verdict>;
  areCardsReady: boolean;
  /** The cards added to Anki directly, with the hash of the text that went in */
  inAnki: Record<string, string>;
  /** The import the "What to fix" page was made from */
  reportFor?: string;
  events: Partial<Record<EventName, string>>;
  handled: Partial<Record<EventName, string>>;
}
export type EventName = 'imported' | 'picked' | 'reviewed';

const read = <T>(name: string, empty: T): T => (existsSync(dataPath(name)) ? JSON.parse(readFileSync(dataPath(name), 'utf-8')) : empty);
function write(name: string, value: unknown, indent?: number) {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(dataPath(name) + '.tmp', JSON.stringify(value, null, indent) + '\n');
  renameSync(dataPath(name) + '.tmp', dataPath(name));
}
export const loadImported = () => read<Imported | null>('tarteel.json', null);
export const saveImported = (v: Imported) => write('tarteel.json', v);
export const loadCards = () => read<CardSpec[]>('cards.json', []);
export const saveCards = (v: CardSpec[]) => write('cards.json', v, 2);
export const loadState = (): State => ({ lang: 'en', picks: [], verdicts: {}, areCardsReady: false, inAnki: {}, events: {}, handled: {}, ...read<Partial<State>>('state.json', {}) });
export const saveState = (v: State) => write('state.json', v, 2);
export function updateState(change: (s: State) => void): State {
  const state = loadState();
  change(state);
  saveState(state);
  return state;
}
