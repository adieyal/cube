// Playback: play, step, jump, scrub, keys, solved badge.
const { run } = require('./_shared.cjs');

run('playback.test.cjs', async (t) => {
  const { page, check, pos, status, val } = t;
  const solvedShot = await t.shot();

  await page.fill('#scrambleInput', "R U F' L2 D B");
  await page.fill('#solutionInput', "cross: B' D'\nf2l: L2 F\nlast: U' R'\nrotate: x y");
  await page.click('#applyBtn');
  await page.click('#loadBtn');
  await t.waitPos('solution 0/8');

  // step forward
  await t.setSpeed(0.5);
  await page.focus('#seqBody');
  await page.keyboard.press('ArrowRight');
  await t.waitPos('solution 1/8');
  check('step forward advances', (await pos()) === 'solution 1/8', await pos());

  // keys while textarea focused are not hijacked
  await page.focus('#solutionInput');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await t.frames(3);
  check('textarea keys not hijacked', (await pos()) === 'solution 1/8', await pos());
  await page.focus('#seqBody');

  // hammer input mid-animation
  await t.setSpeed(3);
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.press(k);
    await t.frames(1);
  }
  await t.waitPos('solution 5/8');
  check('rapid input position', (await pos()) === 'solution 5/8', await pos());
  // jump mid-turn
  await page.keyboard.press('ArrowRight');
  await t.frames(1);
  await page.keyboard.press('End');
  await t.until(async () => (await status()) === 'Solved ✓');
  check('end shows Solved', (await status()) === 'Solved ✓', await status());

  // Home then back into scramble
  await page.keyboard.press('Home');
  await t.waitPos('scramble 0/6');
  check('home goes to 0', (await pos()) === 'scramble 0/6', await pos());

  // click a move jumps to state after it
  await page.click('.mv[data-i="7"]');
  await t.waitPos('solution 2/8');
  check('click move jumps after it', (await pos()) === 'solution 2/8', await pos());

  // play to end
  await t.setSpeed(8);
  await page.click('#playBtn');            // button now focused
  await t.waitPos('solution 4/8');
  await page.keyboard.press(' ');          // space on focused button: should pause exactly once
  await t.frames(8);
  const pausedAt = await pos();
  await t.frames(12);
  check('space on focused button pauses once', pausedAt === (await pos()), `${pausedAt} vs ${await pos()}`);
  await page.keyboard.press(' ');
  await t.until(async () => (await pos()) === 'solution 8/8');
  await t.waitStopped();
  check('play reaches end, solved', (await pos()) === 'solution 8/8' && (await status()) === 'Solved ✓', `${await pos()} ${await status()}`);

  // not solved case
  await page.fill('#solutionInput', 'R U');
  await page.click('#loadBtn');
  await page.keyboard.press('End');
  await t.until(async () => (await status()) === 'Not solved ✗');
  check('not solved shown', (await status()) === 'Not solved ✗', await status());

  // play after load reaches solved
  await t.setSpeed(8);
  const S = "R U F' L2 D B";
  await page.fill('#scrambleInput', S);
  await page.fill('#solutionInput', "B' D' L2 F U' R'");
  await page.click('#applyBtn');
  await page.click('#loadBtn');
  await page.click('#playBtn');
  await t.until(async () => (await status()) === 'Solved ✓' && (await pos()) === 'solution 6/6');
  await t.waitStopped();
  check('play after load reaches solved', (await status()) === 'Solved ✓' && (await pos()) === 'solution 6/6', `${await pos()} ${await status()}`);
  check('solved cube looks like initial', (await t.shot()) === solvedShot);
});
