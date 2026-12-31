// Gets the person's own data export from tarteel.ai. Opens a separate browser window, waits for them to sign in there, asks for an
// export of "Quran engagement" only, waits until it is ready, downloads and imports it. The password is typed on Tarteel's own page
// and never read here. The sign-in is remembered in data/browser, so next time it is usually skipped.
// Run: node engine/get-export.ts [--minutes 60]
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { describe, importZip, ImportError } from './import.ts';
import { dataPath } from './store.ts';

const SITE = process.env.TARTEEL_SITE ?? 'https://tarteel.ai';
const HEADLESS = process.env.TARTEEL_HEADLESS === '1';
const minutes = Number(process.argv[process.argv.indexOf('--minutes') + 1 || process.argv.length] ?? 60);
const deadline = Date.now() + minutes * 60_000;
const say = (text: string) => console.log(text);

async function openBrowser(): Promise<BrowserContext> {
  // The person's own Chrome or Edge program, with a profile of its own: their usual tabs, cookies and passwords are not touched.
  for (const channel of ['chrome', 'msedge', 'chromium']) {
    try {
      return await chromium.launchPersistentContext(dataPath('browser'), { channel, headless: HEADLESS, viewport: null, acceptDownloads: true });
    } catch (e) {
      if (!/not found|isn't installed|doesn't exist|Executable/i.test((e as Error).message)) throw e;
    }
  }
  throw new ImportError('Chrome or Edge is needed for this. Without them, they can download the export themselves from tarteel.ai/export-data.');
}

async function waitForSignIn(page: Page) {
  await page.goto(`${SITE}/export-data`);
  const ready = page.getByRole('button', { name: 'Request new export' });
  let isTold = false;
  while (Date.now() < deadline) {
    if (page.isClosed()) throw new ImportError('The window was closed before the export was ready. Nothing was saved.');
    if (await ready.isVisible().catch(() => false)) return;
    const url = new URL(page.url() === 'about:blank' ? SITE : page.url());
    if (url.origin === new URL(SITE).origin && /^\/account\/?$/.test(url.pathname)) await page.goto(`${SITE}/export-data`).catch(() => {});
    else if (!isTold && /login/.test(url.pathname)) { say('SIGN IN: a browser window is open. Please sign in to Tarteel there.'); isTold = true; }
    await page.waitForTimeout(1500).catch(() => {});
  }
  throw new ImportError('Nobody signed in, so nothing was downloaded.');
}

async function requestExport(page: Page) {
  if (await page.getByText('Export in progress').isVisible()) return say('An export is already being prepared, so I will wait for that one.');
  await page.getByRole('button', { name: 'Request new export' }).click();
  const box = (key: string) => page.locator(`#export-category-${key}`);
  await box('QURAN_ENGAGEMENT').waitFor();
  for (const [key, isWanted] of [['ACCOUNT_INFORMATION', false], ['AUDIO', false], ['QURAN_ENGAGEMENT', true]] as const) {
    if ((await box(key).getAttribute('aria-checked')) !== String(isWanted)) await box(key).click();
    if ((await box(key).getAttribute('aria-checked')) !== String(isWanted)) throw new ImportError('Tarteel\'s page has changed, so I stopped before asking for the wrong data.');
  }
  await page.getByRole('button', { name: 'Request export', exact: true }).click();
  await page.getByText('Export in progress').waitFor({ timeout: 30_000 });
  say('REQUESTED: only "Quran engagement". No account details, payments or recordings.');
}

async function download(page: Page): Promise<string> {
  while (Date.now() < deadline) {
    if (page.isClosed()) throw new ImportError('The window was closed before the export was ready. It is still on Tarteel\'s page for 7 days.');
    const button = page.getByRole('button', { name: 'Download', exact: true }).first();
    if (!(await page.getByText('Export in progress').isVisible()) && (await button.isVisible())) {
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), button.click()]);
      const path = dataPath('export.zip');
      await file.saveAs(path);
      return path;
    }
    await page.waitForTimeout(HEADLESS ? 300 : 15_000);
    await page.reload().catch(() => {});
    await page.getByRole('button', { name: 'Request new export' }).waitFor({ timeout: 30_000 }).catch(() => {});
  }
  throw new ImportError('Tarteel is still preparing the export. Run this again later; it will pick up the same one.');
}

let browser: BrowserContext | undefined;
try {
  browser = await openBrowser();
  const page = browser.pages()[0] ?? (await browser.newPage());
  await waitForSignIn(page);
  await requestExport(page);
  const path = await download(page), imported = importZip(readFileSync(path));
  say(`DONE: ${describe(imported)}.`);
} catch (e) {
  if (!(e instanceof ImportError)) throw e;
  console.error(e.message);
  process.exitCode = 1;
} finally {
  // Only sessions and mistakes are kept; the zip also holds searches, bookmarks and shared ayahs.
  if (existsSync(dataPath('export.zip'))) rmSync(dataPath('export.zip'));
  await browser?.close().catch(() => {});
}
