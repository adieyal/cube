import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../viewer.html', import.meta.url), 'utf8');
const block = html.split('// ==== CUBE LOGIC BEGIN ====')[1].split('// ==== CUBE LOGIC END ====')[0];
const L = new Function(`${block}; return { FACE_ORDER, solvedState, applyMove, applyMoves, invertSequence, isSolved, stateKey, parseMove, parseSequence, parseSolution, generateScramble, FACES, toFacelets };`)();

const N = 3;
let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); }
}
const seq = (t) => { const r = L.parseSequence(t, N); assert.equal(r.bad, null, `bad token ${r.bad}`); return r.moves; };
const run = (t, s = L.solvedState(N)) => L.applyMoves(s, seq(t), N);
const SOLVED = L.stateKey(L.solvedState(N));
const same = (a, b) => L.stateKey(a) === L.stateKey(b);
const color = (st, p, n) => L.FACE_ORDER[st.find((s) => s.p.join() === p.join() && s.n.join() === n.join()).c];

const ALL = ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S', 'r', 'u', 'f', 'l', 'd', 'b', 'Rw', 'Uw', 'Fw', 'Lw', 'Dw', 'Bw', '2R', '2Rw', 'x', 'y', 'z'];

// 1. X×4 = identity; X X' = identity; also X2 X2' and X2 X2
for (const m of ALL) {
  test(`${m} x4`, () => assert.ok(L.stateKey(run(`${m} ${m} ${m} ${m}`)) === SOLVED));
  test(`${m} ${m}'`, () => assert.ok(L.stateKey(run(`${m} ${m}'`)) === SOLVED));
  test(`${m}2 ${m}2'`, () => assert.ok(L.stateKey(run(`${m}2 ${m}2'`)) === SOLVED));
  test(`${m} not identity`, () => assert.ok(L.stateKey(run(m)) !== SOLVED || m === 'x' || m === 'y' || m === 'z' ));
  test(`${m}2 = ${m} ${m}`, () => assert.ok(same(run(`${m}2`), run(`${m} ${m}`))));
}

// 2. scramble + inverse = solved
test('scramble inverse', () => {
  for (let i = 0; i < 50; i++) {
    const s = seq(L.generateScramble(N));
    assert.equal(L.stateKey(L.applyMoves(L.applyMoves(L.solvedState(N), s, N), L.invertSequence(s), N)), SOLVED);
  }
});
test('mixed sequence inverse', () => {
  const s = seq("R U2' M E' S2 r' Fw x y' z2 2R 2Rw' d b2");
  assert.equal(L.stateKey(L.applyMoves(L.applyMoves(L.solvedState(N), s, N), L.invertSequence(s), N)), SOLVED);
});

// 3. sexy move x6
test('(R U R\' U\')x6', () => assert.equal(L.stateKey(run(Array(6).fill("R U R' U'").join(' '))), SOLVED));
test('(R U R\' U\')x3 not identity', () => assert.notEqual(L.stateKey(run(Array(3).fill("R U R' U'").join(' '))), SOLVED));

// 4. hand-verified stickers. Coords: x=R, y=U, z=F; N=3 → {-2,0,2}
const UP = [0, 1, 0], FR = [0, 0, 1], RT = [1, 0, 0], BK = [0, 0, -1], DN = [0, -1, 0];
test('R stickers', () => {
  const st = run('R');
  for (const z of [-2, 0, 2]) assert.equal(color(st, [2, 2, z], UP), 'F', 'U right column = F');
  for (const z of [-2, 0, 2]) assert.equal(color(st, [-2, 2, z], UP), 'U', 'U left column unchanged');
  for (const y of [-2, 0, 2]) assert.equal(color(st, [2, y, 2], FR), 'D', 'F right column = D');
  for (const y of [-2, 0, 2]) assert.equal(color(st, [2, y, -2], BK), 'U', 'B (R-side column) = U');
  // R face corner: U-F-R corner's R sticker came from D-F-R corner's R sticker → R
  assert.equal(color(st, [2, 2, 2], RT), 'R');
});
test('M stickers (follows L: U→F)', () => {
  const st = run('M');
  for (const z of [-2, 0, 2]) assert.equal(color(st, [0, 2, z], UP), 'B', 'U middle column = B');
  for (const y of [-2, 0, 2]) assert.equal(color(st, [0, y, 2], FR), 'U', 'F middle column = U');
  for (const z of [-2, 0, 2]) assert.equal(color(st, [0, -2, z], DN), 'F', 'D middle column = F');
});
test('y stickers (F shows R colour)', () => {
  const st = run('y');
  assert.equal(color(st, [0, 0, 2], FR), 'R');
  assert.equal(color(st, [-2, 0, 0], [-1, 0, 0]), 'F', 'L shows F');
  assert.equal(color(st, [0, 2, 0], UP), 'U');
  assert.ok(L.isSolved(st));
});

