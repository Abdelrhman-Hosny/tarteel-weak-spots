// Gets the person's mistakes from the Tarteel app on their Mac. Opens the App Store if the app is missing, then opens the app, waits
// for them to sign in and for their recitations to load, and reads the app's own database without changing it.
// Run: node engine/get-mac.ts check          says whether this computer can use the app, and whether it is installed
//      node engine/get-mac.ts [--minutes 60]
import { execFile, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, release } from 'node:os';
import { join } from 'node:path';
import { describe, findMacDatabase, ImportError, readMac, save } from './import.ts';
import { loadImported } from './store.ts';

// Tests point this at a made-up home folder; then nothing on the computer is opened.
const FAKE_HOME = process.env.TARTEEL_MAC_HOME, HOME = FAKE_HOME ?? homedir();
const APP_STORE = 'apps.apple.com/app/id1391009396', CHECK_MS = FAKE_HOME ? 100 : 3000, SETTLED_MS = FAKE_HOME ? 600 : 24_000;

/** The iPhone app also runs on Macs with an Apple chip and macOS 13.4 or newer. Intel Macs cannot install it. */
const canRunApp = (() => {
  if (FAKE_HOME) return true;
  const [major, minor] = release().split('.').map(Number);
  if (process.platform !== 'darwin' || major < 22 || (major === 22 && minor < 5)) return false;
  // Node made for Intel says x64 on an Apple chip too, so ask the system.
  try { return execFileSync('/usr/sbin/sysctl', ['-n', 'hw.optional.arm64'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() === '1'; } catch { return false; }
})();
const appPath = () => [...(FAKE_HOME ? [] : ['/Applications/Tarteel.app']), join(HOME, 'Applications/Tarteel.app')].find((p) => existsSync(p));
export const macApp = (): 'none' | 'missing' | 'installed' => (!canRunApp ? 'none' : appPath() ? 'installed' : 'missing');

const say = (text: string) => console.log(text);
const wait = () => new Promise((r) => setTimeout(r, CHECK_MS));
const open = (what: string) => { if (!FAKE_HOME) execFile('/usr/bin/open', [what], () => {}); };

async function get(minutes: number) {
  const deadline = Date.now() + minutes * 60_000;
  if (macApp() === 'none') throw new ImportError('The Tarteel app needs a Mac with an Apple chip (M1 or newer) and macOS 13.4. Get the data from Tarteel\'s website instead.');
  if (macApp() === 'missing') {
    say('INSTALL: the App Store is open on Tarteel. Please press Get to install it; it is free.');
    open(`macappstore://${APP_STORE}`);
    while (macApp() === 'missing') {
      if (Date.now() > deadline) throw new ImportError('The Tarteel app was not installed, so nothing was read.');
      await wait();
    }
  }
  say('OPEN: Tarteel is opening. If it asks, sign in with the account you recite with. Leave it open while your recitations load.');
  open(appPath()!);
  // Said before the first look, because that look stops everything until they answer.
  say('ALLOW: your Mac may ask if the app your AI agent runs in can access data from other apps. Please press Allow.');
  const containers = join(HOME, 'Library/Containers');
  let last = '', since = Date.now(), isLoading = false;
  while (Date.now() < deadline) {
    const path = findMacDatabase(containers);
    // Tarteel creates the tables, and briefly locks them, while it starts: look again later.
    const found = path ? await readMac(path).catch((e) => { if (e instanceof ImportError || !/no such table|locked|busy|unable to open/i.test(e.message)) throw e; return null; }) : null;
    if (found?.sessions.length) {
      if (!isLoading) { say('LOADING: found your recitations. Waiting until no new ones arrive.'); isLoading = true; }
      const now = `${path} ${found.sessions.length} ${found.mistakes.length}`;
      if (now !== last) { last = now; since = Date.now(); }
      else if (Date.now() - since >= SETTLED_MS) {
        const before = loadImported();
        // A newly installed app may not have the whole history. Never swap good data for less.
        if (before && found.sessions.length < before.sessions.length * 0.9) throw new ImportError(`The app has ${found.sessions.length} sessions so far, fewer than the ${before.sessions.length} already here, so I kept what was here. Leave Tarteel open a little longer and try again, or get the data from Tarteel's website.`);
        return say(`DONE: ${describe(save(found))}.`);
      }
    }
    await wait();
  }
  throw new ImportError('No recitations showed up in the Tarteel app. Check that you are signed in with the account you recite with, or get the data from Tarteel\'s website.');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args[0] === 'check') say({ none: 'WEBSITE: this computer cannot run the Tarteel app.', missing: 'MAC: the Tarteel app can be installed here, but is not installed yet.', installed: 'MAC: the Tarteel app is installed.' }[macApp()]);
  else try {
    await get(Number(args[args.indexOf('--minutes') + 1 || args.length] ?? 60));
  } catch (e) {
    if (!(e instanceof ImportError)) throw e;
    console.error(e.message);
    process.exitCode = 1;
  }
}
