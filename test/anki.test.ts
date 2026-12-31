import assert from 'node:assert/strict';
import { test } from 'node:test';
import './sample.ts';
import type { CardSpec } from '../engine/store.ts';

const { addToAnki } = await import('../engine/anki.ts');
const { sectionOf, takeSection } = await import('../engine/section.ts');

const card = (id: string): CardSpec => ({ id, batch: 1, createdAt: '2026-01-01T00:00:00.000Z', spot: '5:103:20', lang: 'en', cue: ['5:102:1', '5:102:8'], recite: ['5:103:1', '5:103:21'], weak: ['5:103:20'], rules: ['It is {5:103:20-21}.'], similar: [] });
/** An Anki that keeps notes in memory and answers like the MCP server. */
function fakeAnki(spoil = (html: string) => html) {
  const notes: { noteId: number; fields: Record<string, { value: string }> }[] = [], used: string[] = [], models: string[] = [], media: string[] = [], look = { Front: '', Back: '' };
  const fields = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { value: spoil(v).normalize('NFC') }]));
  const call = async (tool: string, args: any = {}): Promise<any> => {
    used.push(tool);
    if (tool === 'modelTemplates') return { templates: { Recite: look } };
    if (tool === 'updateModelTemplates') Object.assign(look, args.templates.Recite);
    if (tool === 'modelNames') return { modelNames: models };
    if (tool === 'storeMediaFile') media.push(args.filename.toLowerCase());
    if (tool === 'createModel') { Object.assign(look, args.cardTemplates[0]); models.push(args.modelName); assert.ok(media.some((m) => args.css.includes(`url("${m}")`)), 'the note type finds its font'); }
    if (tool === 'findNotes') return { noteIds: notes.filter((n) => args.query.includes(`"Id:${n.fields.Id.value}"`)).map((n) => n.noteId) };
    if (tool === 'notesInfo') return { notes: notes.filter((n) => args.notes.includes(n.noteId)) };
    if (tool === 'addNotes') for (const n of args.notes) notes.push({ noteId: notes.length + 1, fields: fields(n.fields) });
    if (tool === 'updateNoteFields') Object.assign(notes.find((n) => n.noteId === args.note.id)!.fields, fields(args.note.fields));
    return {};
  };
  return { notes, used, look, call };
}
test('cards are added once, then updated in place, and nothing is ever deleted', async () => {
  const anki = fakeAnki(), changed = { ...card('t0002'), rules: ['Only here.'] };
  assert.deepEqual(await addToAnki([card('t0001')], anki.call), { added: 1, updated: 0, unchanged: 0 });
  assert.deepEqual(await addToAnki([card('t0001'), card('t0002')], anki.call), { added: 1, updated: 0, unchanged: 1 });
  assert.deepEqual(await addToAnki([card('t0001'), changed], anki.call), { added: 0, updated: 1, unchanged: 1 });
  assert.equal(anki.notes.length, 2);
  assert.equal(anki.used.filter((t) => t === 'createModel').length, 1);
  assert.ok(!anki.used.some((t) => /delete|forget|due|suspend|rate|sync/i.test(t)));
});
test('cards already in Anki get a new look once', async () => {
  const anki = fakeAnki(), updates = () => anki.used.filter((t) => t === 'updateModelTemplates').length;
  await addToAnki([card('t0001')], anki.call);
  const now = anki.look.Back;
  assert.equal(updates(), 0);
  anki.look.Back = 'an older version';
  for (let i = 0; i < 2; i++) await addToAnki([card('t0001')], anki.call);
  assert.deepEqual([updates(), anki.look.Back], [1, now]);
});
test('text that arrives in Anki changed is reported', async () => {
  await assert.rejects(addToAnki([card('t0001')], fakeAnki((s) => s.replace(/\u064e/g, '')).call), /not have these cards as they should be: t0001/);
});
test('sections as people name them', () => {
  const has = (s: string, yes: string[], no: string[]) => { const { has: h } = sectionOf(s); assert.deepEqual([yes.map(h), no.map(h)], [yes.map(() => true), no.map(() => false)], s); };
  has('45', ['45:1', '45:37'], ['44:59', '46:1', '4:5']);
  has('Surah 45', ['45:1'], ['44:59']);
  has('2:142-3:92', ['2:142', '2:286', '3:1', '3:92'], ['2:141', '3:93']);
  has('2:255', ['2:255'], ['2:254', '2:256']);
  has('juz 30', ['78:1', '114:6'], ['77:50']);
  has('juz 1-2', ['1:1', '2:252'], ['2:253']);
  has('pages 1-2', ['1:7', '2:5'], ['2:6']);
  assert.equal(sectionOf('Juz  30').title('en'), 'Juz 30');
  assert.equal(sectionOf('2:142 – 252').title('en'), 'Al-Baqarah 142–252');
  assert.equal(sectionOf('2:142-3:92').title('en'), "Al-Baqarah 142 to Ali 'Imran 92");
  for (const s of ['45', '2:142-3:92', 'juz 30', 'pages 50-60']) assert.match(sectionOf(s).slug, /^[\w.-]+$/);
  for (const bad of ['', '115', '9:200', '3:5-2', '5-3', 'juz 31', 'juz 0', 'pages 600-605', '../x']) assert.throws(() => sectionOf(bad), /no such section/, bad);
  assert.deepEqual(takeSection(['find', '25', '--section', 'juz', '30']), { section: 'juz 30', args: ['find', '25'] });
});
