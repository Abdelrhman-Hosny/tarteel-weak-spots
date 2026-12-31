// Deletes everything about the person from this computer: mistakes, cards, choices, pages and the Tarteel sign-in. Cards already in Anki stay.
// Ask them first. Run: node engine/forget.ts yes
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { DATA_DIR, dataPath } from './store.ts';

const PERSONAL = /^(tarteel\.json|cards\.json|state\.json|what-to-fix\.(json|html)|export\.zip|browser|section-[\w.-]+\.(json|html))$/;
if (process.argv[2] !== 'yes') {
  console.error('This deletes all their data. Ask them, then run: node engine/forget.ts yes');
  process.exit(1);
}
for (const name of existsSync(DATA_DIR) ? readdirSync(DATA_DIR).filter((f) => PERSONAL.test(f)) : []) rmSync(dataPath(name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log('Deleted.');
