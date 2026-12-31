import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rules, type Get } from '../engine/rules.ts';

const verses = (...keys: string[]) => keys.map((k) => { const [surah_number, number] = k.split(':').map(Number); return { surah_number, number }; });
const cards = [
  { id: 1, lessons: [{ title: 'x', explanation: 'الأعراف **وحدها**\nثم طه', book: [{ book: 'bahja', page: 120 }, { book: 'web', page: 1 }] }], verses: verses('7:123', '20:71') },
  { id: 2, lessons: [{ title: 'x', explanation: 'قاعدة أخرى', book: [] }], verses: verses('7:123', '26:49') },
];
const entries = [{
  id: 'e', members: [{ ayah: '7:123' }, { ayah: '20:71' }], sources: [{ id: 'durra', ref: 'الإسكافي، درة التنزيل، تحقيق', locator: 'vol. 2, p. 9' }],
  explanations: [{ ayahs: ['7:123'], source_id: 'durra', summary: 'عن واحدة' }, { ayahs: ['7:123', '20:71'], source_id: 'durra', summary: 'عن الاثنتين' }, { ayahs: ['20:71'], source_id: 'durra', summary: 'غيرها' }],
}];
const asked: string[] = [];
const from: Get = async (url) => { asked.push(url); if (url.endsWith('/s/9.json')) throw new Error('offline'); return url.includes('/s/') ? cards : { entries }; };

test('a pair gets the rule and the reasons about both, with their books', async () => {
  const out = await rules(['7:123/20:71'], from);
  assert.match(out, /RULE الأعراف وحدها \/ ثم طه\n.*see بهجة النظر لنيرة الطهطاوي، ص 120$/m);
  assert.ok(out.indexOf('عن الاثنتين') < out.indexOf('عن واحدة'), 'the reason about both comes first');
  assert.match(out, /الإسكافي، درة التنزيل, vol\. 2, p\. 9/);
  assert.ok(!out.includes('قاعدة أخرى') && !out.includes('غيرها'));
});
test('a pair nobody wrote about still gets the rules on its first ayah', async () => assert.match(await rules(['7:123/15:34'], from), /nothing on the two together; rules on 7:123[^]*قاعدة أخرى\n.*from no book/));
test('one site being down does not stop the rest', async () => { const out = await rules(['9:8', '7:123'], from); assert.match(out, /Could not read raed-alshehri\.github\.io \(offline\)/); assert.match(out, /7:123: 4 found/); });
test('only surah numbers are sent', async () => { asked.length = 0; await rules(['7:123/20:71'], from); assert.ok(asked.every((u) => !u.includes('123'))); });
test('anything but ayahs is refused', async () => { await assert.rejects(rules(['تكسبون'], from), /write ayahs as/); });
