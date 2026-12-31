// The two pages: reviewing the cards, and setting up Anki. State comes from the server, which is asked every two seconds so the page follows what the agent does.
const $ = (id) => document.getElementById(id);
const STEPS = ['review', 'anki'];
let state = null, step = '', currentId = null, isFirst = true;
const open = new Set(), history = [];

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'html') node.innerHTML = v; // built and escaped by the server
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const plural = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;

function fail(message) { $('error').textContent = message; $('error').hidden = !message; }
async function call(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, body: body === undefined ? body : JSON.stringify(body) });
  } catch { throw new Error('The app has stopped. Start it again, or ask your agent to.'); }
  const answer = await res.json();
  if (!res.ok) throw new Error(answer);
  return answer;
}
/** Runs an action, shows its error if it fails, then shows the new state. */
async function act(run) {
  try { await run(); fail(''); await load(); } catch (e) { fail(e.message); await load(true); }
}

async function load(keepError = false) {
  let next;
  try { next = await call('GET', '/api/state'); } catch (e) { return fail(e.message); }
  if (!keepError && $('error').textContent.startsWith('The app has stopped')) fail('');
  const before = JSON.stringify(state);
  state = next;
  if (JSON.stringify(state) !== before) render();
  if (isFirst) { isFirst = false; go(location.hash.slice(1)); }
}
setInterval(() => { if (!document.hidden) load(); }, 2000);

function go(name) {
  step = STEPS.includes(name) ? name : 'review';
  if (location.hash !== `#${step}`) window.history.replaceState(null, '', `#${step}`);
  for (const s of STEPS) $(s).hidden = s !== step;
  window.scrollTo(0, 0);
  render();
}
window.addEventListener('hashchange', () => state && go(location.hash.slice(1)));

function render() {
  if (!state) return;
  for (const a of $('steps').children) {
    a.toggleAttribute('aria-current', a.hash.slice(1) === step);
  }
  if (step === 'review') renderReview();
  if (step === 'anki') renderAnki();
}

