import test from 'node:test'; import assert from 'node:assert/strict';
import { fromPgn, fetchGames, json, parse, MAX } from '../src/games.js'; import { migrate } from '../src/store.js';
const pgn = (o = {}) => { const h = { Event: 'Live Chess', White: 'Jaz', Black: 'Nekdo', Result: '1-0', UTCDate: '2026.12.01', UTCTime: '10:00:00', EndDate: '2026.12.01', EndTime: '10:09:00', TimeControl: '600', Link: 'https://www.chess.com/game/live/abc', ...o }; return Object.entries(h).map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n1. e4 {[%clk 0:09:59]} 1... e5 {[%clk 0:09:58]} 2. Nf3 {[%clk 0:09:50]} 2... Nc6 {[%clk 0:09:51]} 1-0\n'; };
test('PGN datoteka: loči partije, izpusti bullet, tuje in posebne partije', () => {
  const t = [pgn(), pgn({ TimeControl: '60', EndTime: '11:00:00' }), pgn({ White: 'Tretji' }), pgn({ Variant: 'Chess960' }), pgn({ White: 'Drug', Black: 'JAZ', Result: '1-0', TimeControl: '180+2', EndTime: '12:00:00' }), pgn({ TimeControl: '120+1', EndTime: '13:00:00' })].join('\r\n');
  const g = fromPgn(t, 'jaz'); assert.equal(g.length, 2 + 0); assert.deepEqual(g.map(x => x.time_class), ['blitz', 'rapid']); assert.equal(parse(g[0], 'jaz').res, 0);
  assert.deepEqual(fromPgn('nekaj drugega', 'jaz'), []);
});
test('ista partija iz API in datoteke ima isti ključ', () => {
  const f = fromPgn(pgn(), 'jaz')[0], a = { ...f, url: 'https://www.chess.com/game/live/123', pgn: pgn() };
  assert.equal(parse(f, 'jaz').id, parse(a, 'JAZ').id); assert.equal(f.end_time, Date.UTC(2026, 11, 1, 10, 9) / 1000);
});
test('prenos poskusi znova in loči vrste napak', async () => {
  const old = globalThis.fetch; let n = 0;
  try {
    globalThis.fetch = async () => { if (++n < 3) throw new TypeError('x'); return { ok: true, json: async () => ({ a: 1 }) }; }; assert.deepEqual(await json('x', 3, 1), { a: 1 }); assert.equal(n, 3);
    globalThis.fetch = async () => ({ ok: false, status: 403 }); await assert.rejects(json('x', 2, 1), e => e.kind === 'blocked');
    n = 0; globalThis.fetch = async () => { n++; return { ok: false, status: 404 }; }; await assert.rejects(json('x', 3, 1), e => e.kind === 'user'); assert.equal(n, 1);
  } finally { globalThis.fetch = old; }
});
test('če en mesec odpove, ostanejo partije iz prejšnjega prenosa; bere le chess.com', async () => {
  const A = 'https://api.chess.com/pub/player/jaz/games/', g = i => ({ rules: 'chess', time_class: 'rapid', pgn: 'x', end_time: i }), seen = [];
  const get = async u => { seen.push(u); if (u.endsWith('archives')) return { archives: ['https://drugje.si/x', A + '2026/11', A + '2026/12'] }; if (u.endsWith('11')) throw new Error('x'); return { games: [g(1), g(3), g(2), { ...g(9), time_class: 'bullet' }] }; };
  assert.deepEqual((await fetchGames('jaz', get)).map(x => x.end_time), [3, 2, 1]); assert.ok(seen.every(u => u.startsWith(A))); assert.ok(MAX >= 20);
});
test('stari zapisi se prenesejo brez izgube', () => {
  const s = migrate({ games: { 123: { id: '123', t: 5, opp: 'Nekdo', done: 1 } }, cards: { 'e/123/0': { type: 'err', e: { game: '123' }, card: { due: 'x' } } } });
  assert.deepEqual(Object.keys(s.games), ['5-nekdo']); assert.equal(s.cards['e/123/0'].e.game, '5-nekdo'); assert.equal(s.cards['e/123/0'].card.due, 'x');
});
