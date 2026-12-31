// Turns the imported mistakes into weak spots: short passages where the same words went wrong in several sessions, best first.
// Run: node engine/analyze.ts [count]      (prints the top weak spots with their evidence)
import { sectionOf, takeSection } from './section.ts';
import { findSimilar, type Match } from './similar.ts';
import { INDEX, WORDS, lineCount, skeleton, surahName, textOf, AYAHS } from './quran.ts';
import { loadCards, loadImported, loadState, type CardSpec, type Imported, type MistakeKind, type State } from './store.ts';

const DAY = 86_400_000;
export const WINDOW_DAYS = 90;
const HALF_LIFE_DAYS = 45;
// A peek is a sure sign the word did not come; extra words and vowel marks are where Tarteel mishears most.
const WEIGHT: Record<MistakeKind, number> = { PEEKED_WORDS: 1.5, INCORRECT_WORDS: 1, MISSED_WORDS: 1, EXTRA_WORDS: 0.6, INCORRECT_TASHKEEL: 0.4 };
// Slips fixed on the spot count too, and Tarteel sometimes mishears, so a mistake must come back before it means anything.
const MIN_SESSIONS = 3;
/** Longest stretch from the first weak word to the last on one card, in mushaf lines. */
const MAX_WEAK_LINES = 3;
const STRONG = 0.35, MAX_WORDS = 6;

export interface Said { text: string; sessions: number; similar: Match[] }
export interface WeakWord { ref: string; text: string; sessions: number; peeks: number; said: Said[]; score: number }
export interface WeakSpot {
  id: string;
  surah: number;
  ayahs: number[];
  words: WeakWord[];
  /** Sessions with a mistake on one of these words, and sessions that recited the ayah at all (0 = unknown) */
  sessions: number;
  recited: number;
  lastAt: number;
  score: number;
  /** Set when a card already covers it: the mistakes since then */
  sinceCard?: number;
  cardId?: string;
}

export function weakWords(imported: Imported, now: number): Map<number, WeakWord & { ids: Set<string>; lastAt: number; times: number[] }> {
  const byWord = new Map<number, Map<string, { kind: MistakeKind; at: number; said: string }[]>>();
  for (const m of imported.mistakes) {
    if (now - m.at > WINDOW_DAYS * DAY || m.at > now) continue;
    for (const ref of m.refs) {
      const i = INDEX.get(ref)!, sessions = byWord.get(i) ?? byWord.set(i, new Map()).get(i)!;
      (sessions.get(m.session) ?? sessions.set(m.session, []).get(m.session)!).push({ kind: m.kind, at: m.at, said: ref === m.refs[0] ? m.said : '' });
    }
  }
  const out = new Map();
  for (const [i, sessions] of byWord) {
    if (sessions.size < MIN_SESSIONS) continue;
    let score = 0, peeks = 0, lastAt = 0;
    const times: number[] = [], said = new Map<string, { text: string; ids: Set<string> }>();
    for (const [id, list] of sessions) {
      const at = list[0].at;
      score += Math.max(...list.map((m) => WEIGHT[m.kind])) * 0.5 ** ((now - at) / (HALF_LIFE_DAYS * DAY));
      if (list.some((m) => m.kind === 'PEEKED_WORDS')) peeks++;
      times.push(at);
      lastAt = Math.max(lastAt, at);
      for (const m of list) {
        const key = skeleton(m.said);
        if (key) (said.get(key) ?? said.set(key, { text: m.said, ids: new Set() }).get(key)!).ids.add(id);
      }
    }
    out.set(i, {
      ref: WORDS[i].ref, text: WORDS[i].text, sessions: sessions.size, peeks, score, lastAt, times, ids: new Set(sessions.keys()),
      said: [...said.values()].map((s) => ({ text: s.text, sessions: s.ids.size, similar: [] })).sort((a, b) => b.sessions - a.sessions).slice(0, 4),
    });
  }
  return out;
}

