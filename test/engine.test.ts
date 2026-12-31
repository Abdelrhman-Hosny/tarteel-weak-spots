import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sampleZip } from './sample.ts';

const { convert, importZip, ImportError, unzipFile } = await import('../engine/import.ts');
const { currentSpots, changeLang, draftPicks, problems, typedWords, render, planSpan, cardHash, html, passageHtml } = await import('../engine/cards.ts');
const { withSimilar } = await import('../engine/analyze.ts');
const { DATA_DIR, updateState, saveCards, loadCards } = await import('../engine/store.ts');
const { WORDS, fromTarteel, indexOf, lineCount } = await import('../engine/quran.ts');
const { buildApkg } = await import('../engine/apkg.ts');

test('only sessions and mistakes are kept from the export', () => {
  const imported = importZip(sampleZip());
  assert.equal(imported.mistakes.length, 9);
  assert.equal(imported.sessions.length, 5);
  assert.ok(!readdirSync(DATA_DIR).some((f) => readFileSync(`${DATA_DIR}/${f}`, 'utf-8').includes('private')));
});
test('a wrong or broken file is refused with a readable message', () => {
  for (const bad of [Buffer.from('hello'), Buffer.alloc(0), sampleZip().subarray(0, 300)]) assert.throws(() => importZip(bad), ImportError);
});
test('repeated mistakes make one spot; a single slip does not', () => {
  importZip(sampleZip());
  const spots = currentSpots();
  assert.equal(spots.length, 1);
  assert.deepEqual(spots[0].words.map((w) => [w.ref, w.sessions, w.peeks]), [['6:144:24', 5, 5], ['6:144:36', 3, 0]]);
  assert.equal(spots[0].recited, 5);
});
test('a look-alike comes from the words that were said', () => {
  const said = withSimilar(currentSpots()[0]).words[1].said[0];
  assert.equal(said.similar[0].from, '6:119:24');
});
test('a drafted card is valid, and recites on past the weak words', () => {
  updateState((s) => { s.picks = ['6:144:24']; s.lang = 'ar'; });
  const [card] = draftPicks();
  assert.deepEqual(problems(card), []);
  assert.ok(indexOf(card.recite[0]) < indexOf('6:144:24') && indexOf(card.recite[1]) > indexOf('6:144:36'));
  const r = render(card);
  assert.match(r.title, /سورة الأنعام: أكمل إلى أول الآية ١٤٥/);
  assert.ok(!r.cue.includes('**') && r.answer.includes('**'));
  assert.equal(draftPicks().length, 0, 'the same pick is not drafted twice');
});
test('every place in the Quran gives a span that fits on a card', () => {
  for (let i = 0; i < WORDS.length; i += 7) {
    if (WORDS[i].isMarker) continue;
    const { cue, recite: [a, b] } = planSpan(i, i);
    assert.ok(a <= i && b >= i && WORDS[a].surah === WORDS[b].surah && lineCount(a, b) <= 5.5, WORDS[i].ref);
    if (cue) assert.ok(cue[1] === a - 1 && cue[0] <= cue[1] && WORDS[cue[0]].surah === WORDS[a].surah, WORDS[i].ref);
    else assert.ok(a === 0 || WORDS[a - 1].surah !== WORDS[a].surah, WORDS[i].ref);
    // The front is the ayah before, and all of the ayah is recited, unless it is too long for one card.
    let from = i, to = i;
    while (from > 0 && !WORDS[from - 1].isMarker) from--;
    while (!WORDS[to].isMarker) to++;
    if (lineCount(from, to) <= 4.4) assert.ok(a === from && b >= to, WORDS[i].ref);
  }
});
test('switching the language redoes drafts but not notes written by hand', () => {
  const [card] = loadCards();
  changeLang('en');
  assert.match(render(loadCards()[0]).title + loadCards()[0].rules[0], /Surah .*Ayah 144/s);
  saveCards([{ ...loadCards()[0], rules: ['mine {6:144:24}'] }]);
  changeLang('ar');
  assert.deepEqual([loadCards()[0].lang, loadCards()[0].rules], ['en', ['mine {6:144:24}']]);
  saveCards([card]);
});
test('mistakes in a card spec are found', () => {
  const card = loadCards()[0];
  assert.ok(problems({ ...card, weak: ['6:1:1'] }).length);
  assert.ok(problems({ ...card, weak: ['6:144:999'] }).length);
  assert.ok(problems({ ...card, recite: ['6:144:1', '6:150:1'] }).length);
  assert.deepEqual(typedWords({ ...card, lang: 'en', similar: [], rules: ['{6:144:24}, not رَبَّكَ', 'opens with فَ'] }, new Set(['ربك'])), []);
  assert.deepEqual(typedWords({ ...card, lang: 'en', similar: [], rules: ['say فَمَنْ'] }, new Set(['ربك'])), ['فَمَنْ']);
  assert.ok(problems({ ...card, rules: ['{6:999:1}'] }).length);
});
test('the hash follows the text the person sees', () => {
  const card = loadCards()[0];
  assert.notEqual(cardHash(card), cardHash({ ...card, rules: ['x'] }));
  assert.equal(cardHash(card), cardHash({ ...card, reply: 'done' }));
});
test('Tarteel word numbers point at the right mushaf word', () => {
  assert.equal(fromTarteel(2, 21, 3), '2:21:2'); // يا أيها is two words there and one in the mushaf
});
test('notes cannot carry HTML', () => assert.match(html('<img src=x>**a**'), /^<div dir="auto">&lt;img src=x&gt;<b [^>]*>a<\/b><\/div>$/));
test('Arabic words keep their place in an English line', () => {
  const plain = (s: string) => html(s).replace(/ style="[^"]*"/g, '');
  assert.equal(plain('6 has **قل**. 7, not قال ربي'), '<div dir="auto">6 has <span><b dir="auto">قل</b>.</span> 7, not <bdi dir="auto">قال ربي</bdi></div>');
  assert.equal(plain('قال **رب**'), '<div dir="auto">قال <b>رب</b></div>');
  assert.equal(plain('﴿قل﴾ [An-Nas: 1]'), '<div dir="auto">﴿قل﴾ [An-Nas: 1]</div>');
});
test('the Anki file is a zip with a collection and the font', async () => {
  const file = await buildApkg(loadCards());
  assert.equal(unzipFile(file, 'collection.anki2')!.subarray(0, 15).toString(), 'SQLite format 3');
  assert.deepEqual(JSON.parse(unzipFile(file, 'media')!.toString()), { 0: '_amiriquran.woff2' });
  saveCards([]);
});

