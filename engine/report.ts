// The page that says what keeps going wrong and how to fix it. The numbers and all ayah text come from the code; the AI agent writes the
// titles and hints in data/what-to-fix.json, and names words as "surah:ayah:word" or "surah:ayah:first-last".
// Run: node engine/report.ts find [count]        the mix-ups of the last 90 days, most pressing first, then the nearly fixed ones
//      node engine/report.ts look "<words>" ...  every place in the Quran with these words (check each "only here" with this)
//      node engine/report.ts read 10:93-96       ayahs with their word numbers
//      node engine/report.ts build               checks the notes, adds what each ayah means from a published work, and writes data/what-to-fix.html
//      node engine/report.ts open                opens that page in their browser
// One section, with its own notes and page in data/ ("find" prints their names):
//      node engine/report.ts find 25 --section 2:142-252   (or 7, 78-114, 2:142-3:92, juz 30, pages 50-60)
//      node engine/report.ts build --section 2:142-252
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { change, compare, findMixups, findPassages, findSolved, findStuck, history, isNearlyFixed, isSolved, past, prepare, trend, weakRefs, wrong, type Data, type Dot, type History, type Mixup as Found, type Passage, type Rate } from './mixups.ts';
import { AYAHS, INDEX, WORDS, arabicDigits, surahName, textOf } from './quran.ts';
import { openInBrowser } from './open.ts';
import { sectionOf, takeSection } from './section.ts';
import { findPhrase } from './similar.ts';
import { dataPath, loadImported, type Imported, type Meaning } from './store.ts';
import { meanings } from './tafsir.ts';

/** An ayah that goes wrong. `said`: the wrong words as `find` prints them. `from`: the same words in the Quran, where they do belong. */
export interface Place { ayah: string; weak: string[]; said: string[]; from?: string; /** instead of "You say …" */ note?: string; /** the part to show of a long ayah */ words?: string }
export interface Similar { heading?: string; /** the words these places share: the page counts them. Up to 5 places are all shown; of more, a few are shown and the rest listed */ phrase: string; places: { words: string; weak: string[] }[] }
/** A short quote from a book or a teacher, in Arabic, with its Quran words as references. */
export interface Quote { text: string; source: string; url?: string }
export interface MixupNote { /** on a section page: do similar ayahs cause it? */ isMutashabih?: boolean; title: string; places: Place[]; hints: string[]; quote?: Quote; more?: string[]; similar: Similar[]; recite: string[] }
/** On the main page: nearly fixed in these three months. On a section page: used to go wrong at any time, and is right now; `wrong` may be left out if they only peeked or skipped. */
export interface FixedNote { ayah: string; /** such as which part of the ayah this is, when another part still goes wrong */ note?: string; right: string; wrong?: string; said: string[]; quote?: Quote }
/** Ayahs in a row that go wrong: `ayahs` as `find` prints it, such as "6:138-146". */
export interface PassageNote { ayahs: string; hints: string[] }
export interface Notes { lang: 'ar' | 'en'; passages?: PassageNote[]; /** a page for one section, such as "7", "2:142-252" or "juz 30" */ section?: string; mixups: MixupNote[]; fixed: FixedNote[] }

const FIRST = 5, MAX_MIXUPS = 12, MAX_HINTS = 3, LONG_AYAH = 32, MAX_RECITE = 12, MAX_EXAMPLES = 5, MAX_PHRASE_EXAMPLES = 3, MAX_REFS = 20, MAX_QUOTE = 220, ENOUGH = 8, MAX_SOLVED = 5, MAX_PAST_DOTS = 20, MAX_PASSAGES = 2, MAX_WORST = 3;

/** "10:94:5-6" as word indexes. */
function range(text: string): [number, number] {
  const m = /^(\d+:\d+):(\d+)(?:-(\d+))?$/.exec(text), a = m && INDEX.get(`${m[1]}:${m[2]}`), b = m && INDEX.get(`${m[1]}:${m[3] ?? m[2]}`);
  if (a === undefined || a === null || b === undefined || b === null || b < a || WORDS[b].isMarker) throw new Error(`no such words: ${text}`);
  return [a, b];
}
const refsOf = (text: string) => { const [a, b] = range(text); return WORDS.slice(a, b + 1).map((w) => w.ref); };
const phrasePlaces = (ref: string) => { const [a, b] = range(ref); return findPhrase(WORDS.slice(a, b + 1).map((w) => w.modern).join(' ')); };
const ayahOf = (text: string) => text.split(':').slice(0, 2).join(':');
const lastWord = (ayah: string) => { let i = INDEX.get(`${ayah}:1`)!; while (!WORDS[i + 1].isMarker) i++; return i; };
/** "10:93-96" as ayah keys. */
function ayahRange(text: string): string[] {
  const m = /^(\d+):(\d+)(?:-(\d+))?$/.exec(text);
  const out = m ? Array.from({ length: Math.max(0, Number(m[3] ?? m[2]) - Number(m[2]) + 1) }, (_, i) => `${m[1]}:${Number(m[2]) + i}`) : [];
  if (!out.length || out.some((a) => !INDEX.has(`${a}:1`))) throw new Error(`no such ayahs: ${text}`);
  return out;
}

/** Were these words said there in two sessions or more, at any time? */
const wasSaid = (all: Data, ayah: string, said: string[], weak: string[]) => said.length > 0 && wrong(history(all, ayah, said, weak).dots) >= 2;

/** With few recitations, as in some sections, what went wrong twice has to do. */
const passagesOf = (d: Data, isSection: boolean) => { const often = findPassages(d); return often.length || !isSection ? often : findPassages(d, 2); };

