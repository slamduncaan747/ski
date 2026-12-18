// End-to-end smoke test: serve the production build, boot the game in headless Chromium, play the
// first event on autopilot and check the career flow (title → run → results → map) without errors.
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
const url = 'http://localhost:4173/#debug';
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

try {
  await step('boots to the title screen', async () => {
    await page.goto(url);
    await page.waitForFunction(() => window.__app?.mode === 'menu', null, { timeout: 60000 });
    await page.waitForSelector('#title:not(.hidden)');
    await page.waitForTimeout(1500);
    await shot('1-title');
  });
  await step('starts the lesson and plays it on autopilot', async () => {
    await page.evaluate(() => { window.__app.autopilotOn = true; window.__app.timeScale = 4; });
    await page.click('#tPlay');
    await page.waitForFunction(() => window.__app.mode === 'play', null, { timeout: 30000 });
    await page.waitForSelector('#hud:not(.hidden)');
    await page.waitForFunction(() => window.__app.run?.state === 'running', null, { timeout: 30000 });
    await page.waitForTimeout(3000);
    await shot('2-run');
  });
  await step('finishes and shows results', async () => {
    await page.waitForFunction(() => window.__app.mode === 'results', null, { timeout: 300000 });
    await page.waitForTimeout(1500);
    await shot('3-results');
    const stars = await page.evaluate(() => Object.values(window.__app.save.stars).reduce((a, b) => a + b, 0));
    if (stars < 1) throw new Error('no stars awarded');
    const saved = await page.evaluate(() => localStorage.getItem('alpine-apex-v2'));
    if (!saved?.includes('bunny-tutorial')) throw new Error('progress was not saved');
  });
  await step('returns to the map', async () => {
    await page.click('#resMap');
    await page.waitForSelector('#map:not(.hidden)');
    const cards = await page.locator('.course:not(.cup)').count();
    if (cards !== 15) throw new Error(`expected 15 courses, saw ${cards}`);
    if (await page.locator('.course.cup').count() !== 2) throw new Error('expected two cup cards');
    // The Aurora Cup and its mountains wait for the Frost Cup.
    if (await page.locator('.course.cup.locked').count() !== 1) throw new Error('expected the Aurora Cup to be locked');
    // The cup's four mountains are open from the start; the lesson's star opens no more yet.
    const open = await page.locator('.course:not(.locked):not(.cup)').count();
    if (open < 5) throw new Error(`expected the lesson and the cup mountains open, ${open} course(s) open`);
    await shot('4-map');
  });
  await step('races the first cup race and scores it', async () => {
    await page.evaluate(() => { window.__app.autopilotOn = true; window.__app.timeScale = 8; });
    await page.click('.course.cup:not(.locked) .cupGo');
    await page.waitForFunction(() => window.__app.mode === 'play' && !!window.__app.cup, null, { timeout: 30000 });
    const field = await page.evaluate(() => window.__app.run.racers.map(r => r.skier.stats.speed));
    if (field.length !== 6 || new Set(field).size !== 1) throw new Error(`expected six racers on the same skis, got ${field}`);
    await page.waitForFunction(() => window.__app.mode === 'results', null, { timeout: 300000 });
    await page.waitForTimeout(1200);
    await shot('4b-cup-results');
    if (await page.locator('#resRows .cupTable .r').count() !== 7) throw new Error('cup table missing');
    if (!(await page.isVisible('#resNext')) || await page.isVisible('#resRetry')) throw new Error('cup results should offer Next race, not Retry');
    await page.click('#resMap');
    await page.waitForSelector('#map:not(.hidden)');
    if (await page.evaluate(() => !!window.__app.cup)) throw new Error('quitting should end the cup');
    await page.evaluate(() => { window.__app.timeScale = 1; });
  });
  await step('pauses and resumes a run', async () => {
    await page.evaluate(() => { window.__app.autopilotOn = false; window.__app.timeScale = 1; window.__app.play('bunny', null); });
    await page.waitForFunction(() => window.__app.mode === 'play', null, { timeout: 30000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__app.mode === 'paused');
    await page.waitForSelector('#panel[open]');
    await shot('5-pause');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__app.mode === 'play');
  });
  await step('no console errors', async () => { if (errors.length) throw new Error(errors.join('\n')); });
} catch { /* reported above */ } finally {
  await browser.close();
  await server.close();
}
console.log(failed ? 'E2E FAILED' : 'E2E passed', `· screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
