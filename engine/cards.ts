// Card specs (data/cards.json) and how they become a front and a back. A spec names words; the ayah text is filled in from quran/.
// Run: node engine/cards.ts pick 6:121:17 ...  draft a card for each of these weak spots (1 to 5, from analyze.ts), as if picked in the app
//      node engine/cards.ts draft            draft a card for every pick that has none yet
//      node engine/cards.ts show [id ...]    print cards with their evidence, so the agent can improve them
//      node engine/cards.ts check            list problems in data/cards.json
//      node engine/cards.ts ready            check, then show the cards on the review page
//      node engine/cards.ts keep             check, then keep every undecided card without a review
import { createHash } from 'node:crypto';
import { analyze, printSpot, withSimilar, type WeakSpot } from './analyze.ts';
import { INDEX, WORDS, arabicDigits, canStopAfter, indexOf, lineCount, skeleton, surahName, textOf } from './quran.ts';
import { findPhrase } from './similar.ts';
import { meaningText, withMeanings } from './tafsir.ts';
import { loadCards, loadImported, loadState, saveCards, updateState, type CardSpec, type State } from './store.ts';

type Lang = State['lang'];
const ayahOf = (ref: string) => ref.split(':')[1];
export const MAX_RECITED_LINES = 5;
/** For a card the person asked to have longer */
const MAX_LONG_LINES = 7;
/** Leaves room to go on into the next ayah. */
const MAX_WHOLE_LINES = 4.4;
const MIN_CUE_LINES = 1.2, MAX_CUE_LINES = 2.2;
const MAX_BOLD = 4, MAX_RULES = 3, MAX_MISTAKES = 3, MAX_AYAHS = 2, MAX_SIMILAR = 3;
/** As on their page: up to MAX_SHOWN other places are all shown; of more, only the MAX_CLOSEST closest, and the rest are named in a line. */
const MAX_SHOWN = 5, MAX_CLOSEST = 3, PHRASE = /^(\d+:\d+):(\d+)(?:-(\d+))?$/;

/** The word index to begin at: the natural pause closest to one line before `first`, never leaving the surah. */
function startBefore(first: number, limit: number, ideal: number, unpaused = 0.6): number {
  const surah = WORDS[first].surah;
  let best = first, bestGap = Infinity;
  for (let i = first; i >= 0 && WORDS[i].surah === surah; i--) {
    const lines = lineCount(i, first) - lineCount(first, first);
    if (lines > limit) break;
    if (i !== 0 && WORDS[i - 1].surah === surah && !canStopAfter(i - 1)) continue;
    if (Math.abs(lines - ideal) < bestGap) { best = i; bestGap = Math.abs(lines - ideal); }
  }
  if (bestGap < Infinity) return best;
  // No pause nearby (a long ayah): begin `unpaused` lines back.
  while (best > 0 && WORDS[best - 1].surah === surah && !WORDS[best - 1].isMarker && lineCount(best - 1, first) < unpaused) best--;
  return best;
}

/** Which words to show and which to recite. The front is the end of the ayah before; they recite the whole ayah with the weak words and go on into the
 * next one. Only an ayah too long for one card starts at a pause inside it. */
export function planSpan(first: number, last: number): { cue: [number, number] | null; recite: [number, number] } {
  const surah = WORDS[first].surah, inSurah = (i: number) => i >= 0 && i < WORDS.length && WORDS[i].surah === surah;
  let ayahEnd = last, ayahStart = first;
  while (!WORDS[ayahEnd].isMarker) ayahEnd++;
  while (inSurah(ayahStart - 1) && !WORDS[ayahStart - 1].isMarker) ayahStart--;
  const isWhole = lineCount(ayahStart, ayahEnd) <= MAX_WHOLE_LINES, start = isWhole ? ayahStart : startBefore(first, 1.3, 0.7);
  let end = ayahEnd;
  if ((!isWhole && lineCount(last, ayahEnd) > 1.6) || lineCount(start, ayahEnd) > MAX_RECITED_LINES) {
    end = last;
    for (let i = last; i < ayahEnd && lineCount(last, i) <= 1.4; i++) if (canStopAfter(i)) { end = i; if (lineCount(last, i) >= 0.5) break; }
    if (end === last) while (end < ayahEnd && lineCount(last, end) < 0.8) end++;
  } else if (inSurah(ayahEnd + 1)) {
    // Into the next ayah: a few words are enough to prove the join.
    let to = ayahEnd + 1;
    while (inSurah(to + 1) && !WORDS[to].isMarker && lineCount(ayahEnd + 1, to) < 0.6 && !(canStopAfter(to) && to - ayahEnd >= 3)) to++;
    if (inSurah(to + 1) && WORDS[to + 1].isMarker) to++;
    if (lineCount(start, to) <= MAX_RECITED_LINES + 0.3) end = to;
  }
  const cue: [number, number] | null = inSurah(start - 1) ? [startBefore(start - 1, 2, 1.6, 1.4), start - 1] : null;
  return { cue, recite: [start, end] };
}

