// Finds the wordings that get mixed up, and shows how they went in each of the last three months. People change, so older mistakes are ignored,
// except to say what used to go wrong and is right now (solved).
// Used by report.ts.
import { AYAHS, INDEX, WORDS, lineCount, skeleton } from './quran.ts';
import { findPhrase, findSimilar, type Match } from './similar.ts';
import type { Imported, Mistake } from './store.ts';

const DAY = 86_400_000;
const MONTH_DAYS = 30, MONTHS = 3, WINDOW_DAYS = MONTH_DAYS * MONTHS;
/** Fewer sessions than this may be a slip fixed on the spot, or Tarteel mishearing. */
const MIN_SESSIONS = 3;
/** A mistake this many words from the marked ones still belongs to them: Tarteel often marks a neighbour. */
const NEAR = 3;
/** The word did not come: they looked, or went past it. */
const STUCK = ['PEEKED_WORDS', 'MISSED_WORDS'];
/** A surah is compared only with enough recitations of enough shared ayahs in each month. */
const MIN_AYAHS = 20, MIN_VISITS = 40;

export interface Visit { session: string; at: number }
export interface Dot { at: number; isWrong: boolean }
/** `months`: oldest first; `recent` is the last of them and `before` the others; `dots` is everything in the data. */
export interface History { dots: Dot[]; months: Dot[][]; before: Dot[]; recent: Dot[] }
export interface Data { now: number; visits: Map<string, Visit[]>; mistakes: Map<string, Mistake[]> }

const ayahOf = (ref: string) => ref.split(':').slice(0, 2).join(':');
const push = <T>(map: Map<string, T[]>, key: string, value: T) => { (map.get(key) ?? map.set(key, []).get(key)!).push(value); };

/** Who recited what in the last 90 days (or `days`), and what went wrong, by ayah. A visit is one ayah in one session that Tarteel checked. */
export function prepare(imported: Imported, inScope: (ayah: string) => boolean = () => true, days = WINDOW_DAYS): Data {
  const now = imported.sessions.reduce((max, s) => Math.max(max, s.at), 0);
  const visits = new Map<string, Visit[]>(), mistakes = new Map<string, Mistake[]>();
  for (const s of imported.sessions) if (now - s.at < days * DAY) for (const a of new Set(s.ayahs)) if (AYAHS[a - 1] && inScope(AYAHS[a - 1])) push(visits, AYAHS[a - 1], { session: s.id, at: s.at });
  for (const list of visits.values()) list.sort((a, b) => a.at - b.at);
  for (const m of imported.mistakes) if (now - m.at < days * DAY) for (const a of new Set(m.refs.map(ayahOf))) if (inScope(a)) push(mistakes, a, m);
  return { now, visits, mistakes };
}
export const wrong = (dots: Dot[]) => dots.filter((x) => x.isWrong).length;

function split(d: Data, ayah: string, sessions: ReadonlySet<string>): History {
  const dots = (d.visits.get(ayah) ?? []).map((v) => ({ at: v.at, isWrong: sessions.has(v.session) }));
  const months = Array.from({ length: MONTHS }, (_, n) => dots.filter((x) => MONTHS - 1 - Math.floor((d.now - x.at) / (MONTH_DAYS * DAY)) === n));
  return { dots, months, before: months.slice(0, -1).flat(), recent: months.at(-1)! };
}
/** Each recitation of the ayah: was one of the `said` words heard near the `weak` words? With nothing in `said`: did they peek at or skip one of the `weak` words? */
export function history(d: Data, ayah: string, said: string[], weak: string[]): History {
  const phrases = said.map((s) => ` ${skeleton(s)} `), at = weak.map((r) => INDEX.get(r)!);
  const hits = (d.mistakes.get(ayah) ?? []).filter((m) => (!said.length ? STUCK.includes(m.kind) && m.refs.some((r) => weak.includes(r)) : phrases.some((p) => ` ${skeleton(m.said)} `.includes(p))
    && m.refs.some((r) => at.some((i) => Math.abs(i - INDEX.get(r)!) <= NEAR))));
  return split(d, ayah, new Set(hits.map((m) => m.session)));
}

