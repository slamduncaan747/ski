// End-to-end smoke test: serve the production build, boot the game in headless Chromium and play
// title → class → racer → track card → race (on autopilot, dropped near the finish) → results →
// standings → the next track card, failing on any page error.
//   npm run build && npm run e2e
// Needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const server = await preview({ preview: { port: 4173, strictPort: true }, logLevel: 'warn' });
const url = 'http://localhost:4173/#autoplay&fixed&s=2560';
const executablePath = process.env.CHROMIUM_PATH || undefined;
const browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(`${e.message}\n${e.stack}`));

let failed = false;
const step = async (name, fn) => {
  const t0 = Date.now();
  try { await fn(); console.log(`✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }
  catch (e) { failed = true; console.error(`✗ ${name}: ${e.message}`); await page.screenshot({ path: OUT + 'failure.png' }).catch(() => {}); throw e; }
};
const shot = name => page.screenshot({ path: OUT + name + '.png' });
const mode = () => page.evaluate(() => window.__game?.mode);

try {
  await step('boots to the title over a live race', async () => {
    await page.goto(url);
    await page.waitForSelector('#playBtn', { timeout: 60000 });
    await page.waitForTimeout(1500);
    if (await mode() !== 'title') throw new Error('not on the title');
    await shot('1-title');
  });
  await step('picks a class and a racer', async () => {
    await page.click('#playBtn');
    await page.click('[data-cls="blue"]');
    await page.click('[data-char="rex"]');
    await shot('2-racers');
    await page.click('#startCup');
  });
  await step('builds the first track behind its card', async () => {
    await page.waitForSelector('#raceBtn:not([disabled])', { timeout: 60000 });
    await shot('3-track-card');
    await page.click('#raceBtn');
    await page.waitForFunction(() => window.__game.mode === 'race', null, { timeout: 10000 });
    await page.waitForSelector('#hud #place');
  });
  await step('races to the finish and shows results', async () => {
    await page.waitForTimeout(2000);
    await shot('4-race');
    await page.waitForSelector('#nextBtn', { timeout: 300000 });
    await shot('5-results');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('alpine-apex-kart-v1') ?? '{}'));
    if (!saved.tutorialSeen || saved.char !== 'rex' || saved.cls !== 'blue') throw new Error('save not written: ' + JSON.stringify(saved));
  });
  await step('standings, then the second track card', async () => {
    await page.click('#nextBtn');
    await page.waitForTimeout(400);
    await shot('6-standings');
    await page.click('#nextBtn');
    await page.waitForSelector('#raceBtn:not([disabled])', { timeout: 60000 });
    const n = await page.evaluate(() => window.__game.cup.race);
    if (n !== 1) throw new Error('cup did not advance');
    await shot('7-next-card');
  });
  if (errors.length) throw new Error('page errors:\n' + errors.join('\n'));
} catch {
  failed = true;
  if (errors.length) console.error(errors.join('\n'));
} finally {
  await browser.close();
  await new Promise(r => server.httpServer.close(r));
}
console.log(failed ? 'E2E FAILED' : 'E2E PASSED', '— screenshots in e2e/out/');
process.exit(failed ? 1 : 0);