export function draftCard(spot: WeakSpot, id: string, batch: number, lang: Lang): CardSpec {
  const top = spot.words.toSorted((a, b) => b.score - a.score), strong = top.filter((w) => w.score >= top[0].score * 0.35);
  // Two ayahs on a card at most, and only one when each is mixed up with another place: that is too much to keep apart at once.
  const ayahs = [...new Set(strong.map((w) => ayahOf(w.ref)))].slice(0, MAX_AYAHS);
  const isMixedUp = (ayah: string) => strong.some((w) => ayahOf(w.ref) === ayah && w.said.some((s) => s.sessions >= 2 && s.similar.length));
  const kept = ayahs.length > 1 && ayahs.every(isMixedUp) ? ayahs.slice(0, 1) : ayahs;
  const weak = strong.filter((w) => kept.includes(ayahOf(w.ref))).slice(0, MAX_BOLD);
  const at = weak.map((w) => indexOf(w.ref)).sort((a, b) => a - b);
  const { cue, recite } = planSpan(at[0], at.at(-1)!);
  const seen = new Set<string>(), similar: CardSpec['similar'] = [];
  const rules = weak.slice(0, MAX_RULES).toSorted((a, b) => indexOf(a.ref) - indexOf(b.ref)).map((w) => {
    const [, ayah] = w.ref.split(':');
    if (lang === 'ar') {
      const times = (n: number) => `${arabicDigits(n)} ${n >= 3 && n <= 10 ? 'جلسات' : 'جلسة'}`;
      return `${arabicDigits(ayah)}: {${w.ref}}، ${w.peeks >= 2 ? `نظرت إليها في ${w.peeks === 2 ? 'جلستين' : times(w.peeks)}` : `أخطأت فيها في ${times(w.sessions)}`}`;
    }
    return `Ayah ${ayah}: {${w.ref}} (${w.peeks >= 2 ? `peeked in ${w.peeks} sessions` : `missed in ${w.sessions} sessions`})`;
  });
  const mistakes = weak.slice(0, MAX_MISTAKES).toSorted((a, b) => indexOf(a.ref) - indexOf(b.ref)).map((w) => {
    const said = w.said.find((s) => s.sessions >= 2);
    return { right: w.ref, ...(said ? { said: said.text } : {}) };
  });
  for (const w of weak) for (const s of w.said) {
    if (similar.length >= MAX_SIMILAR || !s.similar.length || s.similar.length > 3) continue;
    const m = s.similar[0];
    if (seen.has(m.from)) continue;
    seen.add(m.from);
    const from = WORDS[indexOf(m.from)], to = WORDS[indexOf(m.to)];
    if (from.surah !== to.surah || from.ayah !== to.ayah) continue;
    const phrase = `${m.from}-${to.word}`, others = placesOf(phrase, weak.map((x) => x.ref)).others;
    similar.push({ phrase, places: others.slice(0, others.length > MAX_SHOWN ? MAX_CLOSEST : MAX_SHOWN).map(([a, b]) => ({ from: WORDS[a].ref, to: WORDS[b].ref })) });
  }
  const refs = ([a, b]: [number, number]): [string, string] => [WORDS[a].ref, WORDS[b].ref];
  return { id, batch, createdAt: new Date().toISOString(), spot: spot.id, lang, cue: cue && refs(cue), recite: refs(recite), weak: weak.map((w) => w.ref), mistakes, rules, similar };
}