export type Trend = 'always' | 'right' | 'still' | 'worse' | 'better' | 'same';
/** One word for the change; still wrong more often than not is never "better", and with fewer than 3 recitations last month there is no trend to speak of, only a run of right ones. */
export function trend(h: History): { trend: Trend; lastRight: number } {
  const all = [...h.before, ...h.recent], lastWrong = all.findLastIndex((x) => x.isWrong), lastRight = all.length - 1 - lastWrong;
  const change = wrong(h.recent) / (h.recent.length || 1) - wrong(h.before) / (h.before.length || 1);
  const name: Trend = all.length >= 3 && all.every((x) => x.isWrong) ? 'always' : lastRight >= (h.recent.length < 3 ? 3 : 5) ? 'right'
    : h.recent.length < 3 || !h.before.length ? 'still' : change >= 0.2 ? 'worse' : change <= -0.2 ? (wrong(h.recent) / h.recent.length > 0.5 ? 'still' : 'better') : 'same';
  return { trend: name, lastRight };
}

export interface Rate { surah: number; ayahs: number; months: number[] }
/** How far the last month is from the average of the months before it, in points. */
export const change = ({ months }: Rate) => months.at(-1)! - months.slice(0, -1).reduce((a, b) => a + b, 0) / (months.length - 1);
/** Share of ayahs with any mistake, month by month, on ayahs recited in all three only, so a harder month does not look like getting worse. */
export function compare(d: Data): { all: Rate | null; surahs: Rate[] } {
  const rows: { surah: number; months: Dot[][] }[] = [];
  for (const [ayah, visits] of d.visits) {
    const bad = new Set((d.mistakes.get(ayah) ?? []).map((m) => m.session)), h = split(d, ayah, bad);
    if (visits.length && h.months.every((m) => m.length)) rows.push({ surah: Number(ayah.split(':')[0]), months: h.months });
  }
  const rate = (surah: number, list: typeof rows): Rate | null => {
    const each = Array.from({ length: MONTHS }, (_, k) => list.map((x) => x.months[k])), mean = (l: Dot[][]) => Math.round((100 * l.reduce((n, m) => n + wrong(m) / m.length, 0)) / l.length);
    return list.length < MIN_AYAHS || each.some((l) => l.flat().length < MIN_VISITS) ? null : { surah, ayahs: list.length, months: each.map(mean) };
  };
  const surahs = [...new Set(rows.map((x) => x.surah))].map((s) => rate(s, rows.filter((x) => x.surah === s))).filter((x) => x !== null);
  return { all: rate(0, rows), surahs: surahs.sort((a, b) => change(a) - change(b)) };
}

export interface Heard { text: string; kinds: Record<string, number>; sessions: number; similar: Match[] }
export interface Mixup { ayah: string; ref: string; heard: Heard[]; history: History; score: number }

/** The recent part counts double; the added recitations keep 2 of 2 from beating 9 of 10. */
const score = (h: History, r: number, b: number) => (r * 2 + b) * ((r * 2 + b) / (h.recent.length * 2 + h.before.length + 2));

