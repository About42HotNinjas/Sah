import { Chess } from 'chess.js';
import { chance } from './util.js';
import { nameOf } from './data.js';

const API = 'https://api.chess.com/pub/player/';
const VAL = { n: 3, b: 3, r: 5, q: 9, p: 1 };
export const TYPES = {
  opening: 'Napaka v otvoritvi', missed: 'Zgrešena priložnost', hanging: 'Izgubljena figura',
  endgame: 'Napaka v končnici', other: 'Slabša odločitev',
};
export const THEMES = { opening: null, missed: ['fork', 'pin', 'discoveredAttack', 'mateIn2', 'deflection', 'skewer'], hanging: ['hangingPiece', 'defensiveMove', 'trappedPiece', 'capturingDefender'], endgame: ['pawnEndgame', 'rookEndgame', 'promotion', 'bishopEndgame', 'knightEndgame'], other: ['quietMove', 'defensiveMove', 'advancedPawn'] };

async function json(u) {
  let r; try { r = await fetch(u); } catch { throw new Error('Do chess.com ni povezave. Preveri internet in poskusi znova.'); }
  if (r.status === 404) throw new Error('Tega uporabniškega imena na chess.com ni.');
  if (r.status === 429) throw new Error('Chess.com prosi za premor. Poskusi čez nekaj minut.');
  if (!r.ok) throw new Error(`Chess.com je zavrnil zahtevo (${r.status}). Poskusi kasneje.`);
  return r.json();
}
/** Zadnje partije (rapid, blitz, daily), najnovejše najprej. */
export async function fetchGames(user, max = 30) {
  const { archives = [] } = await json(API + encodeURIComponent(user.toLowerCase()) + '/games/archives');
  const out = [];
  for (const u of archives.slice(-6).reverse()) {
    if (!u.startsWith(API)) continue;
    const { games = [] } = await json(u);
    out.push(...games.filter(g => g.rules === 'chess' && g.time_class !== 'bullet' && g.pgn).sort((a, b) => b.end_time - a.end_time));
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}
/** Partije iz prilepljenega PGN, v isti obliki kot jih vrne chess.com. */
export function fromPgn(text, user) {
  return text.split(/(?=\[Event )/).map(s => s.trim()).filter(Boolean).flatMap(pgn => {
    const h = Object.fromEntries([...pgn.matchAll(/^\[(\w+) "(.*)"\]/gm)].map(m => [m[1], m[2]])), u = user.toLowerCase();
    if (!h.White || !h.Black || ![h.White.toLowerCase(), h.Black.toLowerCase()].includes(u)) return [];
    const [w, b] = { '1-0': ['win', 'lose'], '0-1': ['lose', 'win'] }[h.Result] || ['draw', 'draw'];
    const t = Date.parse(`${(h.UTCDate || h.Date || '').replace(/\./g, '-')}T${h.UTCTime || '12:00:00'}Z`) / 1000 || Date.now() / 1000;
    const url = /^https:\/\/www\.chess\.com\//.test(h.Link || '') ? h.Link : 'https://www.chess.com/games/archive?' + Math.round(t);
    return [{ pgn, url, end_time: t, time_class: 'rapid', time_control: h.TimeControl || '0', white: { username: h.White, result: w, rating: +h.WhiteElo || 0 }, black: { username: h.Black, result: b, rating: +h.BlackElo || 0 } }];
  });
}
export function parse(g, user) {
  const c = new Chess(); c.loadPgn(g.pgn);
  const h = c.history({ verbose: true }), w = g.white.username.toLowerCase() === user.toLowerCase(), me = w ? g.white : g.black, op = w ? g.black : g.white;
  const clk = [...g.pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)].map(m => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  const sans = h.map(m => m.san), [base, inc = 0] = String(g.time_control).split('+').map(Number);
  return { id: g.url.split('/').pop(), url: g.url, t: g.end_time, side: w ? 'w' : 'b', res: me.result === 'win' ? 1 : op.result === 'win' ? 0 : .5, rating: me.rating, opp: op.username, oppRating: op.rating, cls: g.time_class,
    sans: sans.slice(0, 24), n: h.length, open: nameOf(sans)?.i ?? null, moves: h, clk: clk.length === h.length ? clk : null, base: base || 0, inc: inc || 0 };
}
/** Poišče odločilne napake. analyse(fen) vrne {cp, pv} z vidika strani na potezi. */
export async function findErrors(p, analyse, onStep = () => {}) {
  const errs = [], N = p.moves.length; let prev = null, at10 = null;
  const pov = (r, turn) => r.cp * (turn === p.side ? 1 : -1);
  for (let k = 4; k <= N; k++) {
    const fen = k < N ? p.moves[k].before : p.moves[N - 1].after, turn = fen.split(' ')[1];
    let r = null;
    const c = new Chess(fen);
    if (c.isGameOver()) r = { cp: c.isCheckmate() ? -3000 : 0, pv: [] }; else r = await analyse(fen);
    if (!r) { prev = null; continue; }
    const cur = { fen, cp: pov(r, turn), pv: r.pv, turn };
    if (k === 20) at10 = cur.cp;
    if (prev && prev.turn === p.side) {
      const m = p.moves[k - 1], drop = chance(prev.cp) - chance(cur.cp), mv = +m.before.split(' ')[5];
      if (drop >= 15 && prev.pv[0] && prev.pv[0] !== m.from + m.to + (m.promotion || '')) errs.push(make(p, k - 1, m, prev, cur, drop, mv));
    }
    prev = cur; onStep(k / N);
  }
  errs.sort((a, b) => b.drop - a.drop);
  return { errs, at10 };
}
function make(p, k, m, prev, cur, drop, mv) {
  const b = new Chess(m.before), bm = b.move({ from: prev.pv[0].slice(0, 2), to: prev.pv[0].slice(2, 4), promotion: prev.pv[0][4] });
  const forcing = bm.captured || /[+#]/.test(bm.san), a = new Chess(m.after); let rep = null;
  if (cur.pv[0]) rep = a.move({ from: cur.pv[0].slice(0, 2), to: cur.pv[0].slice(2, 4), promotion: cur.pv[0][4] });
  const pieces = m.before.split(' ')[0].replace(/[^nbrqNBRQ]/g, '').length;
  const type = mv <= 10 ? 'opening' : prev.cp > 2500 || (forcing && chance(prev.cp) >= 65) ? 'missed'
    : rep?.captured && VAL[rep.captured] >= 3 && VAL[rep.captured] > (VAL[m.captured] || 0) ? 'hanging' : pieces <= 4 ? 'endgame' : 'other';
  const spent = p.clk && k >= 2 ? p.clk[k - 2] - p.clk[k] + p.inc : null, left = p.clk ? p.clk[k] : null;
  const pv = []; { const x = new Chess(m.before); for (const u of prev.pv.slice(0, 5)) try { pv.push(x.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
  return { fen: m.before, side: p.side, played: m.san, best: prev.pv[0], pv, reply: rep?.san || '', drop: Math.round(drop), before: prev.cp, mv, type,
    quick: spent !== null && spent <= 5 && left > 60, spent: spent === null ? null : Math.round(spent), left: left === null ? null : Math.round(left), game: p.id };
}