/** Every place with this wording: how many there are, whether this card's own ayahs are among them, and the others. */
function placesOf(phrase: string, weak: string[]) {
  const [, ayah, from, to = from] = phrase.match(PHRASE) ?? [];
  if (!ayah) throw new Error(`"phrase" must be words like 8:53:1-2, not "${phrase}"`);
  const text = WORDS.slice(indexOf(`${ayah}:${from}`), indexOf(`${ayah}:${to}`) + 1).map((w) => w.modern).join(' ');
  const all = findPhrase(text), own = new Set(weak.map(verse)), others = all.filter(([a]) => !own.has(verse(WORDS[a].ref)));
  return { count: all.length, here: all.find(([a]) => own.has(verse(WORDS[a].ref))), others };
}
const verse = (ref: string) => ref.split(':').slice(0, 2).join(':');
const isShown = (group: CardSpec['similar'][number], [a, b]: [number, number]) => group.places.some((p) => indexOf(p.from) <= a && indexOf(p.to) >= b);

const PLACE = /\{(\d+:\d+:\d+)(?:-(\d+))?\}/g;
const cite = (from: string, to: string, lang: Lang, weak: string[] = []) => {
  const a = indexOf(from), b = indexOf(to), isFrom = a > 0 && WORDS[a - 1].surah === WORDS[a].surah && !WORDS[a - 1].isMarker, goesOn = !WORDS[b].isMarker && !WORDS[b + 1].isMarker;
  const w = WORDS[indexOf(from)], n = lang === 'ar' ? arabicDigits(w.ayah) : w.ayah;
  const text = textOf(a, b, new Set(weak)).replace(/ ?﴿[٠-٩]+﴾ ?/g, ' ۝ ').replace(/ ?[\u06D6-\u06DC]+(\*\*)?$/, '$1').trim();
  return `﴿${isFrom ? '… ' : ''}${text}${goesOn ? ' …' : ''}﴾ [${surahName(w.surah, lang)}: ${n}]`;
};

