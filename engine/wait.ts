// Waits until the person does something in the app, then says what. The agent runs this in the background.
// Run: node engine/wait.ts imported | picked | reviewed [--minutes 120]
import { loadState, updateState, type EventName } from './store.ts';

const name = process.argv[2] as EventName, minutes = Number(process.argv[process.argv.indexOf('--minutes') + 1 || process.argv.length] ?? 120);
if (!['imported', 'picked', 'reviewed'].includes(name)) {
  console.error('Usage: node engine/wait.ts imported | picked | reviewed [--minutes 120]');
  process.exit(1);
}
for (const until = Date.now() + minutes * 60_000; Date.now() < until; await new Promise((r) => setTimeout(r, 1000))) {
  const state = loadState(), at = state.events[name];
  if (!at || at === state.handled[name]) continue;
  updateState((s) => { s.handled[name] = at; });
  const count = (v: string) => Object.values(state.verdicts).filter((x) => x.verdict === v).length;
  console.log(name === 'picked' ? `picked: ${state.picks.join(', ')}` : name === 'reviewed' ? `reviewed: ${count('keep')} keep, ${count('fix')} fix, ${count('comment')} comment, ${count('drop')} drop` : 'imported');
  process.exit(0);
}
console.log('Nothing yet.');
process.exit(2);
