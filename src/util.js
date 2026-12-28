import { Chess } from 'chess.js';

export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SL = { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' };
/** Zapis poteze s slovenskimi črkami figur (K, D, T, L, S). */
export const sl = san => String(san || '').replace(/[KQRBN]/g, c => SL[c]);
export const key = fen => fen.split(' ').slice(0, 4).join(' ');
export const chance = cp => 100 / (1 + Math.exp(-0.00368208 * cp));
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
/** Slovenska množina: plural(3, 'uganka', 'uganki', 'uganke', 'ugank') → '3 uganke' */
export function plural(n, one, two, few, many) {
  const m = n % 100;
  return `${n} ${m === 1 ? one : m === 2 ? two : m === 3 || m === 4 ? few : many}`;
}
export function line(sans) {
  const c = new Chess(), out = [];
  for (const s of sans) { const m = c.move(s); out.push({ san: m.san, uci: m.from + m.to + (m.promotion || ''), before: m.before, fen: m.after, color: m.color }); }
  return out;
}
export function numbered(sans, upto = sans.length) {
  return sans.slice(0, upto).map((s, i) => (i % 2 ? '' : `${i / 2 + 1}. `) + sl(s).replace(/-/g, '\u2011')).join(' ');
}
export function evalText(cp) {
  if (Math.abs(cp) >= 1500) return cp > 0 ? 'Beli dobi' : 'Črni dobi';
  const a = Math.abs(cp), who = cp > 0 ? 'beli' : 'črni';
  if (a < 35) return 'Izenačeno';
  return a < 90 ? `Malo bolje stoji ${who}` : a < 200 ? `Bolje stoji ${who}` : `Precej bolje stoji ${who}`;
}
export const evalNum = cp => Math.abs(cp) >= 1500 ? '#' : (cp >= 5 ? '+' : cp <= -5 ? '−' : '') + (Math.abs(cp) / 100).toFixed(1).replace('.', ',');
/** Enak ključ za isto partijo iz obeh virov (naslova se v API in PGN razlikujeta). */
export const gameId = (t, opp) => `${t}-${opp.toLowerCase()}`;