/** Places where a real Quran word was said instead of the right one, or jumped to, in several sessions. Most pressing first. */
export function findMixups(d: Data, min = MIN_SESSIONS): Mixup[] {
  const out: Mixup[] = [];
  for (const [ayah, list] of d.mistakes) {
    const recited = new Set(d.visits.get(ayah)?.map((v) => v.session));
    const byPlace = new Map<string, { at: number; text: string; kinds: Record<string, number>; ids: Set<string> }>();
    for (const m of list) {
      const said = skeleton(m.said), ref = m.refs.find((r) => ayahOf(r) === ayah)!, at = INDEX.get(ref)!;
      // Words that are nowhere in the Quran are Tarteel mishearing; the right word with other vowels is not a mix-up.
      if (!['INCORRECT_WORDS', 'EXTRA_WORDS', 'MISSED_WORDS'].includes(m.kind) || !said || !recited.has(m.session)) continue;
      if (m.kind === 'INCORRECT_WORDS' && said === m.refs.map((r) => skeleton(WORDS[INDEX.get(r)!].modern)).join(' ')) continue;
      const key = `${ref}|${said}`, p = byPlace.get(key) ?? byPlace.set(key, { at, text: m.said, kinds: {}, ids: new Set() }).get(key)!;
      p.kinds[m.kind] = (p.kinds[m.kind] ?? 0) + 1;
      p.ids.add(m.session);
    }
    const left = [...byPlace.values()].filter((p) => p.ids.size >= min && findPhrase(p.text).length).sort((a, b) => b.ids.size - a.ids.size);
    while (left.length) {
      const seed = left[0], group = left.filter((p) => Math.abs(p.at - seed.at) <= NEAR);
      for (const p of group) left.splice(left.indexOf(p), 1);
      const h = split(d, ayah, new Set(group.flatMap((p) => [...p.ids]))), [r, b] = [wrong(h.recent), wrong(h.before)];
      out.push({
        ayah, ref: WORDS[seed.at].ref, history: h,
        score: score(h, r, b),
        heard: group.map((p) => ({ text: p.text, kinds: p.kinds, sessions: p.ids.size, similar: p.kinds.MISSED_WORDS ? [] : findSimilar(p.at, p.text, p.ids.size) })),
      });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
/** Ayahs in a row that each go wrong at least half the time. `ayahs`: how each one went; `months`: all of them together. */
export interface Passage { range: string; ayahs: { ayah: string; dots: Dot[] }[]; months: Dot[][]; score: number }
/** A passage is about half a mushaf page at most: more is too much to fix in one go. */
const MIN_ROW = 3, MAX_LINES = 7.5, WEAK_RATE = 0.5, STILL_WEAK = 0.4;
/** Weak passages, the longest and weakest first. A row of weak ayahs is one problem, and is best revised as one piece. */
export function findPassages(d: Data, min = MIN_SESSIONS): Passage[] {
  const rows: { ayah: string; h: History; score: number }[][] = [];
  let before = -2;
  AYAHS.forEach((ayah, i) => {
    const h = split(d, ayah, new Set((d.mistakes.get(ayah) ?? []).map((m) => m.session)));
    if (wrong(h.dots) < min || wrong(h.dots) / h.dots.length < WEAK_RATE) return;
    if (before !== i - 1 || ayah.endsWith(':1')) rows.push([]);
    rows.at(-1)!.push({ ayah, h, score: score(h, wrong(h.recent), wrong(h.before)) });
    before = i;
  });
  const lines = (from: string, to: string) => { let end = INDEX.get(`${to}:1`)!; while (!WORDS[end].isMarker) end++; return lineCount(INDEX.get(`${from}:1`)!, end); };
  const total = (row: typeof rows[number]) => row.reduce((n, x) => n + x.score, 0);
  return rows.filter((row) => row.length >= MIN_ROW).map((row) => {
    // Of a longer row, the weakest part that is short enough.
    const parts = row.flatMap((_, a) => row.slice(a + 1).map((_, b) => row.slice(a, a + b + 2))).filter((x) => lines(x[0].ayah, x.at(-1)!.ayah) <= MAX_LINES), part = parts.sort((a, b) => total(b) - total(a))[0];
    if (!part) return null; // ayahs so long that not even two fit: the mix-ups cover them
    return { range: `${part[0].ayah}-${part.at(-1)!.ayah.split(':')[1]}`, ayahs: part.map((x) => ({ ayah: x.ayah, dots: x.h.dots })), months: Array.from({ length: MONTHS }, (_, n) => part.flatMap((x) => x.h.months[n])), score: total(part) };
  }).filter((p) => p !== null).filter((p) => !p.months.at(-1)!.length || wrong(p.months.at(-1)!) / p.months.at(-1)!.length >= STILL_WEAK).sort((a, b) => b.score - a.score);
}
/** Words that went wrong in several sessions, to mark them in a passage. */
export function weakRefs(d: Data, ayah: string, min = MIN_SESSIONS): string[] {
  const by = new Map<string, Set<string>>();
  for (const m of d.mistakes.get(ayah) ?? []) for (const r of m.refs) if (ayahOf(r) === ayah) (by.get(r) ?? by.set(r, new Set()).get(r)!).add(m.session);
  return [...by].filter(([, ids]) => ids.size >= min).map(([r]) => r);
}
/** Words they peeked at or skipped in several sessions, away from the mix-ups already found: nothing there points to another ayah. */
export function findStuck(d: Data, mixups: Mixup[], min = MIN_SESSIONS): Mixup[] {
  const out: Mixup[] = [];
  for (const [ayah, list] of d.mistakes) {
    const recited = new Set(d.visits.get(ayah)?.map((v) => v.session)), taken = mixups.filter((m) => m.ayah === ayah).map((m) => INDEX.get(m.ref)!);
    const byWord = new Map<number, Set<string>>();
    for (const m of list) if (STUCK.includes(m.kind) && recited.has(m.session)) for (const r of m.refs) if (ayahOf(r) === ayah) (byWord.get(INDEX.get(r)!) ?? byWord.set(INDEX.get(r)!, new Set()).get(INDEX.get(r)!)!).add(m.session);
    const words = [...byWord].filter(([i, ids]) => ids.size >= min && !taken.some((t) => Math.abs(t - i) <= NEAR)).sort((a, b) => b[1].size - a[1].size);
    while (words.length) {
      const [at, ids] = words.shift()!, h = split(d, ayah, ids), [r, b] = [wrong(h.recent), wrong(h.before)];
      for (let k = words.length - 1; k >= 0; k--) if (Math.abs(words[k][0] - at) <= NEAR) words.splice(k, 1);
      out.push({ ayah, ref: WORDS[at].ref, history: h, heard: [], score: score(h, r, b) });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
/** Went wrong before and hardly does now: worth a word of encouragement, not work. */
export const isNearlyFixed = (h: History) => wrong(h.before) + wrong(h.recent) >= 3 && h.recent.length >= 5
  && (trend(h).trend === 'right' || (trend(h).trend === 'better' && wrong(h.recent) / h.recent.length <= 0.25));

/** Every recitation of the ayah, oldest first: `before` ends with the last mistake of any kind at or near these words, `since` is all right. */
export interface Past { before: Dot[]; since: Dot[] }
export function past(all: Data, ayah: string, weak: string[]): Past {
  const at = weak.map((r) => INDEX.get(r)!), near = (r: string) => at.some((i) => Math.abs(i - INDEX.get(r)!) <= NEAR);
  const bad = new Set((all.mistakes.get(ayah) ?? []).filter((m) => m.refs.some((r) => ayahOf(r) === ayah && near(r))).map((m) => m.session));
  const dots = (all.visits.get(ayah) ?? []).map((v) => ({ at: v.at, isWrong: bad.has(v.session) })), last = dots.findLastIndex((x) => x.isWrong);
  return { before: dots.slice(0, last + 1), since: dots.slice(last + 1) };
}
/** Used to go wrong and is right now: 5 right in a row, on 3 days or more, over 2 weeks or more, still recited lately, and a run that chance alone would rarely give. */
export function isSolved({ before, since }: Past, now: number): boolean {
  if (wrong(before) < MIN_SESSIONS || since.length < 5) return false;
  const days = new Set(since.map((x) => Math.floor(x.at / DAY))).size, luck = (1 - wrong(before) / before.length) ** since.length;
  return days >= 3 && since.at(-1)!.at - before.at(-1)!.at >= 14 * DAY && now - since.at(-1)!.at < WINDOW_DAYS * DAY && luck <= 0.1;
}
/** Mix-ups from any time that are solved now, the ones that went wrong most often first. `all` covers every recitation, not only 90 days. */
export function findSolved(all: Data): (Mixup & { past: Past })[] {
  const mixups = findMixups(all);
  return [...mixups, ...findStuck(all, mixups)].map((m) => ({ ...m, past: past(all, m.ayah, [m.ref]) })).filter((m) => isSolved(m.past, all.now)).sort((a, b) => wrong(b.past.before) - wrong(a.past.before));
}