/** The front is the title and the cue; `answer` goes on from the cue in the same line. `folds` are the closed parts of the back. */
export interface Rendered { title: string; cue: string; answer: string; back: string; folds: { title: string; text: string }[] }
/** Plain text with **bold**, ~~struck through~~ and quiet lines that start with "~ "; html() turns it into what the page and Anki show. */
export function render(card: CardSpec): Rendered {
  const { lang } = card;
  const start = indexOf(card.recite[0]), end = indexOf(card.recite[1]), last = WORDS[end];
  const name = surahName(last.surah, lang), n = lang === 'ar' ? arabicDigits(last.ayah) : last.ayah;
  const isWhole = last.isMarker, isOpening = !isWhole && WORDS[start].ayah !== last.ayah;
  const title = lang === 'ar'
    ? `سورة ${name}: أكمل إلى ${isWhole ? 'آخر' : isOpening ? 'أول' : 'وسط'} الآية ${n}`
    : `Surah ${name}: continue to the ${isWhole ? 'end' : isOpening ? 'start' : 'middle'} of ayah ${n}`;
  const cue = card.cue ? `${textOf(indexOf(card.cue[0]), indexOf(card.cue[1]))}` : '';
  const words = (line: string, mark: string) => line.replace(PLACE, (_, from: string, to?: string) => {
    const a = indexOf(from), b = to ? indexOf(from.replace(/\d+$/, to)) : a;
    return `${mark}${textOf(a, b).replace(/ ?[\u06D6-\u06DC]+$/, '')}${mark}`;
  });
  const rules = card.rules.map((r) => words(r, '**'));
  // Seeing the wrong words at every repetition would teach them. They go in the closed part of the card, for the days it went wrong.
  const isOneAyah = new Set((card.mistakes ?? []).map((m) => ayahOf(m.right))).size < 2;
  const mistakes = (card.mistakes ?? []).map((m) => {
    const at = isOneAyah ? '' : lang === 'ar' ? `${arabicDigits(ayahOf(m.right))}: ` : `Ayah ${ayahOf(m.right)}: `;
    const right = words(`{${m.right}}`, '**'), said = m.said && `~~${words(m.said, '')}~~`;
    if (lang === 'ar') return said ? `✗ ${at}تقول: ${said}، والصواب: ${right}` : `✗ ${at}تتوقف أو تخطئ عند: ${right}`;
    return said ? `✗ ${at}You say ${said}. It is ${right}` : `✗ ${at}You get stuck or slip at ${right}`;
  });
  const similar = card.similar.map((s) => {
    const { count, here, others } = placesOf(s.phrase, card.weak), rest = others.filter((o) => !isShown(s, o)).map(([a]) => WORDS[a]);
    const own = here && WORDS[here[0]], phrase = words(`{${s.phrase}}`, '');
    const heading = lang === 'ar'
      ? `**${phrase}** ${count === 1 ? 'لم تأت إلا في موضع واحد' : count === 2 ? 'جاءت في موضعين' : `جاءت في ${arabicDigits(count)} ${count <= 10 ? 'مواضع' : 'موضعًا'}`}${own ? `، منها هنا (${arabicDigits(own.ayah)})` : ''}:`
      : `**${phrase}** comes in ${count === 1 ? 'only one place' : `${count} places`}${own ? `, one of them here (${own.ayah})` : ''}:`;
    const named = [...Map.groupBy(rest, (w) => w.surah)].map(([surah, at]) => `${surahName(surah, lang)} ${[...new Set(at.map((w) => w.ayah))].map((a) => (lang === 'ar' ? arabicDigits(a) : a)).join(lang === 'ar' ? ' و' : ', ')}`).join(' · ');
    return { title: lang === 'ar' ? `المتشابه: ${phrase}` : `Similar: ${phrase}`, text: [heading, ...(s.note ? [words(s.note, '**')] : []), ...s.places.map((p) => cite(p.from, p.to, lang, p.weak)), ...(named ? [`~ ${lang === 'ar' ? 'والباقي' : 'The rest'}: ${named}`] : [])].join('\n') };
  });
  const quote = card.quote ? [`«${words(card.quote.text, '**')}»`, `~ ${card.quote.source}`] : [];
  const folds = [{ title: lang === 'ar' ? 'خطئي' : 'My mistake', text: mistakes.join('\n') }, ...similar, { title: lang === 'ar' ? 'المعنى' : 'The meaning', text: meaningText(card.meaning ?? [], lang) }].filter((f) => f.text);
  return { title, cue, answer: textOf(start, end, new Set(card.weak)), back: [...rules, ...quote].join('\n'), folds };
}
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** In a line with English, each Arabic piece is a block with its own direction. Without it, "114 has X. 164 has Y" shows the 164 on the wrong side of X,
 * and a long phrase breaks in two. The styles are inline because decks people already have keep their old card styling. */
// A line-through runs above the letters in the tall Quran font, so this is an underline raised into them.
const STRIKE = 'text-decoration:underline #d64f45 2px;text-underline-offset:-.22em;text-decoration-skip-ink:none';
const mixed = (line: string) => line
  .replace(/~~(.+?)~~/g, `<s dir="auto" style="display:inline-block;white-space:normal;${STRIKE}">$1</s>`)
  .replace(/<s .+?<\/s>|\*\*(.+?)\*\*|[\u0621-\u06ED]+(?: [\u0621-\u06ED]+)*/g, (said, bold) => { if (said.startsWith('<s ')) return said; const tag = bold ? 'b' : 'bdi'; return `<${tag} dir="auto" style="display:inline-block;white-space:normal">${bold ?? said}</${tag}>`; })
  .replace(/(<(b|bdi|s) dir="auto"[^>]*>[^<]*<\/\2>)([.,:;?!)]+)/g, '<span style="white-space:nowrap">$1$3</span>');
