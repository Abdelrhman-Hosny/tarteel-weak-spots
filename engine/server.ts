// The app: guide, the "What to fix" page, weak spots, card review and the Anki file, on this computer only.
// Run: node engine/server.ts [--port 4330] [--no-open]
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, WINDOW_DAYS, withSimilar } from './analyze.ts';
import { buildApkg } from './apkg.ts';
import { cardHash, changeLang, foldsHtml, passageHtml, html, pick, render } from './cards.ts';
import { ImportError, importZip } from './import.ts';
import { macApp } from './get-mac.ts';
import { INDEX, WORDS, surahName, textOf } from './quran.ts';
import { DATA_DIR, dataPath, loadCards, loadImported, loadState, updateState, type State, type Verdict } from './store.ts';

const args = process.argv.slice(2), port = Number(args[args.indexOf('--port') + 1 || args.length] ?? 4330);
const WEB = fileURLToPath(new URL('../web', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const SHOWN_SPOTS = 30, MAX_UPLOAD = 300_000_000, MAX_JSON = 1_000_000;

async function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    if ((size += part.length) > max) throw new ImportError('That file is too large.');
    parts.push(part);
  }
  return Buffer.concat(parts);
}
const json = async (req: IncomingMessage) => JSON.parse((await readBody(req, MAX_JSON)).toString() || '{}');

// The import is parsed once per change of the file: a few years of history is tens of megabytes.
let cache: { key: string; imported: ReturnType<typeof loadImported> } | null = null;
function imported(state: State) {
  const key = state.events.imported ?? '';
  if (!cache || cache.key !== key) cache = { key, imported: loadImported() };
  return cache.imported;
}

// The two buttons run the same scripts the agent can run; the page shows what they say.
let fetching: ChildProcess | null = null, fetchLines: string[] = [];
function startFetch(from: 'mac' | 'web') {
  if (fetching) return;
  fetchLines = [from === 'mac' ? 'Looking for the Tarteel app…' : 'Opening a browser window…'];
  fetching = spawn(process.execPath, [fileURLToPath(new URL(from === 'mac' ? './get-mac.ts' : './get-export.ts', import.meta.url))], { stdio: ['ignore', 'pipe', 'pipe'] });
  const add = (d: Buffer) => fetchLines.push(...d.toString().split('\n').filter((l) => l.trim() && !/Warning|--trace/.test(l)));
  fetching.stdout!.on('data', add);
  fetching.stderr!.on('data', add);
  fetching.on('close', () => { fetching = null; });
}
const PERSONAL = ['tarteel.json', 'cards.json', 'state.json', 'what-to-fix.json', 'what-to-fix.html', 'export.zip', 'browser'];

function appState() {
  const state = loadState(), data = imported(state), cards = loadCards();
  const at = data?.sessions.map((s) => s.at) ?? [];
  return {
    mac: macApp(), lang: state.lang, picks: state.picks, areCardsReady: state.areCardsReady, report: !existsSync(dataPath('what-to-fix.html')) ? 'none' : state.reportFor === data?.importedAt ? 'ready' : 'old', events: state.events, handled: state.handled, windowDays: WINDOW_DAYS, fetching: { isRunning: !!fetching, lines: fetchLines },
    data: data && { importedAt: data.importedAt, sessions: data.sessions.length, mistakes: data.mistakes.length, from: at.reduce((a, b) => Math.min(a, b), Infinity), to: at.reduce((a, b) => Math.max(a, b), 0) },
    cards: cards.map((c) => {
      const r = render(c), v = state.verdicts[c.id], hash = cardHash(c);
      // A card rewritten after its verdict is undecided again, unless it was already kept.
      const isCurrent = v && (v.hash === hash || v.verdict === 'keep');
      return { id: c.id, batch: c.batch, hash, isInAnki: state.inAnki[c.id] === hash, reply: c.reply, front: passageHtml(r, false), answer: passageHtml(r, true), back: html(r.back), folds: foldsHtml(r), verdict: isCurrent ? v : null, earlier: v && !isCurrent ? v : null };
    }),
  };
}

function shownSpots() {
  const state = loadState(), data = imported(state), spots = data ? analyze(data, loadCards(), state) : [];
  // A spot with a card comes back only when it went wrong again since.
  const open = spots.filter((s) => !s.cardId || s.sinceCard! >= 2);
  return {
    total: open.length, carded: spots.length - open.length,
    spots: open.slice(0, SHOWN_SPOTS).map(withSimilar).map((s) => {
      const from = INDEX.get(s.words[0].ref)!, to = INDEX.get(s.words.at(-1)!.ref)!, surah = WORDS[from].surah;
      let a = from, b = to;
      while (a > 0 && WORDS[a - 1].surah === surah && from - a < 5) a--;
      while (b < WORDS.length - 1 && WORDS[b + 1].surah === surah && b - to < 5) b++;
      return {
        id: s.id, surah, ayahs: s.ayahs, sessions: s.sessions, recited: s.recited, lastAt: s.lastAt, cardId: s.cardId, sinceCard: s.sinceCard,
        name: surahName(surah, 'en'), arabicName: surahName(surah, 'ar'), html: html(textOf(a, b, new Set(s.words.map((w) => w.ref)))),
        words: s.words.map((w) => ({
          text: w.text, sessions: w.sessions, peeks: w.peeks,
          said: w.said.filter((x) => x.sessions >= 2 || x.similar.length).map((x) => ({
            text: x.text, sessions: x.sessions,
            similar: x.similar.slice(0, 2).map((m) => ({ text: textOf(INDEX.get(m.from)!, INDEX.get(m.to)!), place: `${surahName(Number(m.from.split(':')[0]), 'en')} ${m.from.split(':')[1]}` })),
          })),
        })),
      };
    }),
  };
}

