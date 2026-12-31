// The two pages in the browser, on this computer only: reviewing the cards, and setting up Anki. All the rest happens in the chat with the agent.
// Run: node engine/server.ts [--port 4330] [--no-open]
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApkg } from './apkg.ts';
import { cardHash, changeLang, foldsHtml, passageHtml, html, render } from './cards.ts';
import { openInBrowser } from './open.ts';
import { dataPath, loadCards, loadState, updateState, type Verdict } from './store.ts';

const args = process.argv.slice(2), port = Number(args[args.indexOf('--port') + 1 || args.length] ?? 4330);
const WEB = fileURLToPath(new URL('../web', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const MAX_JSON = 1_000_000;

async function json(req: IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    if ((size += part.length) > MAX_JSON) throw new SyntaxError('too large');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString() || '{}');
}

function appState() {
  const state = loadState();
  return {
    lang: state.lang, areCardsReady: state.areCardsReady, events: state.events,
    cards: loadCards().map((c) => {
      const r = render(c), v = state.verdicts[c.id], hash = cardHash(c);
      // A card rewritten after its verdict is undecided again, unless it was already kept.
      const isCurrent = v && (v.hash === hash || v.verdict === 'keep');
      return { id: c.id, batch: c.batch, hash, isInAnki: state.inAnki[c.id] === hash, reply: c.reply, front: passageHtml(r, false), answer: passageHtml(r, true), back: html(r.back), folds: foldsHtml(r), verdict: isCurrent ? v : null, earlier: v && !isCurrent ? v : null };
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
    if (route === 'PUT /api/lang') {
      const { lang } = await json(req);
      if (lang !== 'ar' && lang !== 'en') return send(400, '"Unknown language"');
      changeLang(lang);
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
    if (e instanceof SyntaxError) return send(400, '"That could not be read."');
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
  if (!args.includes('--no-open')) openInBrowser(url);
});