/** What is wrong with the notes, in words the agent can act on. `all` is every recitation, for what used to go wrong. */
export function problems(notes: Notes, data: Data, all: Data = data): string[] {
  const out: string[] = [];
  const attempt = <T>(where: string, run: () => T): T | undefined => { try { return run(); } catch (e) { out.push(`${where}: ${(e as Error).message}`); return undefined; } };
  const text = (where: string, value: unknown) => {
    if (typeof value !== 'string' || !value.trim()) { out.push(`${where}: is empty`); return; }
    const own = value.replace(/\{[^}]*\}/g, (ref) => { attempt(where, () => range(ref.slice(1, -1))); return ''; });
    // Arabic notes are ordinary Arabic, so typed ayah text can only be caught by its vowel marks there.
    if (notes.lang === 'ar' ? /[\u064b-\u0652]{1}[\u0621-\u064a]+[\u064b-\u0652]/.test(own) : /[\u0621-\u064a]{2}/.test(own)) out.push(`${where}: has typed Quran words; write them as {surah:ayah:word}`);
  };
  const quote = (where: string, q?: Quote) => {
    if (!q) return;
    if (!q.text?.trim() || !q.source?.trim()) { out.push(`${where} quote: needs "text" and "source"`); return; }
    const own = q.text.replace(/\{[^}]*\}/g, (ref) => { attempt(`${where} quote`, () => range(ref.slice(1, -1))); return ''; });
    if (/[\u064b-\u0652][\u0621-\u064a]+[\u064b-\u0652]/.test(own)) out.push(`${where} quote: has typed Quran words; write them as {surah:ayah:word}`);
    if (own.length > MAX_QUOTE) out.push(`${where} quote: is long; keep the sentence that settles it, ${MAX_QUOTE} letters at most`);
    if (q.url && !/^https:\/\//.test(q.url)) out.push(`${where} quote: "url" must start with https://`);
  };
  const explained = [...(notes.passages ?? []).map((p) => [p, p.ayahs]), ...(notes.mixups ?? []).flatMap((m) => [...m.places.map((p) => [p, p.ayah]), ...m.similar.flatMap((s) => s.places.map((p) => [p, p.words]))]), ...(notes.fixed ?? []).map((f) => [f, f.ayah])].filter(([x]) => 'about' in (x as object)).map(([, where]) => where);
  if (explained.length) out.push(`"about" explains an ayah in your own words; remove it, the page shows a published meaning: ${[...new Set(explained)].join(', ')}`);
  const inScope = notes.section ? attempt('section', () => sectionOf(notes.section!).has) : undefined;
  if (!['ar', 'en'].includes(notes.lang)) out.push('lang: must be "ar" or "en"');
  if (!notes.mixups?.length || notes.mixups.length > MAX_MIXUPS) out.push(`mixups: write 1 to ${MAX_MIXUPS}`);
  if ((notes.passages?.length ?? 0) > MAX_PASSAGES) out.push(`passages: ${MAX_PASSAGES} at most`);
  if (notes.passages?.length) {
    const known = passagesOf(data, !!notes.section).map((p) => p.range);
    for (const p of notes.passages) {
      if (!known.includes(p.ayahs)) out.push(`passage ${p.ayahs}: is not one that "find" lists under WEAK PASSAGES; copy its ayahs from there`);
      if (!p.hints?.length || p.hints.length > MAX_HINTS) out.push(`passage ${p.ayahs}: write 1 to ${MAX_HINTS} hints`);
      p.hints?.forEach((h, i) => text(`passage ${p.ayahs} hint ${i + 1}`, h));
    }
  }
  (notes.mixups ?? []).forEach((m, n) => {
    const at = `mix-up ${n + 1}`, shown = new Set([...m.places.map((p) => p.ayah), ...m.similar.flatMap((s) => s.places.map((p) => ayahOf(p.words)))]);
    text(`${at} title`, m.title);
    if (notes.section && typeof m.isMutashabih !== 'boolean') out.push(`${at}: say in "isMutashabih" whether similar ayahs cause it, true or false`);
    if (m.isMutashabih === true && !m.similar.length && m.places.length < 2) out.push(`${at}: is marked as mutashabihat, so show the ayah it is confused with in "similar"`);
    if (m.isMutashabih === false && m.similar.length) out.push(`${at}: has similar places, so it is mutashabihat; set "isMutashabih" to true or leave them out`);
    if (!m.places.length) out.push(`${at}: has no places`);
    if (!m.hints.length || m.hints.length > MAX_HINTS) out.push(`${at}: write 1 to ${MAX_HINTS} hints, and put the rest in "more"`);
    [...m.hints, ...(m.more ?? [])].forEach((h) => text(`${at} hint`, h));
    quote(at, m.quote);
    const recited = attempt(`${at} recite`, () => m.recite.flatMap(ayahRange)) ?? [];
    if (recited.length > MAX_RECITE) out.push(`${at} recite: ${recited.length} ayahs is too much; ${MAX_RECITE} at most`);
    for (const p of m.places) {
      const here = `${at}, ${p.ayah}`;
      if (inScope && !inScope(p.ayah)) out.push(`${here}: is outside ${notes.section}`);
      if (!p.from && p.said.length) out.push(`${here}: "said" needs "from", where those words really are`);
      if (p.note) text(`${here} note`, p.note);
      if (!recited.includes(p.ayah)) out.push(`${here}: is not in "recite"`);
      const weak = attempt(here, () => p.weak.flatMap(refsOf));
      if (!weak) continue;
      if (!weak.length || weak.some((r) => ayahOf(r) !== p.ayah)) { out.push(`${here}: "weak" must be words of this ayah`); continue; }
      const shownWords = p.words && attempt(here, () => refsOf(p.words!));
      if (shownWords && !weak.every((r) => shownWords.includes(r))) out.push(`${here}: "words" leaves out a weak word`);
      if (!p.words && WORDS[lastWord(p.ayah)].word > LONG_AYAH) out.push(`${here}: is long, so give "words", the part to show`);
      const h = history(data, p.ayah, p.said, weak);
      if (wrong(h.before) + wrong(h.recent) < 2) out.push(p.said.length ? `${here}: "said" was not heard there twice in the last 90 days; copy it from "find"` : `${here}: they did not peek at or skip these words twice in the last 90 days; use the ones "find" shows`);
      if (p.from && attempt(here, () => range(p.from!)) && !shown.has(ayahOf(p.from))) out.push(`${here}: they say the words of ${p.from}, but the page never shows that ayah; add it to "similar"`);
    }
    m.similar.forEach((s) => {
      if (!s.phrase) { out.push(`${at}: a similar group has no "phrase"; give the words its places share, so the page can say how many there are`); return; }
      if (s.heading) text(`${at} similar heading`, s.heading);
      const found = attempt(at, () => phrasePlaces(s.phrase)), all = new Set(found ? found.map(([a]) => ayahOf(WORDS[a].ref)) : []);
      const isMany = all.size > MAX_EXAMPLES, max = isMany ? MAX_PHRASE_EXAMPLES : MAX_EXAMPLES, missing = [...all].filter((a) => !s.places.some((p) => ayahOf(p.words) === a));
      if (found && !isMany && missing.length) out.push(`${at}: ${s.phrase} comes in only ${all.size} ayahs, so show them all; add ${missing.join(', ')}`);
      if (s.places.length > max) out.push(`${at}: ${s.places.length} similar places in one group; ${max} at most${isMany ? ', the page lists the rest' : ''}`);
      for (const p of s.places) {
        const words = attempt(at, () => refsOf(p.words)), weak = attempt(at, () => p.weak.flatMap(refsOf));
        if (words && weak && (!weak.length || !weak.every((r) => words.includes(r)))) out.push(`${at}, ${p.words}: "weak" must be some of these words`);
        const ends = attempt(at, () => range(p.words));
        if (found && ends && !found.some(([a, b]) => a >= ends[0] && b <= ends[1])) out.push(`${at}, ${p.words}: does not contain the phrase ${s.phrase}`);
      }
    });
  });
  if (notes.section && (notes.fixed?.length ?? 0) > MAX_SOLVED) out.push(`fixed: ${MAX_SOLVED} at most`);
  for (const f of notes.fixed ?? []) {
    const here = `fixed ${f.ayah}`;
    if (f.note) text(`${here} note`, f.note);
    quote(here, f.quote);
    if (f.wrong) attempt(here, () => range(f.wrong!)); else if (!notes.section || f.said.length) out.push(`${here}: needs "wrong", where the words they said really are`);
    const right = attempt(here, () => refsOf(f.right));
    if (!right) continue;
    if (ayahOf(f.right) !== f.ayah) out.push(`${here}: "right" must be words of this ayah`);
    else if (notes.section) {
      if (inScope && !inScope(f.ayah)) out.push(`${here}: is outside ${notes.section}`);
      if (!isSolved(past(all, f.ayah, right), all.now)) out.push(`${here}: is not clearly right by now; use what "find" lists under USED TO GO WRONG`);
      if (f.wrong && !wasSaid(all, f.ayah, f.said, right)) out.push(`${here}: "said" was not heard there twice; copy it from "find"`);
      if (notes.mixups?.some((m) => m.places.some((p) => p.ayah === f.ayah && p.weak.some((w) => { const a = attempt(here, () => range(w)), b = range(f.right); return a && a[0] <= b[1] + 3 && a[1] >= b[0] - 3; })))) out.push(`${here}: these words are also in the mix-ups; keep one of the two`);
    } else if (!isNearlyFixed(history(data, f.ayah, f.said, right))) out.push(`${here}: is not nearly fixed; leave it out or make it a mix-up`);
  }
  return out;
}

