// Experiments panel checks. Run: NODE_PATH=$(npm root -g) node experiments.test.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const OUT = __dirname;
const RESULTS = resolve(__dirname, '../../results');
const REAL = resolve(RESULTS, 'random_walk.json');
const CORRUPT = `${OUT}/corrupt.json`;       // attempt index 7 has a corrupted `final`
const BAD_FORMAT = `${OUT}/badformat.json`;
const BAD_SIZE = `${OUT}/badsize.json`;
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
const fmt = (x) => x.toFixed(3);

(async () => {
  const data = JSON.parse(fs.readFileSync(REAL, 'utf8'));
  const finals = data.attempts.map((a) => a.scores[a.scores.length - 1]);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(pathToFileURL(resolve(__dirname, '../../viewer.html')).href);
  await page.waitForFunction(() => document.querySelector('#stage canvas'), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  check('smoke: loads without errors', errors.length === 0, errors.join(' | '));

  const text = (sel) => page.textContent(sel);
  const rows = () => page.$$eval('#expRows .exp-row', (els) => els.map((e) => [...e.children].map((c) => c.textContent)));
  const markI = () => page.$eval('#expMark', (e) => Number(e.dataset.i));
  const waitIdle = () => page.waitForFunction(() => !document.querySelector('#posLabel').textContent.includes('—'), null, { timeout: 5000 });

  // file-input load
  await page.setInputFiles('#expFile', REAL);
  await page.waitForFunction(() => !document.querySelector('#expContent').hidden);
  check('file input: Experiments tab active', await page.$eval('#tabExp', (e) => e.classList.contains('active')) && await page.$eval('#seqBody', (e) => e.hidden));
  check('file input: one row per attempt', (await rows()).length === 200, String((await rows()).length));
  const meta = await text('#expMeta');
  check('header fields', ['random_walk', 'sticker_fraction', '200', '20', 'random:25', '42', data.experiment.timestamp].every((v) => meta.includes(v)), meta);
  check('cross-check: 0 mismatches on real file', (await text('#expCross')).startsWith('0 mismatches'), await text('#expCross'));

  // summary
  const sorted = [...finals].sort((a, b) => a - b);
  const k = sorted.length;
  const expect = {
    mean: fmt(finals.reduce((s, v) => s + v, 0) / k),
    median: fmt(k % 2 ? sorted[(k - 1) / 2] : (sorted[k / 2 - 1] + sorted[k / 2]) / 2),
    best: fmt(sorted[k - 1]),
    worst: fmt(sorted[0]),
  };
  for (const [stat, v] of Object.entries(expect)) {
    const got = await page.$eval(`[data-stat=${stat}]`, (e) => e.lastChild.textContent);
    check(`summary ${stat}`, got === v, `${got} vs ${v}`);
  }
  const histTotal = await page.$$eval('#expHist rect title', (els) => els.reduce((s, e) => s + Number(e.textContent), 0));
  check('histogram counts sum to attempts', histTotal === 200, String(histTotal));

  // sorting
  const isSorted = (vals, dir) => vals.every((v, i) => i === 0 || (vals[i - 1] - v) * dir >= 0);
  let r = await rows();
  check('default sort: final descending', isSorted(r.map((x) => Number(x[1])), 1));
  await page.click('#expHead [data-key=n]');
  check('sort by moves descending', isSorted((await rows()).map((x) => Number(x[3])), 1));
  await page.click('#expHead [data-key=n]');
  check('sort by moves toggles ascending', isSorted((await rows()).map((x) => Number(x[3])), -1));
  await page.click('#expHead [data-key=index]');
  r = await rows();
  check('sort by index ascending', r.map((x) => Number(x[0])).every((v, i) => v === i));
  await page.click('#expHead [data-key=best]');
  check('sort by best descending', isSorted((await rows()).map((x) => Number(x[2])), 1));
  await page.click('#expHead [data-key=final]');
  r = await rows();
  check('back to final descending', isSorted(r.map((x) => Number(x[1])), 1));

  // select the top row
  const top = data.attempts[Number(r[0][0])];
  const n = top.moves.length;
  await page.click('#expRows .exp-row >> nth=0');
  await page.waitForTimeout(200);
  check('select: scramble box filled', (await page.inputValue('#scrambleInput')) === top.scramble);
  check('select: solution box filled', (await page.inputValue('#solutionInput')) === top.moves.join(' '));
  check('select: playhead at end of scramble', (await text('#posLabel')) === `solution 0/${n}`, await text('#posLabel'));
  check('select: history is scramble + moves', (await page.$$('#seqBody .mv')).length === top.scramble.split(' ').length + n);
  check('select: chart shown, no badge', !(await page.$eval('#expAttempt', (e) => e.hidden)) && await page.$eval('#expBadge', (e) => e.hidden));
  check('select: marker at 0', (await markI()) === 0);

  // marker follows step and scrub
  await page.fill('#speed', '8');
  await page.dispatchEvent('#speed', 'input');
  await page.click('#fwdBtn');
  await page.waitForTimeout(300);
  check('step: marker moves to 1', (await markI()) === 1 && (await text('#expPos')).startsWith(`move 1/${n}`), await text('#expPos'));
  await page.click('#backBtn');
  await page.click('#backBtn');
  await page.waitForTimeout(300);
  check('step into scramble: marker stays at 0', (await markI()) === 0 && (await text('#posLabel')).startsWith('scramble'), await text('#posLabel'));
  const scrLen = top.scramble.split(' ').length;
  await page.$eval('#scrubber', (e, v) => { e.value = String(v); e.dispatchEvent(new Event('input')); }, scrLen + 5);
  check('scrub: marker to 5', (await markI()) === 5);
  await page.$$eval('#seqBody .mv', (els, i) => els[i].click(), scrLen + 2);
  check('click move (Sequence list): marker to 3', (await markI()) === 3);

  // play to the end
  await page.click('#endBtn');
  await page.click('#playBtn');   // at end: Play restarts from the end of the scramble
  await page.waitForFunction((t) => document.querySelector('#posLabel').textContent === t && document.querySelector('#status').textContent !== '', `solution ${n}/${n}`, { timeout: 30000 });
  const lastMoves = await page.$$eval('#seqBody .mv', (els, n) => els.slice(-n).map((e) => e.textContent).join(' '), n);
  check('play reaches the final state', (await markI()) === n && lastMoves === top.moves.join(' '), `${await text('#posLabel')} ${await text('#status')}`);
  check('play: final score shown', (await text('#expPos')).endsWith(fmt(top.scores[n])), await text('#expPos'));

  // Sequence tab after select
  await page.click('#tabSeq');
  check('sequence tab: body visible', await page.$eval('#seqBody', (e) => !e.hidden) && await page.$eval('#expBody', (e) => e.hidden));
  const titles = await page.$$eval('#seqBody .section-title span:first-child', (els) => els.map((e) => e.textContent).join('|'));
  check('sequence tab: scramble + solution sections', titles === 'Scramble|Solution 1', titles);
  await page.click(`#seqBody .mv >> nth=${scrLen + 1}`);
  check('sequence tab: clicking a move jumps', (await text('#posLabel')) === `solution 2/${n}`, await text('#posLabel'));
  await page.click('#fwdBtn');
  await page.waitForTimeout(300);
  check('sequence tab: step works', (await text('#posLabel')) === `solution 3/${n}`, await text('#posLabel'));
  await page.click('#tabExp');
  check('switch back: selection kept', (await page.$$('#expRows .exp-row.selected')).length === 1 && !(await page.$eval('#expAttempt', (e) => e.hidden)) && (await markI()) === 3);

  await page.screenshot({ path: `${OUT}/exp-selected.png` });
  const fits = () => page.evaluate(() => {
    const s = document.querySelector('#sequence').getBoundingClientRect();
    const body = document.querySelector('#expBody');
    return { page: document.documentElement.scrollWidth <= window.innerWidth, panel: s.left >= 0 && s.right <= window.innerWidth && s.bottom <= window.innerHeight, body: body.scrollWidth <= body.clientWidth };
  });
  const f1440 = await fits();
  check('1440×900: no overflow', f1440.page && f1440.panel && f1440.body, JSON.stringify(f1440));

  check('single file: one chip, no comparison', (await page.$$('#expChips .exp-chip')).length === 1 && await page.$eval('#expCompare', (e) => e.hidden));

  // removing the owner of the selected attempt clears chart and selection, not the cube or history
  const before = { pos: await text('#posLabel'), scr: await page.inputValue('#scrambleInput'), mv: (await page.$$('#seqBody .mv')).length };
  await page.click('#expChips .exp-chip-x');
  check('remove: chart and selection cleared, content hidden', await page.$eval('#expAttempt', (e) => e.hidden) && await page.$eval('#expContent', (e) => e.hidden) && (await page.$$('#expChips .exp-chip')).length === 0);
  const after = { pos: await text('#posLabel'), scr: await page.inputValue('#scrambleInput'), mv: (await page.$$('#seqBody .mv')).length };
  check('remove: cube and history untouched', JSON.stringify(before) === JSON.stringify(after), JSON.stringify([before, after]));
  check('remove: hint restored', (await text('#expName')) === 'or drop a results JSON on the page');

  // corrupted copy: mismatch badge on row and chart
  await page.setInputFiles('#expFile', CORRUPT);
  await page.waitForFunction(() => document.querySelector('#expCross').textContent.startsWith('1 mismatch'), null, { timeout: 5000 }).catch(() => {});
  check('corrupt: header counts 1 mismatch', (await text('#expCross')).startsWith('1 mismatch'), await text('#expCross'));
  const badRows = (await rows()).filter((x) => x[4] === 'Python/JS disagree').map((x) => x[0]);
  check('corrupt: badge on row 7 only', badRows.join(',') === '7', badRows.join(','));
  check('corrupt: no selection after load', await page.$eval('#expAttempt', (e) => e.hidden));
  await page.click('#expRows .exp-row:has(.badge)');
  check('corrupt: badge on chart', await page.$eval('#expBadge', (e) => !e.hidden && e.textContent === 'Python/JS disagree'));

  // bad format and bad size, by drag-and-drop
  // drop takes [name, body] pairs, several at once
  const dropMany = (files) => page.evaluate((fl) => {
    const dt = new DataTransfer();
    for (const [nm, body] of fl) dt.items.add(new File([body], nm, { type: 'application/json' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, files);
  const drop = (path, name) => dropMany([[name, fs.readFileSync(path, 'utf8')]]);
  const chips = () => page.$$eval('#expChips .exp-chip', (els) => els.map((e) => e.textContent.replace('×', '')));
  await page.click('#tabSeq');
  await drop(BAD_FORMAT, 'badformat.json');
  await page.waitForTimeout(300);
  check('drop switches to Experiments tab', await page.$eval('#tabExp', (e) => e.classList.contains('active')));
  check('bad format rejected', (await text('#expError')).includes('unsupported format "cube-experiment/2"'), await text('#expError'));
  await drop(BAD_SIZE, 'badsize.json');
  await page.waitForTimeout(300);
  check('bad size rejected', (await text('#expError')).includes('size 4'), await text('#expError'));
  check('bad files leave the loaded one alone', (await chips()).length === 1 && (await text('#expCross')).startsWith('1 mismatch'), (await chips()).join('|'));
  await drop(REAL, 'random_walk.json');
  await page.waitForTimeout(500);
  check('drop: good file loads and clears error', (await text('#expError')) === '' && (await text('#expCross')).startsWith('0 mismatches') && (await text('#expName')) === 'random_walk.json');
  check('drop: second file gives comparison', (await chips()).length === 2 && !(await page.$eval('#expCompare', (e) => e.hidden)));

  // ------------------------------------------------------------ multiple experiments
  while ((await page.$$('#expChips .exp-chip-x')).length) await page.click('#expChips .exp-chip-x >> nth=0');
  check('all removed: comparison and detail hidden', await page.$eval('#expCompare', (e) => e.hidden) && await page.$eval('#expContent', (e) => e.hidden));

  const G = ['greedy_depth1', 'greedy_depth2', 'greedy_depth3'].map((n) => resolve(RESULTS, `${n}.json`));
  await page.setInputFiles('#expFile', [REAL, ...G]);
  await page.waitForFunction(() => document.querySelectorAll('#expChips .exp-chip').length === 4, null, { timeout: 15000 });
  const files = [REAL, ...G].map((p) => JSON.parse(fs.readFileSync(p, 'utf8')));
  const algs = files.map((d) => d.experiment.algorithm);
  const c = await chips();
  check('picker: 4 files at once, chips name file and algorithm', c.length === 4 && c.every((t, i) => t.includes(algs[i]) && t.includes(`${algs[i]}.json`)), c.join('|'));
  const colors = await page.$$eval('#expChips .exp-dot', (els) => els.map((e) => e.style.background));
  check('distinct colours', new Set(colors).size === 4, colors.join(','));
  check('comparison shown above detail', await page.evaluate(() => !document.querySelector('#expCompare').hidden && (document.querySelector('#expCompare').compareDocumentPosition(document.querySelector('#expContent')) & Node.DOCUMENT_POSITION_FOLLOWING) > 0));
  check('last loaded is focused', (await text('#expName')) === 'greedy_depth3.json' && (await rows()).length === 100);

  // comparison table
  const q = (s, p) => { const at = (s.length - 1) * p, lo = Math.floor(at); return lo + 1 < s.length ? s[lo] + (s[lo + 1] - s[lo]) * (at - lo) : s[lo]; };
  const cmp = await page.$$eval('#expCmp tr', (trs) => trs.slice(1).map((tr) => ({ cells: [...tr.children].map((td) => td.textContent), title: tr.children[0].title, color: tr.style.color })));
  files.forEach((d, i) => {
    const f = d.attempts.map((a) => a.scores[a.scores.length - 1]).sort((x, y) => x - y), k = f.length;
    const want = [d.experiment.algorithm, String(k), fmt(f.reduce((s, v) => s + v, 0) / k), fmt(q(f, 0.5)), fmt(f[k - 1]), fmt(f[0]), (d.attempts.reduce((s, a) => s + a.moves.length, 0) / k).toFixed(1), '0'];
    check(`comparison row ${d.experiment.algorithm}`, JSON.stringify(cmp[i]?.cells) === JSON.stringify(want) && cmp[i].title.endsWith('.json'), `${JSON.stringify(cmp[i]?.cells)} vs ${JSON.stringify(want)}`);
  });
  check('comparison rows in chip colours', cmp.every((r, i) => r.color === colors[i]));

  // box plots
  const boxTitles = await page.$$eval('#expBoxes g title', (els) => els.map((e) => e.textContent));
  const boxOk = files.every((d, i) => {
    const f = d.attempts.map((a) => a.scores[a.scores.length - 1]).sort((x, y) => x - y);
    return boxTitles[i] === `${d.experiment.algorithm}: min ${fmt(f[0])} · q1 ${fmt(q(f, 0.25))} · median ${fmt(q(f, 0.5))} · q3 ${fmt(q(f, 0.75))} · max ${fmt(f[f.length - 1])}`;
  });
  check('box plots: min/quartiles/median/max', boxTitles.length === 4 && boxOk, boxTitles.join(' | '));

  // mean score per move, carrying finished attempts forward
  const L = Math.max(...files.flatMap((d) => d.attempts.map((a) => a.moves.length)));
  const wantMeans = files.map((d) => Array.from({ length: L + 1 }, (_, m) => fmt(d.attempts.reduce((s, a) => s + a.scores[Math.min(m, a.scores.length - 1)], 0) / d.attempts.length)).join(' '));
  const gotMeans = await page.$$eval('#expMeans polyline', (els) => els.map((e) => ({ m: e.dataset.means, n: e.getAttribute('points').split(' ').length, stroke: e.getAttribute('stroke') })));
  check('mean per move: carry-forward values', gotMeans.length === 4 && gotMeans.every((g, i) => g.m === wantMeans[i] && g.n === L + 1), JSON.stringify(gotMeans.map((g) => g.m.slice(0, 40))));
  const early = files[1].attempts.filter((a) => a.moves.length < L).length;
  const runningOnly = (() => { const live = files[1].attempts.filter((a) => a.moves.length >= L); return live.length ? fmt(live.reduce((s, a) => s + a.scores[L], 0) / live.length) : 'none'; })();
  check('mean per move: depth1 end value is not the running-only mean', early > 0 && gotMeans[1].m.split(' ')[L] !== runningOnly, `${early} early, ${runningOnly}`);
  check('mean per move: axis to largest move count', (await text('#expMeansMax')) === `move ${L}`);
  const legend = await page.$$eval('#expLegend > span', (els) => els.map((e) => [e.textContent, e.querySelector('.exp-dot').style.background]));
  check('legend in colours', legend.length === 4 && legend.every(([t, col], i) => t === algs[i] && col === colors[i]), JSON.stringify(legend));

  // head-to-head
  const selVals = async () => [await page.inputValue('#expA'), await page.inputValue('#expB')];
  check('head-to-head defaults to first two', JSON.stringify(await selVals()) === '["0","1"]');
  await page.selectOption('#expA', '3');
  await page.selectOption('#expB', '0');
  const [g3, rw] = [files[3], files[0]];
  const rwBy = new Map(rw.attempts.map((a) => [a.index, a]));
  const pairs = g3.attempts.filter((a) => rwBy.get(a.index)?.scramble === a.scramble).map((a) => [a, rwBy.get(a.index)]);
  const fin = (a) => a.scores[a.scores.length - 1];
  const diffs = pairs.map(([a, b]) => fin(a) - fin(b));
  check('head-to-head: 100 pairs', pairs.length === 100 && (await text('#expPairs')).startsWith('100 pairs matched'), await text('#expPairs'));
  const h2h = await page.$$eval('#expH2HStats [data-stat]', (els) => Object.fromEntries(els.map((e) => [e.dataset.stat, e.lastChild.textContent])));
  const wantH = { 'a-wins': String(diffs.filter((d) => d > 0).length), ties: String(diffs.filter((d) => d === 0).length), 'b-wins': String(diffs.filter((d) => d < 0).length), 'mean-diff': fmt(diffs.reduce((s, d) => s + d, 0) / diffs.length) };
  check('head-to-head: wins/ties/losses and mean A−B', JSON.stringify(h2h) === JSON.stringify(wantH), `${JSON.stringify(h2h)} vs ${JSON.stringify(wantH)}`);
  const topRows = await page.$$eval('#expTop button[data-side=a]', (els) => els.map((e) => Number(e.dataset.index)));
  const wantTop = pairs.map((p, i) => [p[0].index, diffs[i]]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]) || x[0] - y[0]).slice(0, 10).map((x) => x[0]);
  check('head-to-head: 10 largest |A−B|', JSON.stringify(topRows) === JSON.stringify(wantTop), `${topRows} vs ${wantTop}`);

  // clicking a side selects that experiment's attempt
  const pickA = g3.attempts.find((a) => a.index === wantTop[0]);
  await page.click('#expTop button[data-side=a] >> nth=0');
  await page.waitForTimeout(300);
  const focusedName = () => page.$eval('#expChips .exp-chip.focused', (e) => e.textContent);
  check('h2h A click: focuses greedy_depth3', (await focusedName()).includes('greedy_depth3.json') && (await text('#expName')) === 'greedy_depth3.json');
  check('h2h A click: boxes filled', (await page.inputValue('#scrambleInput')) === pickA.scramble && (await page.inputValue('#solutionInput')) === pickA.moves.join(' '));
  check('h2h A click: playhead at end of scramble', (await text('#posLabel')) === `solution 0/${pickA.moves.length}`, await text('#posLabel'));
  const selRow = await page.$$eval('#expRows .exp-row.selected', (els) => els.map((e) => e.children[0].textContent));
  check('h2h A click: table row selected', selRow.join() === String(pickA.index), selRow.join());
  check('h2h A click: chart in experiment colour', (await page.$eval('#expChart .line', (e) => e.style.stroke)) === colors[3] && (await markI()) === 0);
  const pickB = rw.attempts.find((a) => a.index === wantTop[1]);
  await page.click('#expTop button[data-side=b] >> nth=1');
  await page.waitForTimeout(300);
  check('h2h B click: focuses random_walk with its attempt', (await focusedName()).includes('random_walk.json') && (await page.inputValue('#scrambleInput')) === pickB.scramble && (await page.inputValue('#solutionInput')) === pickB.moves.join(' ') && (await text('#posLabel')) === `solution 0/${pickB.moves.length}` && (await page.$eval('#expChart .line', (e) => e.style.stroke)) === colors[0]);
  await page.fill('#speed', '8');
  await page.dispatchEvent('#speed', 'input');
  await page.click('#fwdBtn');
  await page.waitForTimeout(300);
  check('h2h select: marker follows playhead', (await markI()) === 1);

  // no matching pairs: a copy of greedy_depth1 with different scrambles, by drop (5th file)
  const odd = JSON.parse(JSON.stringify(files[1]));
  odd.experiment.algorithm = 'odd_scrambles';
  odd.attempts.forEach((a) => { a.scramble = 'U'; });
  await dropMany([['odd.json', JSON.stringify(odd)]]);
  await page.waitForTimeout(500);
  check('drop: 5th file loads', (await chips()).length === 5 && (await text('#expError')) === '');
  await page.selectOption('#expA', '4');
  await page.selectOption('#expB', '1');
  check('head-to-head: no pairs said plainly', (await text('#expPairs')).startsWith('No attempts match') && (await page.$$('#expTop button')).length === 0, await text('#expPairs'));

  // sixth file rejected, two dropped at once
  await dropMany([['six.json', fs.readFileSync(G[0], 'utf8')], ['seven.json', fs.readFileSync(G[1], 'utf8')]]);
  await page.waitForTimeout(500);
  check('sixth file rejected with a message', (await chips()).length === 5 && (await text('#expError')).includes('six.json not loaded: at most 5') && (await text('#expError')).includes('seven.json'), await text('#expError'));

  // focus via chip; removing a non-owner keeps the chart, removing the owner clears it
  await page.click('#expChips .exp-chip >> nth=2 >> .exp-chip-focus');
  check('chip click focuses', (await text('#expName')) === 'greedy_depth2.json' && !(await page.$eval('#expAttempt', (e) => e.hidden)));
  await page.click('#expChips .exp-chip >> nth=4 >> .exp-chip-x');
  check('remove non-owner: chart kept', (await chips()).length === 4 && !(await page.$eval('#expAttempt', (e) => e.hidden)));
  const keep = { pos: await text('#posLabel'), scr: await page.inputValue('#scrambleInput') };
  await page.click('#expChips .exp-chip >> nth=0 >> .exp-chip-x');
  check('remove owner: chart and selection cleared', (await chips()).length === 3 && await page.$eval('#expAttempt', (e) => e.hidden) && (await page.$$('#expRows .exp-row.selected')).length === 0);
  check('remove owner: cube and boxes untouched', keep.pos === (await text('#posLabel')) && keep.scr === (await page.inputValue('#scrambleInput')));
  check('remove: comparison rows follow', (await page.$$('#expCmp tr')).length === 4);
  await page.setInputFiles('#expFile', REAL);
  await page.waitForFunction(() => document.querySelectorAll('#expChips .exp-chip').length === 4);
  const colors2 = await page.$$eval('#expChips .exp-dot', (els) => els.map((e) => e.style.background));
  check('re-added file gets a free colour', new Set(colors2).size === 4, colors2.join(','));

  await page.click('#expTop button[data-side=a] >> nth=0');
  await page.waitForTimeout(300);
  await page.$eval('#expBody', (e) => { e.scrollTop = 0; });
  await page.screenshot({ path: `${OUT}/compare.png` });
  const fc = await fits();
  check('1440×900 comparison: no overflow', fc.page && fc.panel && fc.body, JSON.stringify(fc));
  const clipped = () => page.$$eval('#expCmp td:not(:first-child), #expCmp th', (els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
  check('1440×900: comparison numbers not truncated', (await clipped()).length === 0, (await clipped()).join(','));

  // phone width, comparison view
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const f390 = await fits();
  check('390 px: no horizontal overflow', f390.page && f390.panel && f390.body, JSON.stringify(f390));
  const inner = await page.evaluate(() => [...document.querySelectorAll('#expCompare *')].filter((e) => e.getBoundingClientRect().right > document.querySelector('#expBody').getBoundingClientRect().right + 0.5).map((e) => e.tagName + '.' + e.className).slice(0, 5));
  check('390 px: comparison stays inside the panel', inner.length === 0, inner.join(','));
  check('390 px: comparison numbers not truncated', (await clipped()).length === 0, (await clipped()).join(','));
  await page.screenshot({ path: `${OUT}/exp-phone.png` });

  check('no page or console errors overall', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  const fails = results.filter((x) => x.startsWith('FAIL')).length;
  console.log(`\n${results.length - fails} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(results.join('\n')); console.error(e); process.exit(1); });
