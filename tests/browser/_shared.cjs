// Shared setup for the viewer tests. Run a file: NODE_PATH=$(npm root -g) node <file>
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const URL = pathToFileURL(resolve(__dirname, '../../viewer.html')).href;
const PLAY_PATH = 'M4 2l10 6'; // play icon (paused state)

async function start(viewport = { width: 1440, height: 900 }) {
  const t0 = Date.now();
  const results = [];
  const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(URL);
  await page.waitForFunction(() => document.querySelector('#stage canvas'), null, { timeout: 30000 });

  const t = {
    page, check,
    frames: (n = 3) => page.evaluate((k) => new Promise((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n),
    // Poll an async predicate; returns whether it became true (never throws on timeout).
    async until(fn, timeout = 15000) {
      const end = Date.now() + timeout;
      for (;;) {
        if (await fn()) return true;
        if (Date.now() > end) return false;
        await new Promise((r) => setTimeout(r, 25));
      }
    },
    shot: () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(document.querySelector('#stage canvas').toDataURL())))),
    pos: () => page.textContent('#posLabel'),
    status: () => page.textContent('#status'),
    val: (sel) => page.$eval(sel, (e) => e.value),
    max: (sel) => page.$eval(sel, (e) => e.max),
    sections: () => page.$$eval('.section-title', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join('|')),
    phases: () => page.$$eval('.phase-title', (els) => els.map((e) => e.textContent).join('|')),
    mvText: () => page.$$eval('.mv', (els) => els.map((e) => e.textContent).join(' ')),
    mvCount: async () => (await page.$$('.mv')).length,
    blur: () => page.evaluate(() => document.activeElement && document.activeElement.blur()),
    setSpeed: async (v) => { await page.fill('#speed', String(v)); await page.dispatchEvent('#speed', 'input'); },
    // Wait until playback has stopped (the play icon is back to "play"): the last turn has finished animating.
    waitStopped: () => page.waitForFunction((p) => document.querySelector('#playIcon').innerHTML.includes(p), PLAY_PATH, { timeout: 30000 }),
    waitPos: (label, timeout = 15000) => page.waitForFunction((l) => document.querySelector('#posLabel').textContent === l, label, { timeout }),
    async finish(file) {
      check('no console errors/warnings', errors.length === 0, errors.join(' || ').slice(0, 600));
      await browser.close();
      console.log(results.join('\n'));
      const fails = results.filter((r) => r.startsWith('FAIL')).length;
      console.log(`${file}: ${results.length} checks, ${results.length - fails} passed, ${fails} failed, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      if (fails) process.exitCode = 1;
    },
  };
  await t.frames(3);
  return t;
}

function run(file, body) {
  start().then(async (t) => { await body(t); await t.finish(file); }).catch((e) => { console.log('CRASH', e.message); process.exit(1); });
}

module.exports = { start, run };
