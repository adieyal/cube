// History: Apply, Load, Reset, Generate, stacked solutions, cuts.
const { run } = require('./_shared.cjs');

run('history.test.cjs', async (t) => {
  const { page, check, pos, status, val, sections } = t;
  const solvedShot = await t.shot();

  // Apply and Load
  await page.fill('#scrambleInput', "R U F' L2 D B");
  await page.fill('#solutionInput', "cross: B' D'\nf2l: L2 F\nlast: U' R'\nrotate: x y");
  await page.click('#applyBtn');
  check('apply snaps to end of scramble', (await pos()) === 'solution 0/0' && (await page.$$('.mv')).length === 6 && (await status()) === 'Not solved ✗', await pos());
  check('apply changes the cube', (await t.shot()) !== solvedShot);
  await page.click('#loadBtn');
  check('opens at solution start', (await pos()) === 'solution 0/8', await pos());
  check('error empty', (await page.textContent('#error')) === '');
  check('phase counts', (await t.phases()) === 'cross2|f2l2|last2|rotate2');
  check('current move highlighted', (await page.$eval('.mv.current', (e) => e.textContent)) === 'B');

  // history model
  const S = "R U F' L2 D B";
  const inv = "B' D' L2 F U' R'";
  await page.fill('#scrambleInput', S);
  await page.fill('#solutionInput', inv);
  await page.click('#applyBtn');
  const scrShot = await t.shot();
  check('apply: scramble only, no solutions', (await sections()) === 'Scramble6' && (await page.textContent('#seqTotal')) === '6 moves', await sections());
  await page.click('#loadBtn');
  check('load leaves cube unchanged', (await t.shot()) === scrShot);
  check('load leaves playhead, extends history', (await pos()) === 'solution 0/6' && (await val('#scrubber')) === '6' && (await val('#scrubber')) !== '12' && (await t.max('#scrubber')) === '12');

  // second load after stepping partway into solution 1
  await page.click('.mv[data-i="8"]');       // 3 moves into solution 1
  await page.fill('#solutionInput', "cross: R U\nlast: F");
  await page.click('#loadBtn');
  check('second load trims sol 1, adds sol 2', (await sections()) === 'Scramble6|Solution 13|Solution 23', await sections());
  check('second load history', (await t.mvText()) === `${S} B' D' L2 R U F`, await t.mvText());
  check('second load playhead stays', (await val('#scrubber')) === '9' && (await page.textContent('#seqTotal')) === '12 moves');
  check('second load phases', (await t.phases()) === 'cross2|last1');
  await page.click('.mv[data-i="10"]');
  check('click move in solution 2 jumps', (await val('#scrubber')) === '11');

  // cut into the scramble
  await page.click('.mv[data-i="3"]');
  await page.fill('#solutionInput', 'U');
  await page.click('#loadBtn');
  check('cut into scramble', (await sections()) === 'Scramble4|Solution 11', await sections());

  // reset
  await page.click('#resetBtn');
  await t.frames(2);
  check('reset: solved cube', (await t.shot()) === solvedShot);
  check('reset: empty history and panel', (await page.$$('.mv')).length === 0 && (await page.$$('.section')).length === 0 && (await page.$$('#seqBody .empty')).length === 1 && (await t.max('#scrubber')) === '0' && (await page.textContent('#seqTotal')) === '' && (await pos()) === '—');
  check('reset keeps box text', (await page.inputValue('#scrambleInput')) === S && (await page.inputValue('#solutionInput')) === 'U');

  // load before any apply starts from solved
  await page.fill('#solutionInput', 'R U');
  await page.click('#loadBtn');
  check('load without apply', (await sections()) === 'Scramble0|Solution 12' && (await pos()) === 'solution 0/2', await sections());

  // generate behaves like apply
  await page.fill('#solutionInput', 'R U');
  await page.click('#generateBtn');
  check('generate = apply', (await sections()) === 'Scramble25' && (await page.inputValue('#solutionInput')) === '' && (await val('#scrubber')) === '25' && (await t.max('#scrubber')) === '25');

  // generate fills 25 moves, clears solution, loads at end of scramble
  await page.fill('#solutionInput', 'cross: R Q');
  await page.click('#generateBtn');
  const scr = await page.inputValue('#scrambleInput');
  check('generate fills 25 moves, clears solution', scr.split(' ').length === 25 && (await page.inputValue('#solutionInput')) === '', scr);
  check('generate loads (at end of scramble)', (await pos()) === 'solution 0/0', await pos());
});
