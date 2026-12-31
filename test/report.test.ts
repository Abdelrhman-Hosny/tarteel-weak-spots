import assert from 'node:assert/strict';
import { test } from 'node:test';
import './sample.ts';
import type { Notes } from '../engine/report.ts';

const { convert } = await import('../engine/import.ts');
const { compare, findMixups, findPassages, findSolved, findStuck, history, isSolved, past, isNearlyFixed, prepare, trend } = await import('../engine/mixups.ts');
const { explainedAyahs, problems, render } = await import('../engine/report.ts');
const { AYAHS } = await import('../engine/quran.ts');

const DAY = 86_400_000, NOW = Date.parse('2026-01-31T08:00:00Z'), WRONG = 'فَاسِقُونَ';
const id = (key: string) => AYAHS.indexOf(key) + 1;
/** One session per entry: how many days ago, and whether 5:103 went wrong with the word from 9:8. */
function made(list: [daysAgo: number, isWrong: boolean][], said = WRONG) {
  const sessions = list.map(([d], n) => ({ session_id: `s${n}`, started_at: new Date(NOW - d * DAY).toISOString(), ayahs: [id('5:102'), id('5:103')], session_type: 'RECITE', recitation_mode: 'DETECTION' }));
  const mistakes = list.flatMap(([, isWrong], n) => (isWrong ? [{ session_id: `s${n}`, mistake_type: 'EXTRA_WORDS', positions: [{ surah_number: 5, ayah_number: 103, word_number: 20 }], expected: '', received: said, created: '' }] : []));
  return prepare(convert(sessions, mistakes));
}
const data = made([[200, true], [80, false], [60, true], [40, false], [20, true], [10, true], [0, true]]);
const notes = (): Notes => ({
  lang: 'en',
  mixups: [{
    title: 'How Al-Ma\'idah 103 ends', hints: ['{5:103:19-21} comes only here.'], recite: ['5:102-104'],
    places: [{ ayah: '5:103', weak: ['5:103:20-21'], said: [WRONG], from: '9:8:16' }],
    similar: [{ phrase: '9:8:15-16', heading: 'One place', places: [{ words: '9:8:13-16', weak: ['9:8:16'] }] }],
  }],
  fixed: [],
});

