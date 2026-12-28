import { Chess } from 'chess.js';
import { chance, gameId } from './util.js';
import { nameOf } from './data.js';

const API = 'https://api.chess.com/pub/player/';
const VAL = { n: 3, b: 3, r: 5, q: 9, p: 1 };
export const TYPES = {
  opening: 'Napaka v otvoritvi', missed: 'Zgrešena priložnost', hanging: 'Izgubljena figura',
  endgame: 'Napaka v končnici', other: 'Slabša odločitev',
};
export const THEMES = { opening: null, missed: ['fork', 'pin', 'discoveredAttack', 'mateIn2', 'deflection', 'skewer'], hanging: ['hangingPiece', 'defensiveMove', 'trappedPiece', 'capturingDefender'], endgame: ['pawnEndgame', 'rookEndgame', 'promotion', 'bishopEndgame', 'knightEndgame'], other: ['quietMove', 'defensiveMove', 'advancedPawn'] };

const pause = ms => new Promise(r => setTimeout(r, ms));
export class NetError extends Error { constructor(m, kind) { super(m); this.kind = kind; } }
/** Prebere JSON; ob prehodni napaki poskusi trikrat. kind: 'offline' | 'blocked' | 'user' */
export async function json(u, tries = 3, wait = 1500) {
  for (let i = 1; ; i++) {
    let r = null; const c = new AbortController(), t = setTimeout(() => c.abort(), 25000);
    try { r = await fetch(u, { signal: c.signal }); if (r.ok) return await r.json(); } catch { /* spodaj */ } finally { clearTimeout(t); }
    if (r?.status === 404) throw new NetError('Tega uporabniškega imena na chess.com ni. Preveri ga v zavihku Napredek.', 'user');
    if (globalThis.navigator?.onLine === false) throw new NetError('Nisi povezan z internetom. Nove partije prenesem, ko bo povezava spet na voljo.', 'offline');
    if (i >= tries) throw new NetError('Chess.com je zavrnil samodejni prenos. Partije lahko dodaš z datoteko, navodila so spodaj.', 'blocked');
    await pause(wait * i * i);
  }
}
export const MAX = 30;
const pick = a => a.sort((x, y) => y.end_time - x.end_time).slice(0, MAX);
export const monthUrl = (user, d) => `${API}${encodeURIComponent(user.toLowerCase())}/games/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/pgn`;
/** Zadnje partije brez bulleta. Če kasnejši mesec odpove, vrne že prenesene. */
export async function fetchGames(user, get = json) {
  const { archives = [] } = await get(API + encodeURIComponent(user.toLowerCase()) + '/games/archives'), out = [];
  for (const u of archives.slice(-6).reverse()) {
    if (!u.startsWith(API)) continue;
    let m; try { m = await get(u); } catch (e) { if (out.length) break; throw e; }
    out.push(...(m.games || []).filter(g => g.rules === 'chess' && g.time_class !== 'bullet' && g.pgn));
    if (out.length >= MAX) break;
  }
  return pick(out);
}
const cls = tc => { if (tc.includes('/')) return 'daily'; const [b, i = 0] = tc.split('+').map(Number), t = b + 40 * i; return !t ? 'rapid' : t < 180 ? 'bullet' : t < 600 ? 'blitz' : 'rapid'; };
/** Partije iz prilepljenega besedila ali mesečne datoteke PGN, v obliki, kot jih vrne chess.com. */
export function fromPgn(text, user) {
  const u = user.toLowerCase(), all = text.replace(/\r/g, '').split(/(?=^\[Event )/m).map(s => s.trim()).filter(Boolean).flatMap(pgn => {
    const h = Object.fromEntries([...pgn.matchAll(/^\[(\w+) "(.*)"\]/gm)].map(m => [m[1], m[2]]));
    if (!h.White || !h.Black || h.Variant || h.SetUp === '1' || ![h.White.toLowerCase(), h.Black.toLowerCase()].includes(u)) return [];
    const [w, b] = { '1-0': ['win', 'lose'], '0-1': ['lose', 'win'] }[h.Result] || ['draw', 'draw'], tc = h.TimeControl || '';
    const at = (d, t) => Date.parse(`${(d || '').replace(/\./g, '-')}T${t}Z`) / 1000;
    const t = at(h.EndDate, h.EndTime) || at(h.UTCDate, h.UTCTime) || at(h.Date, '12:00:00') || 0;
    return [{ pgn, url: /^https:\/\/www\.chess\.com\//.test(h.Link || '') ? h.Link : 'https://www.chess.com/games/archive', end_time: t, time_class: cls(tc), time_control: tc || '0', rules: 'chess', white: { username: h.White, result: w, rating: +h.WhiteElo || 0 }, black: { username: h.Black, result: b, rating: +h.BlackElo || 0 } }];
  });
  // Posamezno prilepljeno partijo vzamemo ne glede na tempo, iz večje datoteke pa bullet izpustimo.
  return pick(all.length > 3 ? all.filter(g => g.time_class !== 'bullet') : all);
}
export function parse(g, user) {
  const c = new Chess(); c.loadPgn(g.pgn);
  const h = c.history({ verbose: true }), w = g.white.username.toLowerCase() === user.toLowerCase(), me = w ? g.white : g.black, op = w ? g.black : g.white;
  const clk = [...g.pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)].map(m => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  const sans = h.map(m => m.san), [base, inc = 0] = String(g.time_control).split('+').map(Number);
  return { id: gameId(g.end_time, op.username), url: g.url, t: g.end_time, side: w ? 'w' : 'b', res: me.result === 'win' ? 1 : op.result === 'win' ? 0 : .5, rating: me.rating, opp: op.username, oppRating: op.rating, cls: g.time_class,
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
