// Waits until the person finishes the review in the browser, then says what they decided. The agent runs this in the background.
// Run: node engine/wait.ts reviewed [--minutes 120]
import { loadState, updateState } from './store.ts';

const minutes = Number(process.argv[process.argv.indexOf('--minutes') + 1 || process.argv.length] ?? 120);
if (process.argv[2] !== 'reviewed') {
  console.error('Usage: node engine/wait.ts reviewed [--minutes 120]');
  process.exit(1);
}
for (const until = Date.now() + minutes * 60_000; Date.now() < until; await new Promise((r) => setTimeout(r, 1000))) {
  const state = loadState(), at = state.events.reviewed;
  if (!at || at === state.handled.reviewed) continue;
  updateState((s) => { s.handled.reviewed = at; });
  const count = (v: string) => Object.values(state.verdicts).filter((x) => x.verdict === v).length;
  console.log(`reviewed: ${count('keep')} keep, ${count('fix')} fix, ${count('comment')} comment, ${count('drop')} drop`);
  process.exit(0);
}
console.log('Nothing yet.');
process.exit(2);