const server = createServer(async (req, res) => {
  const send = (status: number, body: string | Buffer, type = 'application/json', extra = {}) =>
    res.writeHead(status, { 'Content-Type': type.startsWith('text') || type.endsWith('json') ? `${type}; charset=utf-8` : type, 'Cache-Control': 'no-store', ...extra }).end(body);
  try {
    // Only this computer's own page may talk to the app: other websites open in the browser may not.
    const own = [`localhost:${port}`, `127.0.0.1:${port}`], origin = req.headers.origin;
    if (!own.includes(req.headers.host ?? '') || (origin && !own.some((h) => origin === `http://${h}`))) return send(403, '"Not allowed"');
    const { pathname } = new URL(req.url ?? '/', 'http://localhost'), route = `${req.method} ${pathname}`;
    if (route === 'GET /api/state') return send(200, JSON.stringify(appState()));
    if (route === 'GET /api/spots') return send(200, JSON.stringify(shownSpots()));
    if (route === 'POST /api/fetch') { startFetch((await json(req)).from === 'mac' ? 'mac' : 'web'); return send(200, 'true'); }
    if (route === 'POST /api/stop-fetch') { fetching?.kill(); return send(200, 'true'); }
    if (route === 'POST /api/forget') {
      fetching?.kill();
      const sectionPages = existsSync(DATA_DIR) ? readdirSync(DATA_DIR).filter((f) => /^section-[\w.-]+\.(json|html)$/.test(f)) : [];
      for (const name of [...PERSONAL, ...sectionPages]) rmSync(dataPath(name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      cache = null;
      fetchLines = [];
      console.log('FORGOTTEN');
      return send(200, 'true');
    }
    if (route === 'POST /api/import') {
      importZip(await readBody(req, MAX_UPLOAD));
      console.log('IMPORTED');
      return send(200, 'true');
    }
    if (route === 'PUT /api/lang') {
      const { lang } = await json(req);
      if (lang !== 'ar' && lang !== 'en') return send(400, '"Unknown language"');
      changeLang(lang);
      return send(200, 'true');
    }
    if (route === 'POST /api/picks') {
      const { picks } = await json(req);
      if (!Array.isArray(picks) || !picks.length || picks.length > 5 || !picks.every((p) => INDEX.has(p))) return send(400, '"Pick 1 to 5 weak spots"');
      pick(picks);
      updateState((s) => { s.events.picked = new Date().toISOString(); });
      console.log(`PICKED ${picks.join(' ')}`);
      return send(200, 'true');
    }
    if (route === 'POST /api/show-drafts') {
      updateState((s) => { s.areCardsReady = true; });
      return send(200, 'true');
    }
    if (req.method === 'PUT' && pathname.startsWith('/api/verdicts/')) {
      const id = pathname.slice('/api/verdicts/'.length), card = loadCards().find((c) => c.id === id), body = await json(req) as Partial<Verdict>;
      if (!card) return send(404, '"No such card"');
      if (body.hash !== cardHash(card)) return send(409, '"This card has just changed. Please look at it again."');
      if (body.verdict && !['keep', 'fix', 'drop', 'comment'].includes(body.verdict)) return send(400, '"Unknown verdict"');
      updateState((s) => {
        if (!body.verdict) delete s.verdicts[id];
        else s.verdicts[id] = { verdict: body.verdict, hash: body.hash!, at: new Date().toISOString(), ...(body.verdict === 'drop' ? { dropReason: body.dropReason === 'known' ? 'known' : 'not-worth' } : {}), ...(body.comment ? { comment: String(body.comment).slice(0, 5000) } : {}) };
      });
      return send(200, 'true');
    }
    if (route === 'POST /api/send-review') {
      updateState((s) => { s.events.reviewed = new Date().toISOString(); });
      console.log('REVIEWED');
      return send(200, 'true');
    }
    if (route === 'GET /what-to-fix') {
      const file = dataPath('what-to-fix.html');
      return existsSync(file) ? send(200, readFileSync(file), 'text/html') : send(404, 'This page is not ready yet.', 'text/plain');
    }
    if (route === 'GET /weak-spots.apkg') {
      const state = loadState(), kept = loadCards().filter((c) => state.verdicts[c.id]?.verdict === 'keep');
      if (!kept.length) return send(404, 'Keep at least one card first.', 'text/plain');
      return send(200, await buildApkg(kept), 'application/octet-stream', { 'Content-Disposition': 'attachment; filename="quran-weak-spots.apkg"' });
    }
    if (req.method === 'GET') {
      const name = pathname === '/' ? 'index.html' : pathname.slice(1), file = join(WEB, name);
      if (/^[\w.-]+$/.test(name) && existsSync(file)) return send(200, readFileSync(file), TYPES[extname(name)] ?? 'application/octet-stream');
    }
    send(404, '"Not found"');
  } catch (e) {
    if (e instanceof ImportError || e instanceof SyntaxError) return send(400, JSON.stringify(e instanceof ImportError ? e.message : 'That could not be read.'));
    console.error(e);
    send(500, '"Something went wrong. Ask your AI agent to look at the app\'s output."');
  }
});
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy: the app may already be open at http://localhost:${port}/` : e.message);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}/`;
  console.log(`Open ${url}\nSaving to ${dataPath('')}`);
  if (args.includes('--no-open')) return;
  const [command, ...rest] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url];
  execFile(command, rest, () => {});
});