const LABELS = {
  en: {
    months: ['First month', 'Second month', 'Last month'], of: (a: number, b: number) => (b ? `${a} of ${b} wrong` : 'not recited'),
    trend: { always: 'Wrong every time', right: (n: number) => `Right the last ${n} times`, still: 'Still wrong', worse: 'Worse', better: 'Better', same: 'No change' },
    title: 'What to fix', headline: { better: (n: number) => `Last month was better, but ${n === 1 ? 'this mix-up is' : `these ${n} mix-ups are`} still there`, worse: (n: number) => `More went wrong last month. ${n === 1 ? 'Start with this mix-up' : `Start with these ${n} mix-ups`}`, same: (n: number) => (n === 1 ? 'This mix-up keeps coming back' : `These ${n} mix-ups keep coming back`) },
    section: (name: string) => `Revising ${name}`, stuck: (x: string) => `You peek at or skip ${x}`, mutashabih: 'Mutashabihat: you mix these up with other ayahs', other: 'Not mutashabihat: the words just don\'t come',
    sum: (all: number, similar: number) => (similar === all ? `${all === 1 ? 'This mistake keeps' : `These ${all} mistakes keep`} coming back, and ${all === 1 ? 'it comes' : 'all of them come'} from mutashabihat.` : !similar ? `${all === 1 ? 'This mistake keeps' : `These ${all} mistakes keep`} coming back. ${all === 1 ? 'It does not come' : 'None of them come'} from mutashabihat.` : `These ${all} mistakes keep coming back. ${similar} of them come${similar === 1 ? 's' : ''} from mutashabihat.`),
    few: 'You recited these ayahs only a few times in the three months, so take this as a sign and not a habit.',
    passages: 'Start with these passages', row: (n: number) => `${n} weak ayahs in a row`, piece: 'Here one ayah after another goes wrong, so revise each passage as one piece.', often: 'How often an ayah here went wrong', worst: 'Weakest: ', single: 'Then these mix-ups',
    progress: 'Ayahs with a mistake', same: 'Counting only the ayahs you recited in all three months.',
    until: (from: string, to: string) => `Three months, from ${from} to ${to}.`,
    table: 'By surah', up: 'Improved most', flat: 'Not improving',
    places: (x: string, n: number) => (n === 1 ? `${x} comes in only one place.` : `${x} comes in ${n <= MAX_EXAMPLES ? 'only ' : ''}${n} places.`), rest: 'The rest:', comma: ', ',
    both: 'Show ', and: ' and ', first: 'Fix these first', then: 'After those', fixed: 'Nearly fixed, just keep reciting them',
    solved: 'You used to get these wrong, and now you get them right', solvedSum: (n: number) => `You now get ${n === 1 ? 'one thing' : `${n} things`} right that you used to get wrong.`, see: 'See below', past: `This part looks at all your recitations, not only three months, and draws the last ${MAX_PAST_DOTS}.`,
    was: (a: number, b: number, day: string, n: number) => `Up to ${day}, something went wrong at these words ${a} of ${b} times. Since then you got them right all ${n} times.`, used: (x: string) => `You sometimes said ${x}`, instead: (x: string) => `The right words: ${x}`, usedStuck: (x: string) => `You sometimes skipped or peeked at ${x}`,
    advice: 'Read the hint, start an ayah earlier, and recite it on three different days within ten.', wrong: 'you made this mistake', right: 'you didn\'t. The newest is on the right.',
    say: (x: string) => `You say ${x}`, hint: 'Hint', similar: 'The similar places', more: 'More', recite: 'Recite: ', join: ', then ', not: (a: string, b: string) => `It is ${a}, not ${b}`,
    caught: 'The counts include slips you corrected yourself while reciting. The hints were written by AI, so check them if something reads wrong.',
    meaning: 'The meaning', source: 'The meanings are copied unchanged from: ',
  },
  ar: {
    months: ['الشهر الأول', 'الشهر الثاني', 'الشهر الأخير'], of: (a: number, b: number) => (b ? `${arabicDigits(a)} خطأ من ${arabicDigits(b)}` : 'لم تُقرأ'),
    trend: { always: 'خطأ في كل مرة', right: (n: number) => `صحيحة آخر ${arabicDigits(n)} ${n > 10 ? 'مرة' : 'مرات'}`, still: 'ما زال الخطأ', worse: 'أسوأ', better: 'أفضل', same: 'لم يتغير' },
    title: 'ما الذي تصلحه', headline: { better: () => 'شهرك الأخير أفضل، لكن هذه الأخطاء ما زالت تتكرر', worse: () => 'زادت الأخطاء في الشهر الأخير، فابدأ بهذه', same: () => 'هذه الأخطاء ما زالت تتكرر' },
    section: (name: string) => `مراجعة ${name}`, stuck: (x: string) => `تتوقف عند ${x} أو تتركها`, mutashabih: 'من المتشابهات: تختلط عليك بآيات أخرى', other: 'ليست من المتشابهات: الكلمة لا تحضرك فقط',
    sum: (all: number, similar: number) => `الأخطاء المتكررة: ${arabicDigits(all)}، منها ${arabicDigits(similar)} من المتشابهات.`,
    few: 'قرأت هذه الآيات مرات قليلة في الأشهر الثلاثة، فهذه علامة وليست عادة.',
    passages: 'ابدأ بهذه المقاطع', row: (n: number) => `آيات ضعيفة متتالية: ${arabicDigits(n)}`, piece: 'هنا تتوالى الأخطاء آية بعد آية، فراجع كل مقطع كقطعة واحدة.', often: 'نسبة الخطأ في آيات المقطع', worst: 'الأضعف: ', single: 'ثم هذه الأخطاء',
    progress: 'الآيات التي فيها خطأ', same: 'في الآيات التي قرأتها في الأشهر الثلاثة فقط.',
    until: (from: string, to: string) => `ثلاثة أشهر، من ${from} إلى ${to}.`,
    table: 'حسب السورة', up: 'الأكثر تحسنًا', flat: 'لم تتحسن',
    places: (x: string, n: number) => `عدد مواضع ${x} في القرآن: ${arabicDigits(n)}.`, rest: 'وباقي المواضع:', comma: '، ',
    both: 'اعرض ', and: ' و', first: 'ابدأ بهذه', then: 'ثم هذه', fixed: 'أوشكت على إتقانها، واصل قراءتها فقط',
    solved: 'كنت تخطئ فيها، والآن تقرؤها صحيحة', solvedSum: (n: number) => `مواضع كنت تخطئ فيها وصارت صحيحة: ${arabicDigits(n)}.`, see: 'اعرضها', past: `هذا الجزء من كل قراءاتك لا من ثلاثة أشهر فقط، والمرسوم آخر ${arabicDigits(MAX_PAST_DOTS)} قراءة.`,
    was: (a: number, b: number, day: string, n: number) => `حتى ${day}: ${arabicDigits(a)} خطأ من ${arabicDigits(b)}. ومنذ ذلك الحين صحيحة في كل المرات: ${arabicDigits(n)}.`, used: (x: string) => `كنت تقول أحيانًا ${x}`, instead: (x: string) => `الصواب ${x}`, usedStuck: (x: string) => `كنت تتوقف أحيانًا عند ${x} أو تتركها`,
    advice: 'اقرأ التلميح، وابدأ من الآية التي قبلها، وأعدها في ثلاثة أيام مختلفة خلال عشرة أيام.', wrong: 'أخطأت هنا', right: 'لم تخطئ. الأحدث على اليسار.',
    say: (x: string) => `تقول ${x}`, hint: 'تلميح', similar: 'المواضع المتشابهة', more: 'المزيد', recite: 'اقرأ: ', join: '، ثم ', not: (a: string, b: string) => `الصواب ${a} وليس ${b}`,
    caught: 'يشمل العدد أخطاء صححتها بنفسك أثناء القراءة. التلميحات كتبها الذكاء الاصطناعي، فراجعها إن بدا فيها شيء غير صحيح.',
    meaning: 'المعنى', source: 'المعاني منقولة بنصها من: ',
  },
};

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const mushaf = (from: number, to: number, weak: ReadonlySet<string> = new Set()) => textOf(from, to, weak).replace(/ ?[\u06D6-\u06DC]+(\*\*)?$/, '$1').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
/** A whole ayah with its number. */
const mushafAyah = (a: string, weak: ReadonlySet<string>) => `${textOf(INDEX.get(`${a}:1`)!, lastWord(a), weak).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')} <span class="no">﴿${arabicDigits(a.split(':')[1])}﴾</span>`;
/** Text with Quran words in it. Each Arabic piece stays in one block with the punctuation after it, so an English line cannot break it in two. */
const inline = (text: string) => escape(text)
  .replace(/[\u0621-\u06ED]+(?: [\u0621-\u06ED]+)*/g, (s) => (/[a-z]{3}/i.test(text) ? `<bdi lang="ar">${s}</bdi>` : s))
  .replace(/\{([^}]+)\}/g, (_, ref) => `<bdi lang="ar">${mushaf(...range(ref))}</bdi>`)
  .replace(/(<bdi lang="ar">(?:(?!<\/bdi>).)*<\/bdi>)([.,:;?!)]+)/g, '<span class="one">$1$2</span>');

