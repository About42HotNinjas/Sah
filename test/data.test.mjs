import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { Chess } from 'chess.js';
import { key, plural, line } from '../src/util.js'; import { describe } from '../src/comment.js'; import { findErrors } from '../src/games.js';
const J = f => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const lib = J('lib'), tree = J('tree'), lessons = J('lessons'), puzzles = J('puzzles');
test('vse otvoritve so igralne, imajo idejo in opis vsake poteze', () => {
  let hit = 0; assert.equal(new Set(lib.o.map(o => o[1])).size, 3177);
  for (const o of lib.o) { const st = line(o[2].split(' ')); assert.ok(lib.f[o[1].split(':')[0]][1]); for (const s of st) assert.ok(describe(s.before, s.san)); if (tree[key(st.at(-1).fen)]) hit++; }
  console.log('otvoritve s pogostimi odgovori:', hit, 'od', lib.o.length);
});
test('ključi položajev se ujemajo s Pythonom, tudi pri en passant', () => {
  let n = 0; for (const [k, v] of Object.entries(tree)) { const c = new Chess(k + ' 0 1'); assert.equal(key(c.fen()), k); for (const [s] of v.slice(0, -1)) { c.move(s); c.undo(); } if (k.split(' ')[3] !== '-') n++; } assert.ok(n > 0);
});
test('lekcije so igralne', () => { for (const L of lessons) for (const l of L.lines) { line(l.moves.map(m => m[0])); assert.ok(l.moves.every(m => m[1])); } });
test('rešitve ugank so dovoljene', () => { for (const p of puzzles) { const c = new Chess(p[1]); for (const u of p[2].split(' ')) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } });
test('slovenska množina', () => assert.deepEqual([1, 2, 3, 5, 11, 101, 102].map(n => plural(n, 'a', 'b', 'c', 'd')), ['1 a', '2 b', '3 c', '5 d', '11 d', '101 a', '102 b']));
test('napaka v partiji postane vaja', async () => {
  const c = new Chess(); for (const s of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5']) c.move(s);
  const moves = c.history({ verbose: true }), p = { side: 'w', moves, clk: null, inc: 0, id: 'x' };
  const { errs } = await findErrors(p, async fen => fen === moves[6].before ? { cp: 120, pv: ['f3d4'] } : fen === moves[7].before ? { cp: 150, pv: ['d8g5'] } : { cp: 0, pv: ['a2a3'] });
  assert.equal(errs[0].played, 'Nxe5'); assert.equal(errs[0].pv[0], 'Nxd4'); assert.equal(errs[0].type, 'opening');
});

test('lekcije imajo pomoč in vse Birdove linije so v isti mapi', () => {
  const L = JSON.parse(readFileSync(new URL('../data/lessons.json', import.meta.url)));
  for (const l of L) { assert.ok(l.plan.length && l.avoid.length && l.help.length, l.id); for (const x of [...l.plan, ...l.avoid, ...l.help]) assert.equal(x.length, 2, `${l.id}: ${x[0]}`); }
  const bird = L.filter(l => l.lines.every(x => x.moves[0][0] === 'f4'));
  assert.deepEqual(new Set(bird.map(l => l.opening.split(':')[0])), new Set(['Bird Opening']));
});

test('trening: poteza iz lekcije ali skoraj enako dobra poteza velja', async () => {
  const { verdict } = await import('../src/train.js');
  assert.deepEqual([[0, false], [5, false], [6, false], [8, false], [20, true]].map(([l, o]) => verdict(l, o)), ['good', 'good', 'ok', 'bad', 'good']);
});

test('ime otvoritve velja tudi pri drugem vrstnem redu potez', async () => {
  const { useData, nameOf } = await import('../src/data.js'); useData({ lib, names: J('names') });
  assert.equal(nameOf(['f4', 'd5', 'Nf3'])[1].split(':')[0], 'Bird Opening');
  assert.match(nameOf(['d4', 'd5', 'c4', 'c6'])[1], /^Slav Defense/); assert.match(nameOf(['c4', 'c6', 'd4', 'd5'])[1], /^Slav Defense/);
});

test('vzorčna partija ni del vaje', async () => {
  const { useData, lessonMoves } = await import('../src/data.js'); const { continuations } = await import('../src/train.js');
  assert.ok(lessons.some(L => L.lines.some(l => l.game))); assert.ok(continuations && lessonMoves);
  for (const L of lessons) for (const l of L.lines) assert.equal(!!l.game, l.title.startsWith('Vzorčna partija'));
});

test('šahovnica v glavi: barve polj, izgovor in vprašanja', async () => {
  const { isDark, SQUARES, say, write, trace, questions, PLIES } = await import('../src/mind.js');
  const ref = new Chess(); for (const s of SQUARES) assert.equal(isDark(s), ref.squareColor(s) === 'dark', s);
  const words = sans => trace(sans).moves.map(m => say(m));
  assert.deepEqual(words(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3']), ['e štiri', 'de pet', 'e vzame na de pet', 'dama vzame na de pet', 'skakač na ce tri']);
  assert.equal(words(['d4', 'd5', 'Nf3', 'Nf6', 'Nbd2']).at(-1), 'skakač be na de dve'); assert.equal(words(['f3', 'e5', 'g4', 'Qh4#']).at(-1), 'dama na ha štiri, mat');
  assert.deepEqual(trace(['d4', 'd5', 'Nf3', 'Nf6', 'Nbd2', 'e6', 'e4', 'dxe4']).moves.map(m => write(m)).slice(4), ['skakač b na d2', 'e6', 'e4', 'd vzame na e4']);
  let n = 0, long = 0;
  for (const sans of [...lib.o.map(o => o[2].split(' ')), ...lessons.flatMap(L => L.lines.map(l => l.moves.map(m => m[0])))]) {
    if (sans.length >= PLIES.at(-1)) long++; if (sans.length < 2) continue;
    const { chess, home, moves } = trace(sans), pieces = SQUARES.filter(s => chess.get(s)); moves.forEach(m => say(m));
    assert.deepEqual([...home.keys()].sort(), [...pieces].sort());
    const start = new Chess(); for (const [at, from] of home) { const a = chess.get(at), b = start.get(from); assert.ok(a.color === b.color && (a.type === b.type || b.type === 'p')); }
    const qs = questions(sans); assert.ok(qs.length >= 2, sans.join(' ')); assert.equal(new Set(qs.map(q => q.at)).size, qs.length);
    for (const q of qs) { n++; if (q.k === 'what') { assert.equal(new Set(q.options).size, 4); assert.ok(q.options.includes(q.right)); } }
  }
  assert.ok(n > 5000 && long > 100, `${n} ${long}`);
});