const isMixed = (line: string) => /[a-z]/i.test(line) && !line.startsWith('﴿');
// A quiet line that starts in Arabic is a source: it runs from the right even with a site's name in it.
const QUIET = ' style="font-size:.85em;opacity:.75"';
export const html = (s: string) => s.split('\n').map((l) => ({ line: l.replace(/^~ /, ''), isQuiet: l.startsWith('~ ') })).map(({ line, isQuiet }) => `<div dir="auto"${isQuiet ? QUIET : ''}>${(isMixed(line) && !(isQuiet && /^[\u0621-\u06ED]/.test(line)) ? mixed(escape(line)) : escape(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/~~(.+?)~~/g, `<s style="${STRIKE}">$1</s>`)) || '&nbsp;'}</div>`).join('');

/** The passage as one running text, like a cloze: the gap on the front is where the answer appears on the back, and the words before it stay in place. */
export const passageHtml = (r: Rendered, isOpen: boolean) => `<div class="title" dir="auto">${escape(r.title)}</div><div class="ayah" dir="rtl">${r.cue ? `${escape(r.cue)} ` : ''}${isOpen
  ? `<span class="said" id="answer">${escape(r.answer).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</span>` : '<span class="gap">[...]</span>'}</div>`;

/** The closed parts, the same on the review page and in Anki */
export const foldsHtml = (r: Rendered) => r.folds.map((f) => `<details dir="${/[a-z]/i.test(f.title) ? 'ltr' : 'rtl'}"><summary>${f.title}</summary>${html(f.text)}</details>`).join('');

/** Changes when the text the person approved changes. */
export const cardHash = (card: CardSpec) => createHash('sha1').update(JSON.stringify(render(card))).digest('hex').slice(0, 12);

export function problems(card: CardSpec): string[] {
  const out: string[] = [];
  const place = (ref: string) => { if (!INDEX.has(ref)) out.push(`no such word: ${ref}`); return INDEX.get(ref); };
  const a = place(card.recite[0]), b = place(card.recite[1]), c = card.cue && place(card.cue[0]), d = card.cue && place(card.cue[1]);
  if (card.similar.length > MAX_SIMILAR) out.push(`has more than ${MAX_SIMILAR} similar wordings`);
  for (const s of card.similar) {
    const areThere = s.places.map((p) => {
      const from = place(p.from), to = place(p.to);
      if (from === undefined || to === undefined) return false;
      if (to < from || lineCount(from, to) > 2) out.push(`similar ${p.from} to ${p.to} is backwards or longer than 2 lines`);
      return true;
    });
    if (areThere.includes(false)) continue;
    try {
      const { others } = placesOf(s.phrase, card.weak), missing = others.filter((o) => !isShown(s, o)).map(([a]) => WORDS[a].ref);
      for (const p of s.places) if (!others.some(([a, b]) => indexOf(p.from) <= a && indexOf(p.to) >= b)) out.push(`similar ${p.from} to ${p.to} does not contain ${s.phrase}, or is this card's own ayah`);
      const max = others.length > MAX_SHOWN ? MAX_CLOSEST : MAX_SHOWN;
      if (!s.places.length || s.places.length > max) out.push(`similar ${s.phrase}: show 1 to ${max} places, the closest to this ayah`);
      else if (missing.length && others.length <= MAX_SHOWN) out.push(`similar ${s.phrase} has few places, so show them all; add ${missing.join(', ')}`);
    } catch (e) { out.push((e as Error).message); }
  }
  if ([card, ...card.similar].some((x) => 'about' in x)) out.push('explains an ayah in "about"; remove it, the meaning comes from a tafsir');
  if ((card.mistakes?.length ?? 0) > MAX_MISTAKES) out.push(`names more than ${MAX_MISTAKES} mistakes`);
  for (const m of card.mistakes ?? []) if (!/^\d+:\d+:\d+(-\d+)?$/.test(m.right)) out.push(`mistakes: "right" must be words like 6:121:17 or 6:121:17-19, not "${m.right}"`);
  for (const r of [...card.rules, card.quote?.text ?? '', ...card.similar.flatMap((s) => [s.note ?? '', ...s.places.flatMap((p) => p.weak ?? []).map((w) => `{${w}}`)]), ...(card.mistakes ?? []).flatMap((m) => [`{${m.right}}`, m.said ?? ''])]) {
    for (const [, from, to] of r.matchAll(PLACE)) { place(from); if (to) place(from.replace(/\d+$/, to)); }
    if (/[\u06D6-\u06ED\u0671]/.test(r.replace(PLACE, ''))) out.push('a rule has typed mushaf text; name the words as {surah:ayah:word} instead');
  }
  if (a === undefined || b === undefined) return out;
  if (b < a || WORDS[a].surah !== WORDS[b].surah) out.push('recite runs backwards or leaves the surah');
  else {
    const max = card.isLong ? MAX_LONG_LINES : MAX_RECITED_LINES;
    if (lineCount(a, b) > max + 0.5) out.push(`recites ${lineCount(a, b).toFixed(1)} lines; the most is ${max}`);
  }
  if (card.cue && (d !== a - 1 || c === undefined || c! > d!)) out.push('the cue must end right before the first recited word');
  if (!card.weak.length) out.push('no weak word');
  if (new Set(card.weak.map(ayahOf)).size > MAX_AYAHS) out.push(`has weak words in more than ${MAX_AYAHS} ayahs; split it`);
  // Two ayahs mixed up with each other may share a card: seeing them together is what tells them apart.
  const isElsewhere = (said?: string) => said?.startsWith('{') && !card.weak.some((w) => verse(w) === verse(said.slice(1)));
  if (new Set((card.mistakes ?? []).filter((m) => isElsewhere(m.said)).map((m) => ayahOf(m.right))).size > 1) out.push('mixes up two ayahs with other places; give each ayah its own card');
  for (const w of card.weak) { const i = place(w); if (i !== undefined && (i < a || i > b)) out.push(`weak word ${w} is outside the recited part`); }
  if (!card.rules.length || card.rules.length > 4) out.push('needs 1 to 4 rule lines');
  return out;
}

/** Quran words typed by hand in an English card. What the person said may be typed: Tarteel's own record of it is the only source. */
export function typedWords(card: CardSpec, said: Set<string>): string[] {
  return [...(card.mistakes ?? []).map((m) => m.said ?? ''), ...(card.lang === 'ar' ? [] : [...card.rules, ...card.similar.map((s) => s.note ?? ''), card.reply ?? ''])].flatMap((t) => t.replace(PLACE, '').match(/[\u0621-\u0652\u0670\u0671]{2,}/g) ?? [])
    .filter((w) => skeleton(w).length > 1 && !said.has(skeleton(w)));
}

export function currentSpots(): WeakSpot[] {
  const imported = loadImported();
  return imported ? analyze(imported, loadCards(), loadState()) : [];
}
export function draftPicks(): CardSpec[] {
  const state = loadState(), cards = loadCards(), spots = currentSpots();
  const batch = Math.max(0, ...cards.map((c) => c.batch)) + 1;
  let next = Math.max(0, ...cards.map((c) => Number(c.id.slice(1)))) + 1;
  const isOpen = (spotId: string) => cards.some((c) => c.spot === spotId && !state.verdicts[c.id]);
  const made = state.picks.filter((p) => !isOpen(p)).flatMap((p) => {
    const spot = spots.find((s) => s.id === p);
    return spot ? [draftCard(withSimilar(spot), `t${String(next++).padStart(4, '0')}`, batch, state.lang)] : [];
  });
  saveCards([...cards, ...made]);
  return made;
}

export function pick(picks: string[]): CardSpec[] {
  updateState((s) => { s.picks = picks; s.areCardsReady = false; });
  return draftPicks();
}

/** Switches the language of new cards and of drafts still open. Notes that were written by hand stay as they are. */
export function changeLang(lang: Lang) {
  const state = updateState((s) => { s.lang = lang; }), spots = currentSpots();
  saveCards(loadCards().map((c) => {
    const spot = !state.verdicts[c.id] && c.lang !== lang && spots.find((s) => s.id === c.spot);
    if (!spot) return c;
    const redraft = (l: Lang) => draftCard(withSimilar(spot), c.id, c.batch, l), was = redraft(c.lang);
    if (JSON.stringify([was.rules, was.similar]) !== JSON.stringify([c.rules, c.similar])) return c;
    return { ...c, lang, meaning: undefined, rules: redraft(lang).rules, similar: redraft(lang).similar };
  }));
}

if (import.meta.main) {
  const [command, ...ids] = process.argv.slice(2), { verdicts } = loadState();
  if (command === 'pick') {
    const known = new Set(currentSpots().map((s) => s.id)), wrong = ids.filter((i) => !known.has(i));
    if (!ids.length || ids.length > 5 || wrong.length) { console.error(wrong.length ? `Not weak spots: ${wrong.join(', ')}. Copy them from "node engine/analyze.ts".` : 'Pick 1 to 5 weak spots.'); process.exit(1); }
    console.log(`Drafted: ${pick(ids).map((c) => c.id).join(', ') || 'nothing new; they already have a card waiting'}`);
  } else if (command === 'draft') console.log(`Drafted: ${draftPicks().map((c) => c.id).join(', ') || 'nothing new'}`);
  else if (command === 'show') {
    const spots = currentSpots();
    for (const c of loadCards().filter((x) => (ids.length ? ids.includes(x.id) : verdicts[x.id]?.verdict !== 'keep' && verdicts[x.id]?.verdict !== 'drop'))) {
      const r = render(c), spot = spots.find((s) => s.words.some((w) => c.weak.includes(w.ref))), v = verdicts[c.id];
      console.log(`===== ${c.id} (recites ${lineCount(indexOf(c.recite[0]), indexOf(c.recite[1])).toFixed(1)} lines)${v ? `  verdict: ${v.verdict}${v.comment ? ` "${v.comment}"` : ''}` : ''}`);
      console.log(`${r.title}\n${r.cue} [${r.answer}]\n--- back\n${r.back}\n${r.folds.map((f) => `--- ${f.title}\n${f.text}\n`).join('')}--- evidence\n${spot ? printSpot(withSimilar(spot)) : 'none left'}\n`);
    }
  } else if (command === 'check' || command === 'ready' || command === 'keep') {
    const said = new Set((loadImported()?.mistakes ?? []).flatMap((m) => skeleton(m.said).split(' ')));
    const bad = loadCards().filter((c) => !verdicts[c.id] || verdicts[c.id].verdict !== 'drop').flatMap((c) => [...problems(c), ...(verdicts[c.id] || c.mistakes?.length ? [] : ['says nowhere what goes wrong; fill in "mistakes"']), ...typedWords(c, said).map((w) => `${w} is typed; name the word as {surah:ayah:word} instead`)].map((p) => `${c.id}: ${p}`));
    // About a line and a half is what it takes to know where you are. Only said, not refused: the person may want it otherwise.
    for (const c of loadCards()) {
      if (verdicts[c.id] && verdicts[c.id].verdict !== 'fix' || !c.cue || !INDEX.has(c.cue[0]) || !INDEX.has(c.cue[1])) continue;
      const lines = lineCount(indexOf(c.cue[0]), indexOf(c.cue[1]));
      if (lines < MIN_CUE_LINES || lines > MAX_CUE_LINES) console.log(`${c.id}: the front shows ${lines.toFixed(1)} lines; about 1.5 is right unless they asked for something else`);
    }
    if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
    if (command !== 'check') {
      const isOpen = (c: CardSpec) => !['keep', 'drop'].includes(verdicts[c.id]?.verdict), all = loadCards();
      const { cards, failed } = await withMeanings(all.filter(isOpen));
      saveCards(all.map((c) => cards.find((x) => x.id === c.id) ?? c));
      if (failed) console.log(`The meanings could not be fetched (${failed}). Cards without one are fine; run this again later to add them.`);
    }
    if (command === 'ready') updateState((s) => { s.areCardsReady = true; });
    const undecided = command === 'keep' ? loadCards().filter((c) => !verdicts[c.id]) : [];
    if (command === 'keep') updateState((s) => {
      s.areCardsReady = true;
      for (const c of undecided) s.verdicts[c.id] ??= { verdict: 'keep', hash: cardHash(c), at: new Date().toISOString() };
    });
    console.log(command === 'ready' ? 'The cards are on the review page.' : command === 'keep' ? `Kept without a review: ${undecided.map((c) => c.id).join(', ') || 'nothing new'}` : 'No problems.');
  } else { console.error('Usage: node engine/cards.ts pick <spot ...> | draft | show [id ...] | check | ready | keep'); process.exit(1); }
}
