// Puts the kept cards into Anki through the Anki MCP server (https://github.com/ankimcp/anki-mcp-server), which talks to Anki on this
// computer. The code calls the server itself, so ayah text goes from quran/ to Anki letter for letter and is never retyped by the AI agent.
// Needs Anki open, with the AnkiConnect add-on (code 2055492159).
// Run: node engine/anki.ts check    is Anki reachable? (changes nothing)
//      node engine/anki.ts add      add the kept cards, or update the ones already there; never deletes and never touches the schedule
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { BACK, CARD_CSS, DECK_NAME, FIELDS, FONT, FRONT, MODEL_NAME, noteOf } from './apkg.ts';
import { cardHash } from './cards.ts';
import { loadCards, loadState, updateState, type CardSpec } from './store.ts';

const SERVER = '@ankimcp/anki-mcp-server@0.28.1', TIMEOUT = 180_000;
export type Call = (tool: string, args?: Record<string, unknown>) => Promise<any>;

/** Starts the MCP server and returns a way to call its tools. */
async function connect(): Promise<{ call: Call; close: () => void }> {
  const child = spawn('npx', ['-y', SERVER, '--stdio'], { stdio: ['pipe', 'pipe', 'ignore'], shell: process.platform === 'win32' });
  const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  const failAll = (message: string) => { for (const w of waiting.values()) w.reject(new Error(message)); waiting.clear(); };
  child.on('error', () => failAll('The Anki MCP server could not start: npx was not found.'));
  child.on('exit', () => failAll('The Anki MCP server stopped. Is there an internet connection? It is downloaded the first time.'));
  child.stdin.on('error', () => {});
  createInterface({ input: child.stdout }).on('line', (line) => {
    let message: any;
    try { message = JSON.parse(line); } catch { return; }
    const w = waiting.get(message.id);
    if (!w) return;
    waiting.delete(message.id);
    if (message.error) w.reject(new Error(message.error.message)); else w.resolve(message.result);
  });
  let next = 1;
  const request = (method: string, params: unknown) => new Promise<any>((resolve, reject) => {
    const id = next++, timer = setTimeout(() => { waiting.delete(id); reject(new Error('The Anki MCP server did not answer in time.')); }, TIMEOUT);
    waiting.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const close = () => { child.stdin.end(); child.kill(); };
  try {
    await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'weak-spots', version: '1' } });
  } catch (e) { close(); throw e; }
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  return {
    close,
    call: async (tool, args = {}) => {
      const result = await request('tools/call', { name: tool, arguments: args }), text = result.content?.[0]?.text ?? '';
      let value = result.structuredContent;
      try { value ??= JSON.parse(text); } catch { value = text; }
      if (result.isError || value?.success === false) throw new Error(typeof value === 'string' ? value : value?.error ?? text);
      return value;
    },
  };
}

const same = (a: string, b: string) => a.normalize('NFC') === b.normalize('NFC');
/** Adds new cards and updates changed ones, then reads them back to be sure that Anki has exactly this text. */
export async function addToAnki(cards: CardSpec[], call: Call): Promise<{ added: number; updated: number; unchanged: number }> {
  const notes = cards.map(noteOf), done = { added: 0, updated: 0, unchanged: 0 };
  const find = async () => {
    const { noteIds: ids = [] } = await call('findNotes', { query: notes.map((n) => `"Id:${n.fields.Id}"`).join(' OR ') });
    const { notes: found = [] } = ids.length ? await call('notesInfo', { notes: ids }) : {};
    return new Map<string, { noteId: number; fields: Record<string, { value: string }> }>(found.map((n: any) => [n.fields.Id?.value, n]));
  };
  const differs = (n: (typeof notes)[number], there: { fields: Record<string, { value: string }> }) => FIELDS.some((f) => !same(there.fields[f]?.value ?? '', n.fields[f]));

  const { modelNames = [] } = await call('modelNames');
  if (!modelNames.includes(MODEL_NAME)) {
    await call('storeMediaFile', { filename: FONT, data: readFileSync(new URL('../web/AmiriQuran.woff2', import.meta.url)).toString('base64') });
    await call('createModel', { modelName: MODEL_NAME, inOrderFields: FIELDS, css: CARD_CSS, cardTemplates: [{ Name: 'Recite', Front: FRONT, Back: BACK }] });
  }
  else {
    // Cards made by an older version get the new look. Someone's own styling stays as long as the design is the same.
    const { templates } = await call('modelTemplates', { modelName: MODEL_NAME }), old = templates?.Recite;
    if (old && (old.Front !== FRONT || old.Back !== BACK)) {
      await call('updateModelTemplates', { modelName: MODEL_NAME, templates: { Recite: { Front: FRONT, Back: BACK } } });
      await call('updateModelStyling', { modelName: MODEL_NAME, css: CARD_CSS });
    }
  }
  const before = await find(), missing = notes.filter((n) => !before.has(n.fields.Id));
  for (const n of notes) {
    const there = before.get(n.fields.Id);
    if (!there) continue;
    if (!differs(n, there)) { done.unchanged++; continue; }
    await call('updateNoteFields', { note: { id: there.noteId, fields: n.fields } });
    done.updated++;
  }
  if (missing.length) {
    await call('createDeck', { deckName: DECK_NAME });
    // Two cards may open with the same words; the Id field is what tells them apart.
    await call('addNotes', { deckName: DECK_NAME, modelName: MODEL_NAME, allowDuplicate: true, notes: missing.map((n) => ({ fields: n.fields, tags: n.tags })) });
    done.added = missing.length;
  }
  const after = await find(), bad = notes.filter((n) => { const there = after.get(n.fields.Id); return !there || differs(n, there); });
  if (bad.length) throw new Error(`Anki does not have these cards as they should be: ${bad.map((n) => n.fields.Id).join(', ')}. Run this again.`);
  return done;
}

if (import.meta.main) {
  const command = process.argv[2], state = loadState(), kept = loadCards().filter((c) => state.verdicts[c.id]?.verdict === 'keep');
  let server: Awaited<ReturnType<typeof connect>> | undefined;
  try {
    if (command !== 'check' && command !== 'add') throw new Error('Usage: node engine/anki.ts check | add');
    if (command === 'add' && !kept.length) throw new Error('No card is kept yet.');
    server = await connect();
    try { await server.call('modelNames'); } catch (e) {
      throw new Error(`Anki did not answer (${(e as Error).message.split('\n')[0]}). Open Anki on this computer. If it is open, it needs the AnkiConnect add-on: Tools, Add-ons, Get Add-ons, code 2055492159, then restart Anki.`);
    }
    if (command === 'check') console.log('Anki is ready.');
    else { const r = await addToAnki(kept, server.call); updateState((s) => { for (const c of kept) s.inAnki[c.id] = cardHash(c); }); console.log(`In Anki, deck "${DECK_NAME}": ${r.added} added, ${r.updated} updated, ${r.unchanged} already there. Read back and correct.`); }
  } catch (e) { console.error((e as Error).message); process.exitCode = 1; } finally { server?.close(); }
}