// 5. rotation equivalences
test('x = R M\' L\'', () => assert.ok(same(run('x'), run("R M' L'"))));
test('y = U E\' D\'', () => assert.ok(same(run('y'), run("U E' D'"))));
test('z = F S B\'', () => assert.ok(same(run('z'), run("F S B'"))));
// 6. wide
test('r = R M\'', () => assert.ok(same(run('r'), run("R M'"))));
test('Rw = r', () => assert.ok(same(run('Rw'), run('r'))));
test('2R = M\' on 3x3', () => assert.ok(same(run('2R'), run("M'"))));
test('u = U E\'', () => assert.ok(same(run('u'), run("U E'"))));
test('f = F S', () => assert.ok(same(run('f'), run('F S'))));
// 7. solved check after rotations
test('x y solved', () => assert.ok(L.isSolved(run('x y'))));
test('R not solved', () => assert.ok(!L.isSolved(run('R'))));
test('R M\' L\' y solved (whole-cube turn via layers)', () => assert.ok(L.isSolved(run("R M' L' y"))));
test('R L\' x\' not solved (M slice left over)', () => assert.ok(!L.isSolved(run("R L' x'"))));
test('x y z2 solved', () => assert.ok(L.isSolved(run('x y z2'))));

// 8. parser rejects
test('reject Q', () => assert.equal(L.parseSequence("R U Q F", N).bad, 'Q'));
test('reject R3', () => assert.equal(L.parseSequence("R R3", N).bad, 'R3'));
test('reject 4R on 3x3', () => assert.equal(L.parseSequence("4R", N).bad, '4R'));
test('accept 2\' and curly quote', () => assert.equal(L.parseSequence("R2' U’ x2'", N).bad, null));
test('solution labels', () => {
  const r = L.parseSolution("cross: D R' F2 D'\nf2l 1: U R U' R'\n  R2\n\nQ", N);
  assert.equal(r.bad, 'Q'); assert.equal(r.line, 5);
  const ok = L.parseSolution("cross: D R' F2 D'\nf2l 1: U R U' R'\n  R2", N);
  assert.deepEqual(ok.phases.map((p) => [p.label, p.moves.length]), [['cross', 4], ['f2l 1', 5]]);
  const flat = L.parseSolution("R U\nF", N);
  assert.deepEqual(flat.phases.map((p) => [p.label, p.moves.length]), [[null, 3]]);
});

