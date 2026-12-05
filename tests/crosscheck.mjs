// Cross-check the viewer's JS cube logic against the Python fixture.
// Usage: node cube/tests/crosscheck.mjs [fixture.json]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'viewer.html'), 'utf8');
const block = html.split('// ==== CUBE LOGIC BEGIN ====')[1].split('// ==== CUBE LOGIC END ====')[0];
const { solvedState, applyMoves, parseSequence, toFacelets } = new Function(
  `${block}; return { solvedState, applyMoves, parseSequence, toFacelets };`,
)();

const fixturePath = process.argv[2] ?? join(here, 'fixtures', 'crosscheck.json');
const { size: N, cases } = JSON.parse(readFileSync(fixturePath, 'utf8'));

let pass = 0;
const mismatches = [];
cases.forEach((c, i) => {
  const parsed = parseSequence(c.moves, N);
  const got = parsed.bad === null ? toFacelets(applyMoves(solvedState(N), parsed.moves, N), N) : `parse error at "${parsed.bad}"`;
  if (got === c.facelets) pass++;
  else mismatches.push({ i, moves: c.moves, expected: c.facelets, got });
});

console.log(`${pass}/${cases.length} cases match (N=${N})`);
for (const m of mismatches.slice(0, 5)) {
  console.log(`case ${m.i}: ${m.moves}\n  expected ${m.expected}\n  got      ${m.got}`);
}
process.exit(mismatches.length ? 1 : 0);