// Review
const kept = () => state.cards.filter((c) => c.verdict?.verdict === 'keep');
const newest = () => Math.max(0, ...state.cards.map((c) => c.batch));
const shown = () => state.cards.filter((c) => c.batch === newest() || !c.verdict);
const undecided = () => shown().filter((c) => !c.verdict);
function renderReview() {
  const list = shown(), left = undecided().length, needsAgent = list.filter((c) => ['fix', 'comment'].includes(c.verdict?.verdict));
  const isSent = needsAgent.length > 0 && state.events.reviewed && needsAgent.every((c) => c.verdict.at <= state.events.reviewed);
  $('empty').hidden = state.cards.length > 0;
  $('preparing').hidden = state.areCardsReady || !state.cards.length;
  for (const id of ['review-tools', 'card-list', 'send-bar']) $(id).hidden = !state.areCardsReady || !state.cards.length;
  const earlier = state.cards.filter((c) => !list.includes(c));
  $('earlier').hidden = !earlier.length || !state.areCardsReady;
  $('review-lead').textContent = !state.cards.length ? '' : 'Read the front, recite on until the place it names, then show the answer. Nothing goes into Anki until you say so.';
  if (!list.some((c) => c.id === currentId)) currentId = (undecided()[0] ?? list[0])?.id;
  fill($('card-list'), list);
  fill($('earlier-list'), earlier);
  $('progress').textContent = `${list.length - left} of ${list.length} decided`;
  $('undo').disabled = !history.length;
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang));
  $('send').disabled = left > 0 || isSent || (!needsAgent.length && !kept().length);
  $('send').textContent = left ? 'Done' : needsAgent.length ? (isSent ? 'Sent' : 'Send to your agent') : kept().length ? 'Next: Anki' : 'Done';
  $('send-status').textContent = left ? `${plural(left, 'card')} to go` : isSent ? 'Sent. The changed cards will appear here. If nothing happens, tell your agent: check my review.' : needsAgent.length ? `${plural(needsAgent.length, 'card')} for your agent to look at` : 'All decided';
}
/** Replaces only the cards that changed, and never the one being typed in. */
function fill(box, cards) {
  const old = new Map([...box.children].map((n) => [n.dataset.id, n]));
  const nodes = cards.map((c) => {
    const key = JSON.stringify(c) + open.has(c.id), node = old.get(c.id);
    if (node && (node.dataset.key === key || (node.contains(document.activeElement) && document.activeElement.matches('textarea') && node.dataset.hash === c.hash))) return node;
    const focused = node?.contains(document.activeElement) ? document.activeElement.dataset.f : null, made = cardNode(c);
    made.dataset.key = key;
    if (focused) queueMicrotask(() => made.querySelector(`[data-f="${focused}"]`)?.focus());
    return made;
  });
  if (nodes.length !== box.children.length || nodes.some((n, i) => n !== box.children[i])) {
    nodes.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] ?? null); });
    while (box.children.length > nodes.length) box.lastChild.remove();
  }
  for (const n of nodes) n.classList.toggle('current', n.dataset.id === currentId && box.id === 'card-list');
}
const VERDICTS = [['keep', undefined, 'Keep', '1'], ['fix', undefined, 'Fix', '2'], ['drop', 'not-worth', 'Drop, not worth it', '3'], ['drop', 'known', 'Drop, I know it', '4'], ['comment', undefined, 'Comment', 'c']];
function cardNode(c) {
  const v = c.verdict, isOpen = open.has(c.id), needsText = v && ['fix', 'comment'].includes(v.verdict);
  return el('article', { class: `card${v ? ` v-${v.verdict}` : ''}`, 'data-id': c.id, 'data-hash': c.hash, onpointerdown: () => { if (currentId !== c.id && shown().some((x) => x.id === c.id)) { currentId = c.id; for (const n of $('card-list').children) n.classList.toggle('current', n.dataset.id === c.id); } } },
    c.earlier?.comment ? el('div', { class: 'request' }, `You asked: ${c.earlier.comment}`) : null,
    c.reply ? el('div', { class: 'reply' }, `Your agent: ${c.reply}`) : null,
    el('div', { class: 'ar', lang: 'ar', html: isOpen ? c.answer : c.front }),
    el('button', { type: 'button', class: 'show', 'data-f': 'show', 'aria-expanded': String(isOpen), onclick: () => toggle(c.id) }, el('kbd', {}, 's'), isOpen ? 'Hide answer' : 'Show answer'),
    isOpen ? el('div', { class: 'answer' }, el('div', { class: 'ar notes', html: c.back }),
      c.folds ? el('div', { class: 'ar more', html: c.folds }) : null) : null,
    el('div', { class: 'verdict' }, ...VERDICTS.map(([verdict, dropReason, text, key]) => el('button', { type: 'button', 'data-v': verdict, 'data-f': key,
      'aria-pressed': String(v?.verdict === verdict && v.dropReason === dropReason), onclick: () => choose(c.id, verdict, dropReason) }, el('kbd', {}, key), text))),
    needsText ? el('textarea', { dir: 'auto', 'data-f': 'text', 'aria-label': 'What should change?', placeholder: v.verdict === 'fix' ? 'What should change?' : 'What do you want to say or ask?', oninput: (e) => saveText(c.id, e.target.value), onblur: (e) => saveText(c.id, e.target.value, true) }, v.comment ?? '') : null);
}
const byId = (id) => state.cards.find((c) => c.id === id);
function toggle(id) { if (!open.delete(id)) open.add(id); renderReview(); }
const put = (id, body) => call('PUT', `/api/verdicts/${id}`, { ...body, hash: byId(id).hash });
async function choose(id, verdict, dropReason) {
  const c = byId(id), was = c.verdict, isSame = was?.verdict === verdict && was.dropReason === dropReason;
  history.push([id, was]);
  await act(() => put(id, isSame ? {} : { verdict, dropReason, comment: was?.comment }));
  if (isSame) return;
  if (['fix', 'comment'].includes(verdict)) document.querySelector(`[data-id="${id}"] textarea`)?.focus();
  else advance();
}
let timer, saving = Promise.resolve();
function saveText(id, comment, isNow = false) {
  clearTimeout(timer);
  const verdict = byId(id)?.verdict?.verdict;
  if (!['fix', 'comment'].includes(verdict) || (byId(id).verdict.comment ?? '') === comment) return;
  const run = () => { saving = act(() => put(id, { verdict, comment })); };
  if (isNow) run(); else timer = setTimeout(run, 500);
}
function advance() { const next = undecided()[0]; if (next) select(next.id); }
function select(id) { currentId = id; renderReview(); document.querySelector('.card.current')?.scrollIntoView({ block: 'center' }); }
function move(by) { const list = shown(), i = list.findIndex((c) => c.id === currentId); select(list[Math.min(list.length - 1, Math.max(0, i + by))].id); }
async function undo() {
  const last = history.pop();
  if (!last || !byId(last[0])) return;
  await act(() => put(last[0], last[1] ?? {}));
  select(last[0]);
}
function setMode() { const on = document.body.classList.toggle('one'); $('mode').setAttribute('aria-pressed', String(on)); }
$('undo').onclick = undo;
$('mode').onclick = setMode;
$('show-keys').onclick = () => document.querySelector('.keys').showModal();
for (const b of document.querySelectorAll('[data-lang]')) b.onclick = () => act(() => call('PUT', '/api/lang', { lang: b.dataset.lang }));
$('send').onclick = async () => {
  await saving;
  const needsAgent = shown().some((c) => ['fix', 'comment'].includes(c.verdict?.verdict));
  await act(() => call('POST', '/api/send-review'));
  if (!needsAgent) go('anki');
};
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (step !== 'review' || !state.areCardsReady || document.querySelector('dialog[open]')) return;
  if (t.matches('textarea')) {
    if (e.key === 'Escape') t.blur();
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); t.blur(); advance(); }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || !currentId) return;
  const verdict = VERDICTS.find((v) => v[3] === e.key);
  const keys = { s: () => toggle(currentId), u: undo, f: setMode, j: () => move(1), k: () => move(-1), '?': () => document.querySelector('.keys').showModal() };
  if (!verdict && !keys[e.key]) return;
  e.preventDefault();
  if (verdict) choose(currentId, verdict[0], verdict[1]); else keys[e.key]();
});

// Anki
function renderAnki() {
  const waiting = kept().filter((c) => !c.isInAnki).length, areIn = kept().length > 0 && !waiting;
  $('anki-title').textContent = areIn ? 'Your cards are in Anki' : 'Anki';
  $('anki-lead').textContent = areIn ? `${plural(kept().length, 'card')} in the deck "Quran::Weak spots".` : waiting ? `${plural(waiting, 'card')} you kept ${waiting === 1 ? 'is' : 'are'} not in Anki yet. Your agent adds ${waiting === 1 ? 'it' : 'them'}; Anki has to be open on this computer.` : 'Your agent adds the cards you keep. It needs Anki on this computer, set up once.';
  $('anki-in').hidden = !areIn;
  $('anki-setup').hidden = areIn;
  $('anki-file').hidden = areIn || !waiting;
}

load();
