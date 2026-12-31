// What teachers and scholars say about telling similar ayahs apart, from two free collections that need no account:
//   raed-alshehri.github.io/mutashabihat          short rules for people who memorize, many from «بهجة النظر» and «الضبط بالتقعيد»
//   github.com/ahmadjz/quran-mutashabihat (CC0)   the reasons given in four classical books, with the page
// Whole files are downloaded and searched here, so no ayah or word of the person's is sent anywhere.
// Run: node engine/rules.ts 7:123/20:71 7:26/7:57    what is said about ayahs that get mixed up with each other
//      node engine/rules.ts 7:123                    everything about one ayah
const RULES = 'https://raed-alshehri.github.io/mutashabihat', REASONS = 'https://raw.githubusercontent.com/ahmadjz/quran-mutashabihat/v10/export/mutashabihat.json';
const BOOKS: Record<string, string> = { bahja: 'بهجة النظر لنيرة الطهطاوي', dabt: 'الضبط بالتقعيد لفواز الحنين' };
const MAX_REASONS = 6, MAX_ALONE = 5, MAX_QUOTE = 220;

interface Card { id: number; lessons: { title: string; explanation: string; book: { book: string; page: number }[] }[]; verses: { surah_number: number; number: number }[] }
interface Entry { id: string; members: { ayah: string }[]; explanations?: { ayahs: string[]; source_id: string; summary: string; quote?: string }[]; sources: { id: string; ref: string; locator: string }[] }
export type Get = (url: string) => Promise<unknown>;

const get: Get = async (url) => {
  const reply = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!reply.ok) throw new Error(`the site answered ${reply.status}`);
  return reply.json();
};
const flat = (text: string) => text.replace(/\*\*/g, '').replace(/\s*\n\s*/g, ' / ').trim();
const surahOf = (ayah: string) => ayah.split(':')[0];

function fromCards(cards: Card[], ayahs: string[], max: number): string[] {
  const found = cards.map((c) => ({ ...c, on: c.verses.map((v) => `${v.surah_number}:${v.number}`) })).filter((c) => ayahs.every((a) => c.on.includes(a)));
  return found.slice(0, max).flatMap((c) => c.lessons.map((l) => {
    const pages = l.book.filter((b) => BOOKS[b.book]).map((b) => `${BOOKS[b.book]}، ص ${b.page}`);
    return `  RULE ${flat(l.explanation)}\n    on ${c.on.join(', ')}; ${RULES}/#${surahOf(ayahs[0])}; ${pages.length ? `see ${[...new Set(pages)].join('; ')}` : 'the site\'s own rule, from no book'}`;
  }));
}
function fromBooks(entries: Entry[], ayahs: string[]): string[] {
  const found = entries.filter((e) => ayahs.every((a) => e.members.some((m) => m.ayah === a)));
  const said = found.flatMap((e) => (e.explanations ?? []).filter((x) => x.ayahs.includes(ayahs[0])).map((x) => ({ ...x, source: e.sources.find((s) => s.id === x.source_id) })));
  // Reasons that compare the very ayahs asked about come first.
  const both = (x: { ayahs: string[] }) => ayahs.filter((a) => x.ayahs.includes(a)).length;
  return said.sort((a, b) => both(b) - both(a)).slice(0, MAX_REASONS).map((x) => `  REASON ${flat(x.summary)}\n    on ${x.ayahs.join(', ')}; ${x.source ? `${x.source.ref.split('،').slice(0, 2).join('،')}, ${x.source.locator}` : x.source_id}${x.quote && x.quote.length <= MAX_QUOTE ? `\n    the author's words: ${flat(x.quote)}` : ''}`);
}

export async function rules(args: string[], from: Get = get): Promise<string> {
  const asked = args.map((a) => a.split('/')), wrong = args.find((_, n) => !asked[n].every((a) => /^\d+:\d+$/.test(a)));
  if (wrong) throw new Error(`write ayahs as 7:39, or 7:123/20:71 for a pair, not ${wrong}`);
  const failed: string[] = [], load = async <T>(url: string): Promise<T[]> => {
    try { const data = await from(url); return (Array.isArray(data) ? data : (data as { entries: T[] }).entries) ?? []; } catch (e) { failed.push(`Could not read ${new URL(url).hostname} (${(e as Error).message}). Go on without it.`); return []; }
  };
  const surahs = [...new Set(asked.map((a) => surahOf(a[0])))];
  const [entries, ...lists] = await Promise.all([load<Entry>(REASONS), ...surahs.map((s) => load<Card>(`${RULES}/s/${s}.json`))]);
  const cards = new Map(surahs.map((s, n) => [s, lists[n] as Card[]]));
  const parts = asked.map((ayahs) => {
    const here = cards.get(surahOf(ayahs[0]))!, lines = [...fromCards(here, ayahs, Infinity), ...fromBooks(entries, ayahs)];
    if (lines.length || ayahs.length === 1) return `${ayahs.join(' and ')}: ${lines.length || 'nothing'} found\n${lines.join('\n')}`.trim();
    const alone = fromCards(here, [ayahs[0]], MAX_ALONE);
    return `${ayahs.join(' and ')}: nothing on the two together${alone.length ? `; rules on ${ayahs[0]} with other ayahs:\n${alone.join('\n')}` : ''}`;
  });
  return [...failed, ...parts].join('\n\n');
}
if (import.meta.main) {
  const args = process.argv.slice(2);
  try { if (!args.length) throw new Error('Usage: node engine/rules.ts 7:123/20:71 7:39'); console.log(await rules(args)); } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
}
