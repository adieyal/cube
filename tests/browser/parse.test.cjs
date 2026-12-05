// Parse: error messages.
const { run } = require('./_shared.cjs');

run('parse.test.cjs', async (t) => {
  const { page, check, sections } = t;

  // parse error in the solution names the token
  await page.fill('#solutionInput', 'cross: R Q');
  await page.click('#loadBtn');
  check('error names token', (await page.textContent('#error')).includes('"Q"'), await page.textContent('#error'));

  // apply error changes nothing
  await page.click('#generateBtn');
  check('precondition: generated Scramble25', (await sections()) === 'Scramble25', await sections());
  await page.fill('#scrambleInput', 'R Q');
  await page.click('#applyBtn');
  check('apply error keeps history', (await page.textContent('#error')).includes('"Q"') && (await sections()) === 'Scramble25');
});
