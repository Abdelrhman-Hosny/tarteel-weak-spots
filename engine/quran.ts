// The Quran text (quran/quran.json) and the helpers that read it. A word is named "surah:ayah:word", counting mushaf words from 1;
// the last word of every ayah is its number. All ayah text on a card comes from here, never from the AI agent or from Tarteel's transcript.
import { readFileSync } from 'node:fs';

type Word = [mushaf: string, page: number, line: number, modern: string];
const { surahs, ayahs } = JSON.parse(readFileSync(new URL('../quran/quran.json', import.meta.url), 'utf-8')) as {
  surahs: [string, string][];
  ayahs: Record<string, Word[]>;
};

export interface QWord { ref: string; surah: number; ayah: number; word: number; text: string; modern: string; line: string; isMarker: boolean }
export const WORDS: QWord[] = [];
export const INDEX = new Map<string, number>();
const LINE_SIZE = new Map<string, number>();
export const AYAHS: string[] = Object.keys(ayahs).sort((a, b) => {
  const [s1, a1] = a.split(':').map(Number), [s2, a2] = b.split(':').map(Number);
  return s1 - s2 || a1 - a2;
});
for (const key of AYAHS) {
  const [surah, ayah] = key.split(':').map(Number);
  ayahs[key].forEach(([text, page, line, modern], i, all) => {
    const ref = `${key}:${i + 1}`, lineKey = `${page}/${line}`;
    INDEX.set(ref, WORDS.length);
    WORDS.push({ ref, surah, ayah, word: i + 1, text, modern, line: lineKey, isMarker: i === all.length - 1 });
    LINE_SIZE.set(lineKey, (LINE_SIZE.get(lineKey) ?? 0) + 1);
  });
}

export const surahName = (surah: number, lang: 'ar' | 'en') => surahs[surah - 1][lang === 'ar' ? 0 : 1];
export const arabicDigits = (n: number | string) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
export function indexOf(ref: string): number {
  const i = INDEX.get(ref);
  if (i === undefined) throw new Error(`No such word: ${ref}`);
  return i;
}
/** Letters only, with the alef forms made one, so a transcript and the text can be compared. */
export const skeleton = (text: string) =>
  text.replace(/[أإآٱ]/g, 'ا').replace(/[^\u0621-\u064a ]/g, '').replace(/ـ/g, '').replace(/\s+/g, ' ').trim();

// Tarteel counts words by the modern spelling, where one mushaf word can be two ("يَـٰٓأَيُّهَا" is "يَا أَيُّهَا").
const tarteelWords = new Map<string, number[]>();
export function fromTarteel(surah: number, ayah: number, word: number): string | null {
  const key = `${surah}:${ayah}`;
  if (!ayahs[key]) return null;
  let map = tarteelWords.get(key);
  if (!map) {
    map = ayahs[key].slice(0, -1).flatMap((w, i) => w[3].split(' ').filter((t) => skeleton(t)).map(() => i + 1));
    tarteelWords.set(key, map);
  }
  return map[word - 1] ? `${key}:${map[word - 1]}` : null;
}

/** How many mushaf lines the words from one index to another fill. */
export function lineCount(from: number, to: number): number {
  let total = 0;
  for (let i = from; i <= to; i++) total += 1 / LINE_SIZE.get(WORDS[i].line)!;
  return total;
}
/** A good place to stop: the end of an ayah, or a waqf mark that allows stopping. */
export const canStopAfter = (i: number) => WORDS[i].isMarker || /[\u06D6\u06D7\u06D8\u06DA]/.test(WORDS[i].text);

/** Mushaf text between two indexes; words whose ref is in `bold` are wrapped in **. */
export function textOf(from: number, to: number, bold: ReadonlySet<string> = new Set()): string {
  const out: string[] = [];
  for (let i = from; i <= to; i++) {
    const w = WORDS[i], text = w.text.replace(/^۞ ?/, '');
    out.push(w.isMarker ? `﴿${text}﴾` : bold.has(w.ref) ? `**${text}**` : text);
  }
  return out.join(' ').replace(/\*\* \*\*/g, ' ');
}
