// Pad: pad clicks, keyboard moves, Manual sections.
const { run } = require('./_shared.cjs');

run('pad.test.cjs', async (t) => {
  const { page, check, pos, val, sections, mvText, blur } = t;
  const waitMv = (n) => t.until(async () => (await t.mvCount()) === n);
  const waitSections = (re) => t.until(async () => re.test(await sections()));

  await t.setSpeed(8);
  await page.click('#resetBtn');
  await page.click('[data-move="L"]');
  await waitMv(1);
  await page.click('[data-move="L"]', { modifiers: ['Shift'] });
  await waitMv(2);
  await page.click('[data-move="L"]', { modifiers: ['Alt'] });
  await waitMv(3);
  check('pad click / shift / alt = L L\' L2', (await mvText()) === "L L' L2" && (await sections()) === 'Scramble0|Manual3', `${await mvText()} ${await sections()}`);
  check('pad: playhead advanced to end', (await val('#scrubber')) === '3' && (await t.max('#scrubber')) === '3');

  await blur();
  await page.keyboard.press('l');
  await waitMv(4);
  await page.keyboard.press('Shift+L');
  await waitMv(5);
  await page.keyboard.press('2');
  await page.keyboard.press('l');
  await waitMv(6);
  check('keys l, Shift+L, 2 l = L L\' L2', (await mvText()) === "L L' L2 L L' L2", await mvText());
  await page.keyboard.press('2');
  await page.keyboard.press('q');
  await page.keyboard.press('l');
  await waitMv(7);
  check('2 is cleared by another key', (await mvText()) === "L L' L2 L L' L2 L", await mvText());
  await page.keyboard.press('Control+l');
  await page.keyboard.press('Meta+l');
  await t.frames(4);
  check('ctrl/meta combos ignored', (await page.$$('.mv')).length === 7);
  check('one Manual section with count', (await sections()) === 'Scramble0|Manual7', await sections());

  await page.focus('#solutionInput');
  const before = await mvText();
  await page.keyboard.press('l');
  await page.keyboard.press('2');
  await page.keyboard.press('l');
  await t.frames(4);
  check('keys ignored in textarea', (await mvText()) === before && (await page.inputValue('#solutionInput')) === 'l2l', await page.inputValue('#solutionInput'));
  await page.fill('#solutionInput', '');
  await page.focus('#speed');
  await page.keyboard.press('l');
  await waitMv(8);
  check('keys work with range input focused', (await page.$$('.mv')).length === 8);
  await blur();

  // manual move during playback stops it and cuts the rest
  await page.fill('#scrambleInput', "R U F'");
  await page.click('#applyBtn');
  await page.fill('#solutionInput', "D L B' R2 U F D' L'");
  await page.click('#loadBtn');
  await t.setSpeed(1);
  await page.click('#playBtn');
  await t.waitPos('solution 2/8');
  await blur();
  await page.keyboard.press('r');
  await waitSections(/Manual1$/);
  const cutLen = (await page.$$('.mv')).length;
  const posAfter = await pos();
  await page.waitForTimeout(1800); // negative check: playback must not advance (1 turn = 1000 ms at speed 1)
  const secs = await sections();
  check('manual move stops playback', (await pos()) === posAfter && (await page.$eval('#playIcon', (e) => e.innerHTML)).includes('M4 2l10 6'), `${posAfter} -> ${await pos()}`);
  check('manual move cut the rest', cutLen < 12 && /^Scramble3\|Solution 1\d\|Manual1$/.test(secs) && (await val('#scrubber')) === String(cutLen) && (await page.$$eval('.mv', (els) => els[els.length - 1].textContent)) === 'R', `${secs} ${cutLen}`);
  await t.setSpeed(8);

  // rapid presses do not corrupt state
  for (const k of ['u', 'u', 'Shift+D', 'f', 'f', 'b', 'Shift+B', 'r', 'l']) await page.keyboard.press(k);
  await waitMv(cutLen + 9);
  await t.frames(4);
  const rapidMoves = await mvText();
  await page.click('#startBtn');
  await page.click('#endBtn');
  await t.waitStopped();
  await t.frames(4);
  check('rapid presses: count and manual section', (await sections()).endsWith('Manual10') && (await val('#scrubber')) === String(cutLen + 9) && (await mvText()) === rapidMoves, `${await sections()} ${await val('#scrubber')}`);

  // a Load closes the Manual section; the next manual move starts a new one
  await page.fill('#solutionInput', 'R');
  await page.click('#loadBtn');
  await page.click('#endBtn');
  await blur();
  await page.keyboard.press('u');
  await waitSections(/Solution 21\|Manual1$/);
  check('manual after load starts new section', (await sections()).endsWith('Manual10|Solution 21|Manual1'), await sections());
  await page.keyboard.press('Shift+U');
  await waitSections(/Solution 21\|Manual2$/);
  check('further moves join it', (await sections()).endsWith('Solution 21|Manual2'), await sections());
  // cut into the Manual section trims it; click-to-jump still works
  await page.click('.mv[data-i="' + (cutLen + 2) + '"]');
  await page.keyboard.press('d');
  await waitSections(/Manual5$/);
  check('cut into manual section trims it', (await sections()).endsWith('Manual5'), await sections());
});