// 9. generator
test('generator rules', () => {
  for (const n of [3, 4]) {
    for (let i = 0; i < 300; i++) {
      const toks = L.generateScramble(n).split(' ');
      assert.equal(toks.length, n === 3 ? 25 : 40);
      const ms = toks.map((t) => L.parseMove(t, n));
      assert.ok(ms.every(Boolean), 'all tokens parse');
      for (let j = 1; j < ms.length; j++) {
        assert.notEqual(ms[j].face, ms[j - 1].face, `consecutive face in ${toks.join(' ')}`);
        if (j >= 2) {
          const ax = (m) => L.FACES[m.face].axis;
          assert.ok(!(ax(ms[j]) === ax(ms[j - 1]) && ax(ms[j]) === ax(ms[j - 2])), `axis run in ${toks.join(' ')}`);
        }
      }
      if (n === 3) assert.ok(toks.every((t) => /^[URFDLB](2|')?$/.test(t)), '3x3 uses face turns only');
    }
  }
});

// N=4 smoke (logic is parametrised)
test('4x4 identities', () => {
  const n = 4;
  const s4 = (t) => L.applyMoves(L.solvedState(n), L.parseSequence(t, n).moves, n);
  const K = L.stateKey(L.solvedState(n));
  for (const m of ['R', 'r', 'Rw', '2R', '3Rw', 'x', 'u']) assert.equal(L.stateKey(s4(`${m} ${m} ${m} ${m}`)), K, m);
  assert.equal(L.stateKey(s4(Array(6).fill("R U R' U'").join(' '))), K);
  assert.ok(L.stateKey(s4('x')) === L.stateKey(s4("R 2R 3R L'")), 'x = R 2R 3R L\' on 4x4');
  assert.ok(L.isSolved(s4('x y')));
});

// ---- comments, groups, layer rules
const bad = (t, n = N) => L.parseSequence(t, n).bad;
test('comment to end of line', () => assert.equal(seq("R U // F Q\nD").length, 3));
test('comment-only text', () => assert.equal(seq("// nothing").length, 0));
test('solution comment hides colon', () => {
  const r = L.parseSolution("cross: D R // note: x\n// full line: Q\nf2l: U // trailing", N);
  assert.equal(r.bad, null);
  assert.deepEqual(r.phases.map((p) => [p.label, p.moves.length]), [['cross', 2], ['f2l', 1]]);
});
test('comment hides label colon', () => {
  const r = L.parseSolution("R U // cross: D", N);
  assert.deepEqual(r.phases.map((p) => [p.label, p.moves.length]), [[null, 2]]);
});
test('bad token before comment still reported', () => assert.equal(bad("R Q // ok"), 'Q'));
test("(R U R' U')3 repeats", () => assert.equal(seq("(R U R' U')3").length, 12));
test("(R U R' U')6 solved", () => assert.equal(L.stateKey(run("(R U R' U')6")), SOLVED));
test("(R U R' U')3 not identity", () => assert.notEqual(L.stateKey(run("(R U R' U')3")), SOLVED));
test('(R U)2 = R U R U', () => assert.ok(same(run('(R U)2'), run('R U R U'))));
test('bare group plays once', () => assert.equal(seq('(R U) F').length, 3));
test('nested groups', () => assert.equal(seq("((R U)2 F)3").length, 15));
test('nested groups order', () => assert.deepEqual(seq("(R (U F)2)2").map((m) => m.text).join(' '), 'R U F U F R U F U F'));
test('glued parens', () => assert.equal(seq('R(U F)2 D').length, 6));
test('empty group', () => assert.equal(seq('R () U').length, 2));
test('error unclosed (', () => assert.equal(bad('R (U F'), '('));
test('error unmatched )', () => assert.equal(bad('R U) F'), ')'));
test("error )'", () => assert.equal(bad("(R U)' F"), ")'"));
test('error )0', () => assert.equal(bad('(R U)0'), ')0'));
test('error )x', () => assert.equal(bad('(R U)x'), ')x'));
test('error unmatched )3', () => assert.equal(bad('R)3'), ')3'));
test('error inside group names token', () => assert.equal(bad('(R Q)2'), 'Q'));
test('group error reports solution line', () => {
  const r = L.parseSolution("cross: R U\nf2l: (R U", N);
  assert.equal(r.bad, '('); assert.equal(r.line, 2);
});
test('N=3 rejects 3R 3Rw 1Rw 3r', () => { for (const t of ['3R', '3Rw', '1Rw', '3r', '0R', '2r']) assert.equal(bad(t), t, t); });
test('N=3 accepts 2R Rw r 2Rw 1R', () => { for (const t of ['2R', "Rw'", 'r2', "2Rw", '1R', 'u', 'M', 'E2', "S'"]) assert.equal(bad(t), null, t); });
test('N=4 rejects M E S', () => { for (const t of ['M', 'E', "S'", 'M2']) assert.equal(bad(t, 4), t, t); });
test('N=4 accepts 3R 3Rw 2Rw r', () => { for (const t of ['3R', '3Rw', '2Rw', 'r', 'x']) assert.equal(bad(t, 4), null, t); });
test('N=4 rejects 4R 4Rw', () => { for (const t of ['4R', '4Rw']) assert.equal(bad(t, 4), t, t); });
test('N=5 accepts M and 4R', () => { for (const t of ['M', '4R', '4Rw']) assert.equal(bad(t, 5), null, t); });

// toFacelets
const fl = (t, n = N) => L.toFacelets(L.applyMoves(L.solvedState(n), L.parseSequence(t, n).moves, n), n);
const faceOf = (f, k, n = N) => f.slice(k * n * n, (k + 1) * n * n);
test('toFacelets solved', () => assert.equal(fl(''), 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'));
test('toFacelets R: U right column F', () => { const u = faceOf(fl('R'), 0); assert.equal(u[2] + u[5] + u[8], 'FFF'); assert.equal(u[0] + u[3] + u[6], 'UUU'); });
test('toFacelets R: F right column D, B left column U', () => { const f = fl('R'); const F = faceOf(f, 2), B = faceOf(f, 5); assert.equal(F[2] + F[5] + F[8], 'DDD'); assert.equal(B[0] + B[3] + B[6], 'UUU'); });
test('toFacelets y: F all R', () => assert.equal(faceOf(fl('y'), 2), 'RRRRRRRRR'));
test('toFacelets U: F top row R', () => assert.equal(faceOf(fl('U'), 2).slice(0, 3), 'RRR'));
test('toFacelets F: U bottom row L, D top row R', () => { const f = fl('F'); assert.equal(faceOf(f, 0).slice(6), 'LLL'); assert.equal(faceOf(f, 3).slice(0, 3), 'RRR'); });
test('toFacelets length N=4', () => assert.equal(fl('R U 2Rw', 4).length, 96));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
