import './sample.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CardSpec } from '../engine/store.ts';

const { meaningText, meanings, withMeanings } = await import('../engine/tafsir.ts');
const TEXT = 'نص  كما هو، «بلا» تغيير.';
const asked: string[] = [];
const from = async (url: string) => {
  asked.push(url);
  if (url.includes('/browse/')) return '<path d="V10"/><bdi>V1.0.1</bdi>';
  const [sura, aya] = url.split('/').slice(-2);
  return JSON.stringify({ result: { sura, aya, translation: TEXT, footnotes: aya === '139' ? 'حاشية' : null } });
};
const card = (id: string, weak: string[]): CardSpec => ({ id, batch: 1, createdAt: '', spot: weak[0], lang: 'ar', cue: null, recite: [weak[0], weak[0]], weak, rules: [], similar: [] });

test('a meaning is the published text, unchanged, with its source and version', async () => {
  const [one, two] = await meanings(['6:138', '6:139'], 'ar', from);
  assert.deepEqual(one, { ayah: '6:138', text: TEXT, source: 'التفسير الميسر، QuranEnc.com، الإصدار 1.0.1' });
  assert.equal(meaningText([one], 'ar'), `${TEXT}\n~ ${one.source}`);
  assert.equal(meaningText([one, two], 'ar'), `١٣٨: ${TEXT}\n١٣٩: ${TEXT}\n~ حاشية\n~ ${one.source}`);
});
test('each weak ayah is asked for once, by its number alone', async () => {
  asked.length = 0;
  const { cards } = await withMeanings([card('a', ['6:138:24', '6:138:26']), card('b', ['6:138:1', '6:139:2'])], from);
  assert.deepEqual(cards.map((c) => c.meaning!.map((m) => m.ayah)), [['6:138'], ['6:138', '6:139']]);
  assert.deepEqual(asked.map((u) => u.replace('https://quranenc.com/', '')), ['ar/browse/arabic_moyassar', 'api/v1/translation/aya/arabic_moyassar/6/138', 'api/v1/translation/aya/arabic_moyassar/6/139']);
});
test('a card stays as it is when the site is down or answers with another ayah', async () => {
  const cards = [card('a', ['6:138:24'])];
  assert.deepEqual(await withMeanings(cards, async () => { throw new Error('offline'); }), { cards, failed: 'offline' });
  assert.match((await withMeanings(cards, async (url) => (url.includes('/aya/') ? from(url.replace('138', '137')) : from(url)))).failed!, /no text for 6:138/);
});