test('sessions Tarteel did not check do not count as reciting', () => {
  const session = (session_id: string, session_type: string, recitation_mode: string) => ({ session_id, started_at: '2026-01-01T00:00:00Z', ayahs: [1], session_type, recitation_mode });
  const { sessions } = convert([session('a', 'RECITE', 'DETECTION'), session('b', 'READ', 'DETECTION'), session('c', 'RECITE', 'FOLLOW_ALONG')], []);
  assert.deepEqual(sessions.map((s) => s.ayahs.length), [1, 0, 0]);
});

test('what goes wrong is only in the closed part of a card', () => {
  const card = { id: 't1', batch: 1, createdAt: '2026-01-01T00:00:00.000Z', spot: '6:131:10', lang: 'en' as const, cue: null, recite: ['6:131:1', '6:131:11'] as [string, string], weak: ['6:131:10'], rules: ['A hint.'], similar: [],
    mistakes: [{ right: '6:131:10', said: '{11:117:8}' }, { right: '6:131:2' }] };
  const lines = render(card).folds[0].text.split('\n');
  assert.match(lines[0], /^✗ You say [^*]+\. It is \*\*[^*]+\*\*$/);
  assert.match(lines[1], /^✗ You get stuck or slip at \*\*/);
  assert.equal(render(card).back, 'A hint.');
  for (const lang of ['en', 'ar'] as const) {
    const shown = html(render({ ...card, lang }).folds[0].text);
    assert.match(shown, /<s [^>]*text-underline-offset:-[^>]*>[^<~]+<\/s>/);
    assert.ok(!shown.includes('~~') && !shown.includes('**'));
  }
  assert.match(render({ ...card, lang: 'ar' }).folds[0].text, /^✗ تقول: .+، والصواب: \*\*/);
  assert.match(render({ ...card, mistakes: [{ right: '6:131:2' }, { right: '6:132:7' }] }).folds[0].text, /^✗ Ayah 131: .*\n✗ Ayah 132: /);
  const full = render({ ...card, meaning: [{ ayah: '6:131', text: 'Made-up *meaning*.', source: 'A book, V1.0.0' }], quote: { text: 'نص {6:131:10}', source: 'كتاب' }, similar: [{ phrase: '11:117:7-8', note: 'A note.', places: [{ from: '11:117:5', to: '11:117:8', weak: ['11:117:8'] }] }] });
  assert.match(full.back, /^A hint\.\n«نص \*\*[^]*~ كتاب$/);
  assert.match(full.folds[1].text, /^\*\*[^*]+\*\* comes in only one place:\nA note\.\n﴿… [^]*\*\*﴾ \[[^]*\]$/);
  assert.equal(full.folds[2].text, 'Made-up *meaning*.\n~ A book, V1.0.0');
  assert.ok(!html('~ كتاب، Site.com').includes('<bdi'), 'a source in Arabic runs from the right');
  assert.match(problems({ ...card, about: 'My own words.' } as typeof card).join(), /comes from a tafsir/);
  assert.ok(!html(full.back + full.folds[1].text).includes('~'));
  const wide = { ...card, recite: ['6:131:1', '6:133:4'] as [string, string] };
  assert.match(problems({ ...wide, weak: ['6:131:2', '6:132:7', '6:133:1'] }).join(), /more than 2 ayahs/);
  assert.match(problems({ ...wide, mistakes: [{ right: '6:131:10', said: '{11:117:8}' }, { right: '6:132:7', said: '{11:117:8}' }] }).join(), /its own card/);
  const each = { ...card, recite: ['6:138:1', '6:140:4'] as [string, string], weak: ['6:138:26', '6:139:19'], mistakes: [{ right: '6:138:26', said: '{6:139:19}' }, { right: '6:139:2', said: '{6:138:2}' }] };
  assert.match(problems(each).join(), /^recites [\d.]+ lines; the most is 5$/);
  assert.deepEqual(problems({ ...each, isLong: true }), [], 'two ayahs mixed up with each other, on a longer card they asked for');
  assert.ok(problems({ ...card, mistakes: [{ right: '6:131' }] }).length, 'the right words must be named');
});

