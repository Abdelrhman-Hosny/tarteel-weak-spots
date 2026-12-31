// Mutashabihat, found from the mistake itself: when what you said is really in the Quran somewhere else, that place is what confused you.
// A look-alike is only reported when your own words lead to it; ayahs that merely resemble each other are left out.
import { WORDS, skeleton } from './quran.ts';

// The whole Quran as plain modern-spelling words, each pointing back to its mushaf word.
const tokens: string[] = [], tokenWord: number[] = [], firstToken = new Map<number, number>(), places = new Map<string, number[]>();
WORDS.forEach((w, i) => {
  if (w.isMarker) return;
  for (const t of w.modern.split(' ').map(skeleton).filter(Boolean)) {
    if (!firstToken.has(i)) firstToken.set(i, tokens.length);
    (places.get(t) ?? places.set(t, []).get(t)!).push(tokens.length);
    tokens.push(t);
    tokenWord.push(i);
  }
});

export interface Match { from: string; to: string; phrase: string; total: number }
const MAX_PLACES = 6;

function find(phrase: string[]): number[] {
  return (places.get(phrase[0]) ?? []).filter((at) =>
    phrase.every((t, k) => tokens[at + k] === t) && WORDS[tokenWord[at]].surah === WORDS[tokenWord[at + phrase.length - 1]]?.surah);
}

/** Every place in the Quran with exactly these words, as [first, last] word indexes. */
export function findPhrase(text: string): [number, number][] {
  const phrase = skeleton(text).split(' ').filter(Boolean);
  return phrase.length ? find(phrase).map((h) => [tokenWord[h], tokenWord[h + phrase.length - 1]]) : [];
}

/** Places that contain what was said at `wordIndex`, joined to the words around it. Longest phrase first; empty when it is found nowhere. */
export function findSimilar(wordIndex: number, said: string, sessions = 1): Match[] {
  const spoken = skeleton(said).split(' ').filter(Boolean), at = firstToken.get(wordIndex);
  if (spoken.join('').length < 3 || at === undefined) return [];
  const own = tokens.slice(at, at + spoken.length).join(' ');
  if (own === spoken.join(' ')) return [];
  const { surah, ayah } = WORDS[wordIndex];
  const before = (n: number) => tokens.slice(Math.max(0, at - n), at).filter((_, k, all) => WORDS[tokenWord[at - all.length + k]].surah === surah);
  const after = (n: number) => tokens.slice(at + 1, at + 1 + n);
  const tries = [[...before(3), ...spoken], [...before(2), ...spoken, ...after(1)], [...before(2), ...spoken], [...before(1), ...spoken, ...after(1)], [...spoken, ...after(2)], [...before(1), ...spoken], ...(spoken.length >= 2 ? [spoken] : [])]
    .filter((p) => p.length >= 2 && p.join('').length >= 8).sort((a, b) => b.length - a.length);
  for (const phrase of tries) {
    const hits = find(phrase).filter((h) => { const w = WORDS[tokenWord[h]]; return w.surah !== surah || w.ayah !== ayah; });
    if (!hits.length) continue;
    // The same surah and its neighbours are the likelier source of the mix-up.
    hits.sort((a, b) => Math.abs(tokenWord[a] - wordIndex) - Math.abs(tokenWord[b] - wordIndex));
    if (hits.length > MAX_PLACES) return [];
    // Said once, it may be a slip or a mishearing: then only a longer phrase, found in one or two places, inside one ayah, counts.
    const isOneAyah = (h: number) => WORDS[tokenWord[h]].ayah === WORDS[tokenWord[h + phrase.length - 1]].ayah;
    if (sessions < 2 && (phrase.length < 3 || hits.length > 2 || !hits.every(isOneAyah))) return [];
    return hits.map((h) => ({ from: WORDS[tokenWord[h]].ref, to: WORDS[tokenWord[h + phrase.length - 1]].ref, phrase: phrase.join(' '), total: hits.length }));
  }
  return [];
}
