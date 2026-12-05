// Layout: no overflow at phone width, screenshots (the only two in the suite).
const { run } = require('./_shared.cjs');

const OUT = __dirname;

run('layout.test.cjs', async (t) => {
  const { page, check } = t;
  await t.setSpeed(8);

  // a busy panel: long scramble, multi-phase solution, then manual moves
  await page.fill('#scrambleInput', "D' R2 U' F2 L2 U2 B2 R2 D' L2 U' R' F' L B2 U' R B' L' U2 F'");
  await page.click('#applyBtn');
  await page.fill('#solutionInput', "cross: z2 R' F' D' L2 F2\nf2l 1: U R U' R' U2 R U R'\nf2l 2: y U' L' U L\nf2l 3: R' U' R U R' U' R\nf2l 4: U' L U L' U L U' L'\noll: F R U R' U' F'\npll: R U R' U' R' F R2 U' R' U' R U R' F'");
  await page.click('#loadBtn');
  await page.click('#endBtn');
  await t.blur();
  for (const [i, k] of ['l', 'Shift+R', 'u'].entries()) {
    await page.keyboard.press(k);
    await t.until(async () => (await t.sections()).endsWith(`Manual${i + 1}`));
  }
  await t.waitStopped();
  await page.mouse.move(720, 450);
  await page.screenshot({ path: `${OUT}/layout-desktop.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await t.frames(5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check('no horizontal overflow at phone width', !overflow);
  await page.screenshot({ path: `${OUT}/layout-phone.png` });
});