test('the answer goes on in the line of the front, where the gap was', () => {
  const r = { title: 'T', cue: 'قبل', answer: '**بعد** آخر', back: '', folds: [] }, start = '<div class="title" dir="auto">T</div><div class="ayah" dir="rtl">قبل <span class="';
  assert.equal(passageHtml(r, false), `${start}gap">[...]</span></div>`);
  assert.equal(passageHtml(r, true), `${start}said" id="answer"><b>بعد</b> آخر</span></div>`);
});

test('each similar wording has its own closed part that counts its places, shows the closest and names the rest', () => {
  const place = (from: string, to: string) => ({ from, to }), many = { phrase: '8:53:1-2', places: [place('8:53:1', '8:53:9'), place('22:6:1', '22:6:5')] };
  const card = { id: 't1', batch: 1, createdAt: '', spot: '10:93:17', lang: 'ar' as const, cue: null, recite: ['10:93:15', '10:93:24'] as [string, string], weak: ['10:93:17'], rules: ['x'],
    similar: [{ phrase: '10:93:17-18', places: [place('45:17:15', '45:17:20'), place('27:78:1', '27:78:5')] }, many] };
  const [first, second] = render(card).folds;
  assert.match(first.title, /^المتشابه: /);
  assert.match(first.text, /جاءت في ٣ مواضع، منها هنا \(٩٣\):\n[^]*\[الجاثية: ١٧\]\n[^]*\[النمل: ٧٨\]$/);
  assert.match(second.text, /جاءت في ٩ مواضع:[^]*\n~ والباقي: البقرة ١٧٦ · المائدة ٨٢ · الحج ٦١ و٦٢ · لقمان ٣٠ · محمد ٣ و١١$/);
  const wrong = (similar: typeof card.similar) => problems({ ...card, similar }).join();
  assert.equal(wrong(card.similar), '');
  assert.match(wrong([{ phrase: '10:93:17-18', places: [place('27:78:1', '27:78:5')] }]), /show them all; add 45:17:17/);
  assert.match(wrong([{ ...many, places: [] }]), /show 1 to 3 places/);
  assert.match(wrong([{ phrase: '8:53:1-2', places: [place('27:78:1', '27:78:5')] }]), /does not contain/);
});
