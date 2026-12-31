// Builds the Anki file (.apkg) from the kept cards. Opening it in Anki adds them; opening a newer one updates the same cards and
// leaves their schedule alone, because every card keeps its own id.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { html, render } from './cards.ts';
import { INDEX, WORDS } from './quran.ts';
import type { CardSpec } from './store.ts';

const MODEL_ID = 1767139200001, DECK_ID = 1767139200002;
export const DECK_NAME = 'Quran::Weak spots', MODEL_NAME = 'Quran weak spot';
/** Lower case, because Anki saves it that way and Android tells the two apart. */
export const FONT = '_amiriquran.woff2';
export const FIELDS = ['Prompt', 'Passage', 'Notes', 'Similar', 'Id'];
export const CARD_CSS = `@font-face { font-family: "Amiri Quran"; src: url("${FONT}"); }
.card { font-family: "Amiri Quran", "Geeza Pro", "Noto Naskh Arabic", serif; font-size: 24px; line-height: 2; text-align: center; color: #1d2421; background: #fff; max-width: 680px; margin: 0 auto; padding: 0 12px; }
.passage { color: #1f5fbf; } .passage b { color: #9a4a00; font-weight: inherit; }
.notes { font-size: 20px; } .notes b { color: #9a4a00; font-weight: inherit; }
details { font-size: 19px; } summary { font-size: 15px; opacity: .75; cursor: pointer; }
.nightMode.card, .nightMode .card, .night_mode .card { color: #e3e8e4; background: #1c2320; }
.nightMode .passage, .night_mode .passage { color: #7fb0ff; }
.nightMode b, .nightMode .passage b, .night_mode b, .night_mode .passage b { color: #ffc35c; }`;
export const FRONT = '<div class="prompt">{{Prompt}}</div>';
export const BACK = `{{FrontSide}}<hr id="answer"><div class="passage">{{Passage}}</div><hr><div class="notes">{{Notes}}</div>{{#Similar}}<details><summary>مواضع مشابهة · Similar ayahs</summary>{{Similar}}</details>{{/Similar}}`;

/** A card as an Anki note. The Id stays the same for good, so a later version finds the same note; it is unique even after starting over. */
export function noteOf(card: CardSpec) {
  const r = render(card), surah = WORDS[INDEX.get(card.recite[0])!].surah;
  const fields: Record<string, string> = { Prompt: html(r.front), Passage: html(r.answer), Notes: html(r.back), Similar: r.more ? html(r.more) : '', Id: `${card.id}-${Date.parse(card.createdAt).toString(36)}` };
  return { fields, tags: ['tarteel', `surah::${String(surah).padStart(3, '0')}`] };
}

export function zip(files: [string, Buffer][]): Buffer {
  const parts: Buffer[] = [], directory: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const packed = deflateRawSync(data), title = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8); head.writeUInt16LE(0x21, 12);
    head.writeUInt32LE(crc32(data), 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(title.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); head.copy(entry, 6, 4, 30); entry.writeUInt32LE(offset, 42);
    parts.push(head, title, packed);
    directory.push(entry, title);
    offset += 30 + title.length + packed.length;
  }
  const end = Buffer.alloc(22), size = directory.reduce((n, b) => n + b.length, 0);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

export async function buildApkg(cards: CardSpec[]): Promise<Buffer> {
  const { DatabaseSync } = await import('node:sqlite');
  const dir = mkdtempSync(join(tmpdir(), 'tarteel-weak-spots-')), file = join(dir, 'collection.anki2');
  try {
    const db = new DatabaseSync(file), now = Date.now(), seconds = Math.floor(now / 1000);
    db.exec(`create table col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
create table notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
create table cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
create table revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
create table graves (usn integer not null, oid integer not null, type integer not null);`);
    const deck = (id: number, name: string) => ({ id, name, mod: seconds, usn: -1, desc: '', dyn: 0, conf: 1, collapsed: false, browserCollapsed: false, extendNew: 0, extendRev: 0, newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] });
    const model = {
      id: MODEL_ID, name: MODEL_NAME, type: 0, mod: seconds, usn: -1, sortf: 4, did: DECK_ID, latexPre: '', latexPost: '', latexsvg: false, req: [[0, 'any', [0]]], tags: [], vers: [], css: CARD_CSS,
      flds: FIELDS.map((name, ord) => ({ name, ord, sticky: false, rtl: name !== 'Id', font: 'Arial', size: 20, media: [] })),
      tmpls: [{ name: 'Recite', ord: 0, qfmt: FRONT, afmt: BACK, did: null, bqfmt: '', bafmt: '' }],
    };
    const conf = { id: 1, name: 'Default', mod: 0, usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, dyn: false, new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 }, rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 }, lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 } };
    db.prepare('insert into col values (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)').run(seconds, now, now,
      JSON.stringify({ nextPos: cards.length + 1, estTimes: true, activeDecks: [1], sortType: 'noteFld', timeLim: 0, sortBackwards: false, addToCur: true, curDeck: 1, newBury: true, newSpread: 0, dueCounts: true, curModel: MODEL_ID, collapseTime: 1200 }),
      JSON.stringify({ [MODEL_ID]: model }), JSON.stringify({ 1: deck(1, 'Default'), [DECK_ID]: deck(DECK_ID, DECK_NAME) }), JSON.stringify({ 1: conf }), '{}');
    const addNote = db.prepare('insert into notes values (?, ?, ?, ?, -1, ?, ?, ?, ?, 0, \'\')'), addCard = db.prepare('insert into cards values (?, ?, ?, 0, ?, -1, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, \'\')');
    cards.forEach((card, i) => {
      const note = noteOf(card), made = Date.parse(card.createdAt), id = made + Number(card.id.slice(1));
      const guid = createHash('sha1').update(`tarteel-weak-spots ${card.createdAt} ${card.id}`).digest('hex').slice(0, 10);
      const fields = FIELDS.map((f) => note.fields[f]), sum = parseInt(createHash('sha1').update(fields[0].replace(/<[^>]+>/g, '')).digest('hex').slice(0, 8), 16);
      addNote.run(id, guid, MODEL_ID, seconds, ` ${note.tags.join(' ')} `, fields.join('\x1f'), note.fields.Id, sum);
      addCard.run(id, id, DECK_ID, seconds, i + 1);
    });
    db.close();
    return zip([['collection.anki2', readFileSync(file)], ['0', readFileSync(new URL('../web/AmiriQuran.woff2', import.meta.url))], ['media', Buffer.from(JSON.stringify({ 0: FONT }))]]);
  } finally {
    rmSync(dir, { recursive: true });
  }
}