/** Every ayah whose text the page shows with its meaning. */
export function explainedAyahs(notes: Notes): string[] {
  return [...new Set([...(notes.passages ?? []).flatMap((p) => ayahRange(p.ayahs)), ...notes.mixups.flatMap((m) => [...m.places.map((p) => p.ayah), ...m.similar.flatMap((s) => s.places.map((p) => ayahOf(p.words)))]), ...(notes.fixed ?? []).flatMap((f) => [f.ayah, ayahOf(f.wrong ?? f.right)])])];
}

export function render(notes: Notes, data: Data, everything: Data = data, known: Meaning[] = []): string {
  const { lang } = notes, t = LABELS[lang], num = (n: number | string) => (lang === 'ar' ? arabicDigits(n) : String(n));
  const day = (at: number) => new Date(at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' });
  const fullDay = (at: number) => new Date(at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const name = (ayah: string) => { const [s, a] = ayah.split(':'); return `${surahName(Number(s), lang)} ${num(a.replace('-', '–'))}`; };
  const arabic = (html: string) => `<p class="ar" lang="ar" dir="rtl">${html}</p>`;
  const byAyah = new Map(known.map((m) => [m.ayah, m]));
  /** The published words as they are, with their footnotes. */
  const meaning = (ayah: string, label = '') => { const m = byAyah.get(ayah); return m ? `<p class="mean">${label}${escape(m.text)}</p>${m.footnotes ? `<p class="note">${escape(m.footnotes)}</p>` : ''}` : ''; };
  const meaningFold = (ayahs: string[]) => { const all = ayahs.map((a) => meaning(a, ayahs.length > 1 ? `<b>${num(a.split(':')[1])}</b> ` : '')).join(''); return all && `<details><summary>${t.meaning}</summary>${all}</details>`; };
  const dotted = (dots: Dot[]) => `<span class="dots" aria-hidden="true">${dots.map((d) => `<i${d.isWrong ? ' class="x"' : ''} title="${day(d.at)}: ${d.isWrong ? '✗' : '✓'}"></i>`).join('')}</span>`;
  const row = (label: string, dots: Dot[]) => `<div class="row"><span>${label}</span>${dotted(dots)}<span>${t.of(wrong(dots), dots.length)}</span></div>`;
  const counts = (ayah: string, h: History) => {
    const now = trend(h), label = now.trend === 'right' ? t.trend.right(now.lastRight) : t.trend[now.trend];
    return `<p class="w"><b>${name(ayah)}</b><span>${label}</span></p>${h.months.map((m, n) => row(t.months[n], m)).join('')}`;
  };
  const place = (p: Place) => {
    const weak = new Set(p.weak.flatMap(refsOf)), [a, b] = p.words ? range(p.words) : [INDEX.get(`${p.ayah}:1`)!, lastWord(p.ayah)];
    return `<div class="slip">${counts(p.ayah, history(data, p.ayah, p.said, [...weak]))}${arabic(mushaf(a, b, weak))}<p class="say">${p.note ? inline(p.note) : p.from ? t.say(inline(`{${p.from}}`)) : t.stuck(p.weak.map((w) => inline(`{${w}}`)).join(t.comma))}</p>${meaningFold([p.ayah])}</div>`;
  };
  const quoted = (q?: Quote) => (q ? `<blockquote dir="rtl"><p lang="ar">${inline(q.text)}</p><cite>${q.url ? `<a href="${escape(q.url)}" target="_blank" rel="noreferrer"><bdi>${escape(q.source)}</bdi></a>` : `<bdi>${escape(q.source)}</bdi>`}</cite></blockquote>` : '');
  const similar = (m: MixupNote) => {
    const example = (p: Similar['places'][number]) => {
      const [a, b] = range(p.words), ayah = ayahOf(p.words), weak = new Set(p.weak.flatMap(refsOf)), first = INDEX.get(`${ayah}:1`)!, last = lastWord(ayah);
      return `<details class="ex"><summary dir="rtl"><span lang="ar">${a > first ? '… ' : ''}${mushaf(a, b, weak)}${b < last ? ' …' : ''}</span> <bdi class="ref">[${name(ayah)}]</bdi></summary>${a > first || b < last ? arabic(mushaf(first, last, weak)) : ''}${meaning(ayah)}</details>`;
    };
    const group = (s: Similar) => {
      const all = phrasePlaces(s.phrase).map(([a]) => ayahOf(WORDS[a].ref)), shown = new Set(s.places.map((p) => ayahOf(p.words)));
      const rest = [...new Set(all)].filter((a) => !shown.has(a)), bySurah = Map.groupBy(rest, (a) => a.split(':')[0]);
      const refs = [...bySurah].map(([surah, ayahs]) => `${surahName(Number(surah), lang)} ${ayahs.map((a) => num(a.split(':')[1])).join(t.comma)}`).join(' · ');
      const heading = [t.places(inline(`{${s.phrase}}`), all.length), s.heading && inline(s.heading)].filter(Boolean).join(' ');
      return `<div class="group"><p>${heading}</p>${s.places.map(example).join('')}${rest.length && rest.length <= MAX_REFS ? `<p class="refs">${t.rest} ${refs}</p>` : ''}</div>`;
    };
    const body = (m.more?.length ? `<ul>${m.more.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>` : '') + m.similar.map(group).join('');
    return body && `<details><summary>${m.similar.length ? t.similar : t.more}</summary>${body}</details>`;
  };
  const recite = (m: MixupNote) => {
    const weak = new Set(m.places.flatMap((p) => p.weak.flatMap(refsOf)));
    const passages = m.recite.map((r) => `<p class="w"><b>${name(r)}</b></p>${arabic(ayahRange(r).map((a) => mushafAyah(a, weak)).join(' '))}`);
    return `<details class="recite"><summary>${t.recite}${m.recite.map(name).join(t.join)}</summary>${passages.join('')}</details>`;
  };
  const bars = (months: (number | null)[]) => months.map((m, n) => `<div class="bar"><span>${t.months[n]}</span><span><i style="width:${m ?? 0}%"></i></span><b>${m === null ? '–' : `${num(m)}%`}</b></div>`).join('');
  const found = notes.passages?.length ? passagesOf(data, !!notes.section) : [];
  const passages = (notes.passages ?? []).map((note) => {
    const p = found.find((x) => x.range === note.ayahs)!, [surah] = note.ayahs.split(':'), share = (dots: Dot[]) => wrong(dots) / dots.length;
    const worst = p.ayahs.toSorted((a, b) => share(b.dots) - share(a.dots) || b.dots.length - a.dots.length).slice(0, MAX_WORST).map((x) => Number(x.ayah.split(':')[1])).sort((a, b) => a - b);
    const text = p.ayahs.map(({ ayah }) => `${mushafAyah(ayah, new Set(weakRefs(data, ayah)))}`).join(' ');
    return `<article><h2>${name(note.ayahs)}</h2><div class="slip"><p class="w"><b>${t.row(p.ayahs.length)}</b><span>${p.ayahs.length > MAX_WORST ? `${t.worst}${worst.map(num).join(t.comma)}` : ''}</span></p><p class="sub">${t.often}</p>${bars(p.months.map((m) => (m.length ? Math.round(100 * share(m)) : null)))}</div><div class="hint"><b>${t.hint}</b>${note.hints.map((h) => `<p>${inline(h)}</p>`).join('')}</div><details class="recite"><summary>${t.recite}${name(`${surah}:${p.ayahs[0].ayah.split(':')[1]}-${p.ayahs.at(-1)!.ayah.split(':')[1]}`)}</summary>${arabic(text)}</details>${meaningFold(p.ayahs.map((x) => x.ayah))}</article>`;
  });
  const inPassage = (m: MixupNote) => m.places.some((x) => notes.passages?.some((note) => isIn(found.find((p) => p.range === note.ayahs)!, x.ayah)));
  // On the main page, mix-ups inside those passages come first. On a section page the mutashabihat come first, each part still in the order of the notes.
  const mixups = notes.section ? [...notes.mixups.filter((m) => m.isMutashabih), ...notes.mixups.filter((m) => !m.isMutashabih)] : [...notes.mixups.filter(inPassage), ...notes.mixups.filter((m) => !inPassage(m))], similars = mixups.filter((m) => m.isMutashabih).length;
  const articles = mixups.map((m, i) => `<article><h2>${num(i + 1)}. ${inline(m.title)}</h2>${m.places.map(place).join('')}<div class="hint"><b>${t.hint}</b>${m.hints.map((h) => `<p>${inline(h)}</p>`).join('')}${quoted(m.quote)}</div>${similar(m)}${recite(m)}</article>`);
  const both = (f: FixedNote) => {
    const weak = new Set([f.right, f.wrong ?? f.right].flatMap(refsOf)), ayahs = [...new Set([f.ayah, ayahOf(f.wrong ?? f.right)])];
    return `<details><summary>${t.both}${ayahs.map(name).join(t.and)}</summary>${ayahs.map((a) => `<p class="w"><b>${name(a)}</b></p>${arabic(mushaf(INDEX.get(`${a}:1`)!, lastWord(a), weak))}${meaning(a)}`).join('')}</details>`;
  };
  const noted = (f: FixedNote) => (f.note ? `<p class="sub">${inline(f.note)}</p>` : '');
  const solved = (f: FixedNote) => {
    const { before, since } = past(everything, f.ayah, refsOf(f.right)), right = inline(`{${f.right}}`);
    return `<div class="slip"><p class="w"><b>${name(f.ayah)}</b><span>${t.trend.right(since.length)}</span></p><p class="past">${dotted([...before, ...since].slice(-MAX_PAST_DOTS))}</p><p class="sub">${t.was(wrong(before), before.length, fullDay(before.at(-1)!.at), since.length)}</p><p class="say">${f.wrong ? `${t.used(inline(`{${f.wrong}}`))}. ${t.instead(right)}` : t.usedStuck(right)}</p>${noted(f)}${quoted(f.quote)}${both(f)}</div>`;
  };
  const fixed = (notes.fixed ?? []).map((f) => notes.section ? solved(f) : `<div class="slip">${counts(f.ayah, history(data, f.ayah, f.said, refsOf(f.right)))}<p class="say">${t.not(inline(`{${f.right}}`), inline(`{${f.wrong}}`))}</p>${noted(f)}${quoted(f.quote)}${both(f)}</div>`);

  const { all, surahs } = compare(data), points = all ? change(all) : 0, mood = points <= -3 ? 'better' : points >= 3 ? 'worse' : 'same';
  const up = surahs.filter((r) => change(r) <= -5).slice(0, 4), flat = surahs.filter((r) => change(r) >= 0).slice(-3);
  const rows = (title: string, list: Rate[]) => (list.length ? `<tr class="g"><th colspan="4" scope="rowgroup">${title}</th></tr>${list.map((r) => `<tr><th scope="row">${surahName(r.surah, lang)}</th>${r.months.map((m) => `<td>${num(m)}%</td>`).join('')}</tr>`).join('')}` : '');
  const table = up.length + flat.length ? `<table><thead><tr><th scope="col">${t.table}</th>${t.months.map((m) => `<th scope="col">${m}</th>`).join('')}</tr></thead><tbody>${rows(t.up, up)}${rows(t.flat, flat)}</tbody></table>` : '';
  const progress = all ? `<figure><figcaption>${t.progress}</figcaption>${bars(all.months)}<p class="sub">${t.same}</p></figure>` : '';
  const part = (title: string, list: string[]) => (list.length ? `<p class="part">${title}</p>${list.join('\n')}` : '');
  const lead = passages.length ? `<p class="part">${t.passages}</p><p class="sub">${t.piece}</p>${passages.join('\n')}` : '';
  const title = notes.section ? t.section(sectionOf(notes.section).title(lang)) : t.title, until = `<p class="sub">${t.until(day(data.now - 89 * 86_400_000), day(data.now))}</p>`;
  const how = `<p class="sub">${t.advice}</p><p class="sub"><span class="dots key"><i class="x"></i></span> ${t.wrong} <span class="dots key second"><i></i></span> ${t.right}</p>`;
  // Most mistakes resting on one or two slips is too little to call a habit.
  const slips = mixups.flatMap((m) => m.places.map((p) => wrong(history(data, p.ayah, p.said, p.weak.flatMap(refsOf)).months.flat()))), few = slips.filter((n) => n < 3).length * 2 > slips.length ? `<p class="sub">${t.few}</p>` : '';
  const top = notes.section ? `<h1>${title}</h1><p class="sub">${t.sum(articles.length, similars)}</p>${fixed.length ? `<p class="sub">${t.solvedSum(fixed.length)} <a href="#fixed">${t.see}</a></p>` : ''}${few}${until}${progress}${lead}${how}${part(t.mutashabih, articles.slice(0, similars))}${part(t.other, articles.slice(similars))}`
    : `<h1>${t.headline[mood](articles.length)}</h1>${until}${progress}${table}${lead}
<p class="part">${passages.length ? t.single : t.first}</p>${how}
${articles.slice(0, FIRST).join('\n')}${part(t.then, articles.slice(FIRST))}`;
  const font = readFileSync(new URL('../web/AmiriQuran.woff2', import.meta.url)).toString('base64'), css = readFileSync(new URL('../web/report.css', import.meta.url), 'utf-8');
  return `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="icon" href="data:,">
<style>@font-face{font-family:"Amiri Quran";src:url(data:font/woff2;base64,${font}) format("woff2")}
${css}</style></head><body><main>
${top}
${fixed.length ? `<p class="part" id="fixed">${notes.section ? t.solved : t.fixed}</p>${notes.section ? `<p class="sub">${t.past}</p>` : ''}<div class="fixed">${fixed.join('')}</div>` : ''}<p class="sub end">${t.caught}${known.length ? ` ${t.source}${[...new Set(known.map((m) => m.source))].map(escape).join(t.comma)}.` : ''}</p>
</main></body></html>
`;
}

const numbered = (from: number, to: number) => WORDS.slice(from, to + 1).map((w) => (w.isMarker ? '' : `${w.word}=${w.text}`)).join(' ');
function printFound(f: Found, counts?: string): string {
  const h = f.history, name = `${surahName(Number(f.ayah.split(':')[0]), 'en')} ${f.ayah.split(':')[1]}`;
  const lines = [`${f.ayah} (${name}) at ${f.ref}: ${counts ?? `wrong ${h.months.map((m) => `${wrong(m)} of ${m.length}`).join(', then ')} in the last month; ${trend(h).trend}`}`, `   ${numbered(INDEX.get(`${f.ayah}:1`)!, lastWord(f.ayah))}`];
  if (!f.heard.length) lines.push(`   peeked at or skipped word ${f.ref.split(':')[2]}, with no other words said there${Number(f.ref.split(':')[2]) <= 2 ? '; it opens the ayah, so the link from the ayah before is weak' : ''}`);
  for (const x of f.heard) {
    lines.push(`   said "${x.text}" in ${x.sessions} sessions (${Object.entries(x.kinds).map(([k, n]) => `${k === 'MISSED_WORDS' ? 'skipped the marked words and went on with this' : k === 'EXTRA_WORDS' ? 'said before the marked word, often instead of it' : 'instead of the marked word'} ${n}`).join(', ')})`);
    for (const m of x.similar) lines.push(`      as in ${m.from} to ${m.to}: ${textOf(INDEX.get(m.from)!, INDEX.get(m.to)!)}`);
    if (!x.similar.length && !x.kinds.MISSED_WORDS) lines.push('      no close match found; use "look" with this word and its neighbours');
  }
  return lines.join('\n');
}

const isIn = (p: Passage, ayah: string) => p.ayahs.some((x) => x.ayah === ayah);
/** Mix-ups inside a weak passage come sooner: fixing one there helps the ayahs around it. */
const IN_PASSAGE = 1.5;
const byPassage = (list: Found[], passages: Passage[]) => { const rank = (f: Found) => f.score * (passages.some((p) => isIn(p, f.ayah)) ? IN_PASSAGE : 1); return list.toSorted((a, b) => rank(b) - rank(a)); };
function printPassages(passages: Passage[]): string {
  const MAX = 6, share = (m: Dot[]) => (m.length ? `${Math.round((100 * wrong(m)) / m.length)}%` : 'not recited');
  return `WEAK PASSAGES, ayahs in a row that each go wrong at least half the time: ${passages.length}${passages.length > MAX ? `, showing ${MAX}` : ''}\n${passages.slice(0, MAX).map((p) => `${p.range} (${surahName(Number(p.range.split(':')[0]), 'en')}): ${p.months.map(share).join(', then ')} in the last month. Wrong, by ayah: ${p.ayahs.map((x) => `${x.ayah.split(':')[1]} ${wrong(x.dots)} of ${x.dots.length}`).join(', ')}`).join('\n')}`;
}

async function main(argv: string[]) {
  const { section, args: [command, ...args] } = takeSection(argv), part = section === undefined ? undefined : sectionOf(section);
  if (command === 'look') {
    const MAX = 40;
    for (const phrase of args) {
      const hits = findPhrase(phrase);
      console.log(`"${phrase}": ${hits.length} places`);
      for (const [a, b] of hits.slice(0, MAX)) console.log(`${WORDS[a].ref}${b > a ? ` to ${WORDS[b].ref}` : ''} (${surahName(WORDS[a].surah, 'en')}): ${textOf(Math.max(0, a - 4), Math.min(WORDS.length - 1, b + 4), new Set(WORDS.slice(a, b + 1).map((w) => w.ref)))}`);
      if (hits.length > MAX) console.log(`and ${hits.length - MAX} more`);
    }
    return;
  }
  if (command === 'read') {
    for (const a of args.flatMap(ayahRange)) console.log(`${a}: ${numbered(INDEX.get(`${a}:1`)!, lastWord(a))}`);
    return;
  }
  const base = part ? `section-${part.slug}` : 'what-to-fix', file = `${base}.json`;
  if (command === 'open') {
    const page = dataPath(`${base}.html`);
    if (!existsSync(page)) throw new Error('This page is not built yet.');
    openInBrowser(page);
    console.log(`Opened ${page}`);
    return;
  }
  if (command !== 'find' && command !== 'build') throw new Error('Usage: node engine/report.ts find [count] | look "<words>" ... | read 10:93-96 | build | open   (find, build and open also take --section 2:142-252)');
  const imported = loadImported();
  if (!imported) throw new Error('No Tarteel data yet. Import an export first.');
  if (command === 'build' && !existsSync(dataPath(file))) throw new Error(`Write data/${file} first.`);
  const notes = command === 'build' ? JSON.parse(readFileSync(dataPath(file), 'utf-8')) as Notes : undefined;
  if (notes && part && sectionOf(notes.section ?? '').slug !== part.slug) throw new Error(`data/${file} needs "section": "${section}"`);
  if (notes && !part && notes.section) throw new Error('These are the notes of one section; build them with --section');
  const scope = part?.has, data = prepare(imported, scope), everything = scope && prepare(imported, scope, Infinity);
  if (part && imported.sessions.some((s) => s.ayahs.length) && !data.visits.size) throw new Error(`Tarteel has not checked a recitation of this in the last three months, so there is nothing to show yet.`);
  if (!data.visits.size) throw new Error('This data does not say which ayahs were recited, so there is nothing to compare. Use the export from Tarteel\'s website.');
  if (command === 'find' && part) {
    // A section recited only a few times in three months has little that went wrong three times; twice then has to do.
    const passages = passagesOf(data, true);
    const search = (min?: number) => { const mixups = findMixups(data, min); return byPassage([...mixups, ...findStuck(data, mixups, min)], passages); };
    const often = search(), found = often.length >= ENOUGH ? often : search(2), { all } = compare(data), count = Number(args[0] ?? 25);
    const visits = [...data.visits.values()].map((v) => v.length).sort((a, b) => a - b);
    console.log(`${part.title('en')}. Notes go in data/${file}, with "section": "${section}".`);
    console.log(`${data.visits.size} ayahs recited in three months, most of them about ${visits[visits.length >> 1]} times.${all ? ` Ayahs with a mistake, month by month: ${all.months.join('%, ')}%.` : ''}${found === often ? '' : ' Few recitations, so this also lists what went wrong only twice: call those a sign, not a habit.'}`);
    console.log(`\n${printPassages(passages)}`);
    console.log(`\nMISTAKES THAT CAME BACK: ${found.length}, showing ${Math.min(count, found.length)}\n\n${found.slice(0, count).map((f) => printFound(f)).join('\n\n')}`);
    const solved = findSolved(everything!);
    console.log(`\nUSED TO GO WRONG, RIGHT NOW (from every recitation, not only three months): ${solved.length}, showing ${Math.min(10, solved.length)}\n\n${solved.slice(0, 10).map((f) => printFound(f, `wrong ${wrong(f.past.before)} of ${f.past.before.length} times until ${new Date(f.past.before.at(-1)!.at).toISOString().slice(0, 10)}, then right ${f.past.since.length} times in a row`)).join('\n\n')}`);
    return;
  }
  if (command === 'find') {
    const { all, surahs } = compare(data), passages = passagesOf(data, false), found = byPassage(findMixups(data), passages), count = Number(args[0] ?? 25);
    console.log(all ? `Ayahs with a mistake, same ayahs in all three months: ${all.months.join('%, ')}%` : 'Too few ayahs were recited in all three months to compare them.');
    if (surahs.length) console.log(surahs.map((r) => `${surahName(r.surah, 'en')} ${r.months.join('%, ')}%`).join(', '));
    console.log(`\n${printPassages(passages)}`);
    const fixed = found.filter((f) => isNearlyFixed(f.history)), open = found.filter((f) => !fixed.includes(f));
    console.log(`\nSTILL GOING WRONG: ${open.length}, showing ${Math.min(count, open.length)}\n\n${open.slice(0, count).map((f) => printFound(f)).join('\n\n')}`);
    console.log(`\nNEARLY FIXED: ${fixed.length}\n\n${fixed.sort((a, b) => wrong(b.history.before) - wrong(a.history.before)).slice(0, 10).map((f) => printFound(f)).join('\n\n')}`);
    return;
  }
  const wrongs = problems(notes!, data, everything);
  if (wrongs.length) throw new Error(`Fix these in data/${file}, then build again:\n${wrongs.map((p) => `- ${p}`).join('\n')}`);
  const known = await meanings(explainedAyahs(notes!), notes!.lang).catch((e: Error) => { console.log(`The meanings could not be fetched (${e.message}), so the page has none. Build it again later to add them.`); return []; });
  writeFileSync(dataPath(`${base}.html`), render(notes!, data, everything, known));
  console.log(`Built ${dataPath(`${base}.html`)}`);
}
if (import.meta.main) {
  try { await main(process.argv.slice(2)); } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
}