test('the last month is kept apart from the two before it, and older mistakes are ignored', () => {
  const h = history(data, '5:103', [WRONG], ['5:103:20']);
  assert.deepEqual([h.before.map((d) => d.isWrong), h.recent.map((d) => d.isWrong)], [[false, true, false], [true, true, true]]);
  assert.equal(trend(h).trend, 'worse');
});
test('a repeated mix-up is found with the place its words come from', () => {
  const [found, ...rest] = findMixups(data);
  assert.equal(rest.length, 0);
  assert.equal(found.ref, '5:103:20');
  assert.ok(found.heard[0].similar.some((m) => m.from.startsWith('9:8:')));
});
test('words that are nowhere in the Quran are not a mix-up', () => assert.equal(findMixups(made([[3, true], [2, true], [1, true], [0, true]], 'بلابلا')).length, 0));
test('trends', () => {
  const t = (list: [number, boolean][]) => { const h = history(made(list), '5:103', [WRONG], ['5:103:20']); return [trend(h).trend, isNearlyFixed(h)]; };
  assert.deepEqual(t([[50, true], [40, true], [0, true]]), ['always', false]);
  assert.deepEqual(t([[50, true], [45, true], [40, true], [9, false], [8, false], [7, false], [6, false], [0, false]]), ['right', true]);
  assert.deepEqual(t([[80, true], [70, true], [50, false], [40, false], [2, false]]).slice(0, 1), ['right'], 'right three times in a row is not still wrong');
  assert.deepEqual(t([[50, true], [40, false], [0, true]]), ['still', false], 'one recitation is no trend');
  assert.deepEqual(t([[50, true], [40, true], [9, true], [8, true], [0, false]]), ['still', false], 'mostly wrong is not better');
});
test('too little data gives no percentages, and the page still works', () => {
  assert.deepEqual(compare(data), { all: null, surahs: [] });
  assert.deepEqual(problems(notes(), data), []);
  for (const lang of ['en', 'ar'] as const) {
    const page = render({ ...notes(), lang }, data);
    assert.ok(!/undefined|NaN|\{\d|\*\*/.test(page.replace(/<style>.*<\/style>/s, '')));
    assert.equal(page.match(/class="no"/g)?.length, 3, 'the ayahs to recite are on the page');
  }
});
test('notes that would mislead are refused', () => {
  const bad = (change: (n: Notes) => void) => { const n = notes(); change(n); return problems(n, data).join('\n'); };
  assert.match(bad((n) => { n.mixups[0].similar = []; }), /never shows that ayah/);
  assert.match(bad((n) => { n.mixups[0].hints = ['It ends with يعقلون']; }), /typed Quran words/);
  assert.match(bad((n) => { n.mixups[0].hints = ['{5:103:99}']; }), /no such words/);
  assert.match(bad((n) => { n.mixups[0].places[0].said = ['قليلا']; }), /not heard/);
  assert.match(bad((n) => { n.mixups[0].title = ''; }), /empty/);
  assert.match(bad((n) => { Object.assign(n.mixups[0].places[0], { about: 'x' }); }), /your own words.*5:103/);
  assert.match(bad((n) => { n.mixups[0].recite = ['5:104-105']; }), /not in "recite"/);
  assert.match(bad((n) => { n.fixed = [{ ayah: '5:103', right: '5:103:20', wrong: '9:8:16', said: [WRONG] }]; }), /not nearly fixed/);
});
test('notes cannot carry HTML', () => { const n = notes(); n.mixups[0].title = '<img src=x>'; assert.ok(!render(n, data).includes('<img')); });

test('a nearly fixed ayah opens with the ayah its other word comes from', () => {
  const n = notes(); n.fixed = [{ ayah: '6:155', right: '6:155:7-8', wrong: '5:35:13', said: [WRONG] }];
  const page = render(n, data);
  assert.match(page, /<summary>Show Al-An'am 155 and Al-Ma'idah 35<\/summary>/);
});

test('words found in many places show a few examples, the count and the rest as references', () => {
  const n = notes(), example = (words: string, weak: string) => ({ words, weak: [weak] });
  n.mixups[0].similar.push({ phrase: '42:52:2-3', places: [example('12:3:6-10', '12:3:7')] });
  assert.deepEqual(problems(n, data), []);
  const page = render(n, data);
  assert.match(page, /comes in 10 places/);
  const spelled = notes(); spelled.mixups[0].similar.push({ phrase: '7:182:2-3', places: [example('10:73:9-12', '10:73:12')] });
  assert.match(render(spelled, data), /comes in 18 places/, 'mushaf spelling differs from modern spelling');
  assert.match(page, /The rest: An-Nisa 163 · Ar-Ra'd 30 · An-Nahl 123 · Al-Isra 73, 86 · Fatir 31 · Ash-Shuraa 7, 13, 52</);
  n.mixups[0].similar[1].places = [example('9:8:13-16', '9:8:16')];
  assert.match(problems(n, data).join(), /does not contain the phrase/);
  n.mixups[0].similar[1].places = Array(4).fill(example('12:3:6-10', '12:3:7'));
  assert.match(problems(n, data).join(), /3 at most/);
});

test('a quote is shown with its source, and refused when it cannot be trusted', () => {
  const n = notes(), quote = (text: string, url?: string) => { n.mixups[0].quote = { text, source: 'كتاب، ص 5', url }; return problems(n, data).join(); };
  assert.equal(quote('{5:103:19-21} مرة واحدة', 'https://example.org/"x'), '');
  const page = render(n, data);
  assert.match(page, /<blockquote dir="rtl">.*مرة واحدة.*href="https:\/\/example.org\/&quot;x".*كتاب، ص 5/);
  assert.match(quote('وَأَكْثَرُهُمْ لا يعقلون'), /typed Quran words/);
  assert.match(quote('كلمة '.repeat(60)), /is long/);
  assert.match(quote('كلمة', 'javascript:alert(1)'), /https/);
});

test('the page shows what each ayah means, as published, with its source', () => {
  const n = notes(), known = explainedAyahs(n).map((ayah) => ({ ayah, text: `Text of ${ayah} <as is>`, footnotes: '[1] note', source: 'A book, version 1' }));
  assert.deepEqual(known.map((m) => m.ayah), ['5:103', '9:8']);
  const page = render(n, data, data, known);
  assert.match(page, /<summary>The meaning<\/summary><p class="mean">Text of 5:103 &lt;as is&gt;<\/p><p class="note">\[1\] note/);
  assert.equal(page.match(/Text of 9:8 /g)?.length, 1);
  assert.equal(page.match(/A book, version 1/g)?.length, 1);
  assert.ok(!render(n, data).includes('The meaning'), 'without internet the page is made without them');
});

test('a similar group must say which words its places share', () => {
  const n = notes(); delete (n.mixups[0].similar[0] as { phrase?: string }).phrase;
  assert.match(problems(n, data).join(), /has no "phrase"/);
});
test('words found in five places or fewer are all shown', () => {
  const n = notes(), example = (words: string, weak: string) => ({ words, weak: [weak] });
  n.mixups[0].similar.push({ phrase: '10:95:4-7', places: [example('62:5:12-18', '62:5:15-18')] });
  assert.match(problems(n, data).join(), /only 2 ayahs, so show them all; add 10:95/);
  n.mixups[0].similar[1].places.unshift(example('10:95:1-7', '10:95:4-7'));
  assert.deepEqual(problems(n, data), []);
  const page = render(n, data);
  assert.match(page, /comes in only 2 places/);
  assert.ok(!page.includes('The rest:'));
});

const sectionNotes = (change: (n: Notes) => void = () => {}): Notes => { const n = notes(); n.section = '5'; n.mixups[0].isMutashabih = true; change(n); return n; };
/** 5:103:20 peeked at, with nothing said, on these days. */
function peeked(list: [daysAgo: number, isWrong: boolean][]) {
  const sessions = list.map(([d], n) => ({ session_id: `p${n}`, started_at: new Date(NOW - d * DAY).toISOString(), ayahs: [id('5:102'), id('5:103')], session_type: 'RECITE', recitation_mode: 'DETECTION' }));
  const mistakes = list.flatMap(([, isWrong], n) => (isWrong ? [{ session_id: `p${n}`, mistake_type: 'PEEKED_WORDS', positions: [{ surah_number: 5, ayah_number: 103, word_number: 20 }], expected: '', received: '', created: '' }] : []));
  return prepare(convert(sessions, mistakes));
}
test('the three months are drawn one by one, and nothing older is', () => {
  const h = history(data, '5:103', [WRONG], ['5:103:20']);
  assert.deepEqual(h.months.map((m) => m.length), [2, 1, 3], 'the session 200 days ago is not counted');
  const page = render(notes(), data);
  for (const label of ['First month', 'Second month', 'Last month']) assert.ok(page.includes(label));
});
test('a surah page says which mistakes are mutashabihat', () => {
  assert.deepEqual(problems(sectionNotes(), data), []);
  const page = render(sectionNotes(), data);
  assert.match(page, /Revising Al-Ma'idah/);
  assert.match(page, /Mutashabihat: you mix these up/);
  assert.ok(!page.includes('Not mutashabihat'));
  const bad = (change: (n: Notes) => void) => problems(sectionNotes(change), data).join();
  assert.match(bad((n) => { delete n.mixups[0].isMutashabih; }), /say in "isMutashabih"/);
  assert.match(bad((n) => { n.mixups[0].isMutashabih = false; }), /so it is mutashabihat/);
  assert.match(bad((n) => { n.section = '5:1-50'; }), /5:103: is outside 5:1-50/);
  assert.match(bad((n) => { n.section = '115'; }), /no such section/);
});
test('words they only peek at are found, and shown as not mutashabihat', () => {
  const quiet = peeked([[70, true], [40, true], [20, false], [2, true]]);
  assert.equal(findMixups(quiet).length, 0);
  assert.deepEqual(findStuck(quiet, []).map((s) => s.ref), ['5:103:20']);
  const n = sectionNotes((x) => { Object.assign(x.mixups[0], { isMutashabih: false, similar: [], places: [{ ayah: '5:103', weak: ['5:103:20'], said: [] }] }); });
  assert.deepEqual(problems(n, quiet), []);
  assert.match(render(n, quiet), /Not mutashabihat.*You peek at or skip/s);
  assert.match(problems(n, data).join(), /did not peek at or skip/, 'saying another word there is not a peek');
  for (const lang of ['en', 'ar'] as const) assert.ok(!/undefined|NaN|\{\d|\*\*/.test(render({ ...n, lang }, quiet).replace(/<style>.*<\/style>/s, '')));
});
test('a part of a surah keeps other ayahs out', () => {
  const imported = convert([{ session_id: 'a', started_at: new Date(NOW).toISOString(), ayahs: [id('5:102'), id('5:103')], session_type: 'RECITE', recitation_mode: 'DETECTION' }], [{ session_id: 'a', mistake_type: 'PEEKED_WORDS', positions: [{ surah_number: 5, ayah_number: 103, word_number: 20 }], expected: '', received: '', created: '' }]);
  assert.equal(findStuck(prepare(imported), [], 1).length, 1);
  assert.equal(findStuck(prepare(imported, (a) => a === '5:102'), [], 1).length, 0);
});

test('what used to go wrong and is right now is found, however old, and drawn on a surah page', () => {
  const all = (list: [number, boolean][]) => {
    const sessions = list.map(([d], n) => ({ session_id: `q${n}`, started_at: new Date(NOW - d * DAY).toISOString(), ayahs: [id('5:103')], session_type: 'RECITE', recitation_mode: 'DETECTION' }));
    const mistakes = list.flatMap(([, isWrong], n) => (isWrong ? [{ session_id: `q${n}`, mistake_type: 'EXTRA_WORDS', positions: [{ surah_number: 5, ayah_number: 103, word_number: 20 }], expected: '', received: WRONG, created: '' }] : []));
    return prepare(convert(sessions, mistakes), undefined, Infinity);
  };
  const solved = (list: [number, boolean][]) => { const d = all(list); return isSolved(past(d, '5:103', ['5:103:20']), d.now); };
  const wrongs: [number, boolean][] = [[400, true], [390, false], [380, true], [370, true]], rights = (...days: number[]) => days.map((d): [number, boolean] => [d, false]);
  const good = [...wrongs, ...rights(80, 60, 40, 20, 0)];
  assert.deepEqual([solved(good), findSolved(all(good)).map((f) => f.ref)], [true, ['5:103:20']]);
  assert.equal(solved([...wrongs, ...rights(80, 60, 0)]), false, 'three right are too few');
  assert.equal(solved([...good, [0, true]]), false, 'wrong again');
  assert.equal(solved([[4, true], [3, true], [3, true], ...rights(2, 2, 2, 1, 0)]), false, 'a good few days are not enough');
  assert.equal(solved([[400, true], ...rights(...Array.from({ length: 40 }, (_, i) => 399 - i)), [350, true], [340, true], ...rights(80, 60, 40, 20, 0)]), false, 'a rare slip can stay away by chance');

  const n = sectionNotes((x) => { x.mixups[0].places[0] = { ayah: '5:102', weak: ['5:102:2'], said: [] }; x.fixed = [{ ayah: '5:103', right: '5:103:20', wrong: '9:8:16', said: [WRONG] }]; });
  assert.ok(!problems(n, all(good), all(good)).some((p) => p.startsWith('fixed')));
  assert.match(problems({ ...n, fixed: [{ ...n.fixed[0], said: ['قليلا'] }] }, all(good)).join(), /not heard there twice/);
  assert.match(problems({ ...n, fixed: [{ ...n.fixed[0], wrong: undefined }] }, all(good)).join(), /needs "wrong"/);
  assert.match(problems(sectionNotes((x) => { x.fixed = n.fixed; }), all(good)).join(), /also in the mix-ups/);
  for (const lang of ['en', 'ar'] as const) assert.ok(!/undefined|NaN|\{\d|\*\*/.test(render({ ...n, lang }, all(good)).replace(/<style>.*<\/style>/s, '')));
  assert.match(render(n, all(good)), /You now get one thing right that you used to get wrong.*went wrong at these words 3 of 4 times.*right all 5 times/s);
});

/** Ten sessions over ayahs 138 to 146 of a surah. `bad`: which ayahs went wrong, and in how many of the sessions. */
function recited(bad: Record<number, number>, surah = 37) {
  const ayahs = Array.from({ length: 9 }, (_, i) => 138 + i), days = Array.from({ length: 10 }, (_, n) => n * 8);
  const sessions = days.map((d, n) => ({ session_id: `p${n}`, started_at: new Date(NOW - d * DAY).toISOString(), ayahs: ayahs.map((a) => id(`${surah}:${a}`)), session_type: 'RECITE', recitation_mode: 'DETECTION' }));
  const mistakes = Object.entries(bad).flatMap(([a, times]) => Array.from({ length: times }, (_, n) => ({ session_id: `p${n}`, mistake_type: 'PEEKED_WORDS', positions: [{ surah_number: surah, ayah_number: Number(a), word_number: 2 }], expected: '', received: '', created: '' })));
  return prepare(convert(sessions, mistakes));
}
test('weak ayahs in a row are one passage', () => {
  const ranges = (bad: Record<number, number>) => findPassages(recited(bad)).map((p) => p.range);
  assert.deepEqual(ranges({ 139: 6, 140: 5, 141: 8 }), ['37:139-141']);
  assert.deepEqual(ranges({ 139: 6, 140: 4, 141: 8, 142: 8 }), [], 'one good ayah in between breaks the row');
  assert.deepEqual(ranges({ 138: 5, 139: 5, 140: 5, 142: 9, 143: 9, 144: 9 }), ['37:142-144', '37:138-140'], 'the weakest comes first');
});
test('a long row is cut to its weakest half page', () => {
  const all = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [138 + i, 138 + i === 144 ? 10 : 7])), [p, ...rest] = findPassages(recited(all, 6));
  assert.equal(rest.length, 0);
  assert.ok(p.ayahs.length >= 2 && p.ayahs.length <= 4, p.range);
});
test('a passage that goes right by now is not listed', () => {
  const d = recited({ 139: 10, 140: 10, 141: 10 });
  for (const a of ['37:139', '37:140', '37:141']) d.mistakes.set(a, d.mistakes.get(a)!.filter((m) => NOW - m.at > 30 * DAY));
  assert.deepEqual(findPassages(d), []);
});
test('a passage is on the page, before the mix-ups', () => {
  const d = recited({ 139: 6, 140: 5, 141: 8 }), n: Notes = { ...notes(), passages: [{ ayahs: '37:139-141', hints: ['139 starts with {37:139:1-2}.'] }] };
  assert.deepEqual(problems(n, d).filter((p) => p.startsWith('passage')), []);
  assert.match(problems({ ...n, passages: [{ ...n.passages![0], ayahs: '37:138-141' }] }, d).join(), /not one that "find" lists/);
  for (const lang of ['en', 'ar'] as const) {
    const page = render({ ...n, lang }, d).replace(/<style>.*<\/style>/s, '');
    assert.ok(!/undefined|NaN|\{\d|\*\*/.test(page));
  }
  const page = render(n, d);
  assert.ok(page.includes('139–141') && page.indexOf('139–141') < page.indexOf('How Al-Ma'), 'the passage comes first');
});