export function analyze(imported: Imported, cards: CardSpec[] = [], state?: State, now = Math.max(0, ...imported.sessions.map((s) => s.at))): WeakSpot[] {
  const weak = weakWords(imported, now), left = new Set(weak.keys());
  const recited = new Map<number, number>();
  for (const s of imported.sessions) if (now - s.at <= WINDOW_DAYS * DAY) for (const a of new Set(s.ayahs)) recited.set(a, (recited.get(a) ?? 0) + 1);
  const spots: WeakSpot[] = [];
  // Strongest word first, taking in the weak words around it while one card can still hold them all.
  for (const seed of [...weak.keys()].sort((a, b) => weak.get(b)!.score - weak.get(a)!.score)) {
    if (!left.has(seed)) continue;
    let lo = seed, hi = seed;
    const group = [seed];
    left.delete(seed);
    for (;;) {
      const near = [...left].filter((i) => WORDS[i].surah === WORDS[seed].surah && lineCount(Math.min(lo, i), Math.max(hi, i)) <= MAX_WEAK_LINES)
        .sort((a, b) => weak.get(b)!.score - weak.get(a)!.score)[0];
      if (near === undefined) break;
      group.push(near);
      left.delete(near);
      lo = Math.min(lo, near);
      hi = Math.max(hi, near);
    }
    // Only the words that really pull their weight; a spot with everything highlighted says nothing.
    group.splice(0, Infinity, ...group.filter((i) => weak.get(i)!.score >= weak.get(seed)!.score * STRONG).sort((a, b) => weak.get(b)!.score - weak.get(a)!.score).slice(0, MAX_WORDS));
    group.sort((a, b) => a - b);
    const words = group.map((i) => weak.get(i)!), ids = new Set(words.flatMap((w) => [...w.ids]));
    const ayahs = [...new Set(group.map((i) => WORDS[i].ayah))], surah = WORDS[seed].surah;
    const card = cards.findLast((c) => c.weak.some((r) => group.includes(INDEX.get(r)!)));
    const verdict = card && state?.verdicts[card.id], since = verdict ? Date.parse(verdict.at) : card ? Date.parse(card.createdAt) : 0;
    spots.push({
      id: WORDS[seed].ref, surah, ayahs,
      words: words.map(({ ids: _, lastAt: __, times: ___, ...w }) => w),
      sessions: ids.size,
      recited: Math.max(0, ...ayahs.map((a) => recited.get(AYAHS.indexOf(`${surah}:${a}`) + 1) ?? 0)),
      lastAt: Math.max(...words.map((w) => w.lastAt)),
      score: words.reduce((sum, w) => sum + w.score, 0),
      ...(card ? { cardId: card.id, sinceCard: new Set(words.flatMap((w) => w.times.filter((t) => t > since))).size } : {}),
    });
  }
  return spots.sort((a, b) => b.score - a.score);
}

/** Look-alikes are searched only for the spots about to be shown. */
export function withSimilar(spot: WeakSpot): WeakSpot {
  return { ...spot, words: spot.words.map((w) => ({ ...w, said: w.said.map((s) => ({ ...s, similar: findSimilar(INDEX.get(w.ref)!, s.text, s.sessions) })) })) };
}

export function printSpot(s: WeakSpot): string {
  const lines = [`${s.id}  surah ${s.surah}, ayah ${s.ayahs.join(', ')}: mistakes in ${s.sessions} sessions${s.recited ? ` of ${s.recited} that recited it` : ''}${s.cardId ? `; has card ${s.cardId}, ${s.sinceCard} since` : ''}`];
  for (const w of s.words) {
    lines.push(`  {${w.ref}} ${w.text}: ${w.sessions} sessions${w.peeks ? `, peeked in ${w.peeks}` : ''}`);
    for (const said of w.said) {
      lines.push(`     said "${said.text}" in ${said.sessions}` + said.similar.map((m) => `\n        found at ${m.from} to ${m.to}: ${textOf(INDEX.get(m.from)!, INDEX.get(m.to)!)}`).join(''));
    }
  }
  return lines.join('\n');
}

if (import.meta.main) {
  const imported = loadImported();
  if (!imported) {
    console.error('No Tarteel data yet. Import an export first.');
    process.exit(1);
  }
  const { section, args } = takeSection(process.argv.slice(2)), has = section === undefined ? () => true : sectionOf(section).has;
  const spots = analyze(imported, loadCards(), loadState()).filter((s) => s.ayahs.some((a) => has(`${s.surah}:${a}`)));
  const bySurah = [...Map.groupBy(spots.filter((s) => !s.cardId || s.sinceCard! >= 2), (s) => s.surah)].map(([n, list]) => [n, list.length]).sort((a, b) => b[1] - a[1]);
  console.log(`${spots.length} weak spots in the last ${WINDOW_DAYS} days`);
  console.log(`Without a card, by surah: ${bySurah.map(([n, count]) => `${surahName(n, 'en')} (${n}) ${count}`).join(', ') || 'none'}\n`);
  for (const s of spots.slice(0, Number(args[0] ?? 10))) console.log(printSpot(withSimilar(s)) + '\n');
}
