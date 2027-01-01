// Vadba predstavljanja šahovnice: pravila in vprašanja brez zaslona, da jih lahko preverijo testi.
import { Chess } from 'chess.js';

export const SQUARES = [...'87654321'].flatMap(r => [...'abcdefgh'].map(f => f + r));
const col = s => s.charCodeAt(0) - 96, odd = n => n % 2 === 1;
/** a1 je temno: črka in številka iste vrste (obe lihi ali obe sodi) pomenita temno polje. */
export const isDark = s => odd(col(s)) === odd(+s[1]);
export function whyColor(s) {
  const a = odd(col(s)), b = odd(+s[1]);
  return `${s[0]} je ${col(s)}. črka (${a ? 'liha' : 'soda'}), ${s[1]} je ${b ? 'liho' : 'sodo'} število. ${a === b ? 'Enako, zato temno.' : 'Različno, zato svetlo.'}`;
}
const LET = { a: 'a', b: 'be', c: 'ce', d: 'de', e: 'e', f: 'ef', g: 'ge', h: 'ha' }, NUM = ['', 'ena', 'dve', 'tri', 'štiri', 'pet', 'šest', 'sedem', 'osem'];
export const PIECE = { p: 'kmet', n: 'skakač', b: 'lovec', r: 'trdnjava', q: 'dama', k: 'kralj' };
export const spoken = s => `${LET[s[0]]} ${NUM[+s[1]]}`;
export const colored = (c, t) => (c === 'w' ? 'bel' : 'črn') + ('rq'.includes(t) ? 'a ' : 'i ') + PIECE[t];
/** Poteza (chess.js, verbose) z besedami, kot jo nekdo pove na glas. */
export function say(m, spell = spoken, L = LET, N = NUM) {
  const end = m.san.endsWith('#') ? ', mat' : m.san.endsWith('+') ? ', šah' : '';
  if (m.san.startsWith('O-O-O')) return 'velika rokada' + end;
  if (m.san.startsWith('O-O')) return 'mala rokada' + end;
  const x = m.san.includes('x'), pro = m.promotion ? `, promocija v ${{ q: 'damo', r: 'trdnjavo', b: 'lovca', n: 'skakača' }[m.promotion]}` : '';
  if (m.piece === 'p') return (x ? `${L[m.from[0]]} vzame na ${spell(m.to)}` : spell(m.to)) + pro + end;
  const d = m.san.match(/^[KQRBN]([a-h]?)([1-8]?)x?[a-h][1-8]/), from = [d[1] && L[d[1]], d[2] && N[+d[2]]].filter(Boolean).join(' ');
  return `${PIECE[m.piece]}${from ? ` ${from}` : ''} ${x ? 'vzame ' : ''}na ${spell(m.to)}${end}`;
}
/** Koliko polpotez slišiš na posamezni stopnji; do OPEN je začetni položaj še na deski. */
export const PLIES = [2, 3, 4, 5, 6, 8, 10, 12, 14, 16], OPEN = 4;
export const shuffle = (a, rnd = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Odigra poteze in sledi, od kod je vsaka figura prišla. */
export function trace(sans) {
  const c = new Chess(), home = new Map(SQUARES.filter(s => c.get(s)).map(s => [s, s])), moves = [];
  const shift = (a, b) => { home.set(b, home.get(a)); home.delete(a); };
  for (const s of sans) {
    const m = c.move(s); moves.push(m);
    if (m.flags.includes('e')) home.delete(m.to[0] + m.from[1]);
    shift(m.from, m.to);
    if (m.flags.includes('k')) shift('h' + m.to[1], 'f' + m.to[1]);
    if (m.flags.includes('q')) shift('a' + m.to[1], 'd' + m.to[1]);
  }
  return { chess: c, moves, home };
}
/** Do tri vprašanja o položaju po potezah: kje je figura zdaj (dotik polja) in kaj stoji na polju (izbira). */
export function questions(sans, rnd = Math.random) {
  const { chess, moves, home } = trace(sans), used = new Set(), out = [];
  const moved = shuffle([...home].filter(([at, from]) => at !== from), rnd);
  const name = s => { const p = chess.get(s); return p ? colored(p.color, p.type) : 'nič, polje je prazno'; };
  const where = ([at, from]) => { const p = chess.get(at); used.add(at); used.add(from); out.push({ k: 'where', at, text: `Kje je zdaj ${colored(p.color, p.type)} z ${from}?` }); };
  const what = at => {
    const right = name(at); used.add(at);
    const near = moves.flatMap(m => [colored(m.color, m.piece), colored(m.color === 'w' ? 'b' : 'w', m.piece)]);
    const wrong = [...new Set([...shuffle(['nič, polje je prazno', ...near], rnd), ...shuffle(['w', 'b'].flatMap(c => [...'pnbrq'].map(t => colored(c, t))), rnd)])].filter(x => x !== right).slice(0, 3);
    out.push({ k: 'what', at, right, options: shuffle([right, ...wrong], rnd), text: `Kaj stoji na ${at}?` });
  };
  if (moved[0]) where(moved[0]);
  // vprašanje ne sme razkriti odgovora na drugo, zato se polja ne ponavljajo
  const spots = shuffle([...new Set(moves.flatMap(m => [m.to, m.from]))], rnd).filter(s => !used.has(s));
  const taken = spots.filter(s => chess.get(s)); if (taken[0]) what(taken[0]); else if (spots[0]) what(spots[0]);
  const third = moved.find(([at, from]) => !used.has(at) && !used.has(from)); if (third) where(third); else { const s = spots.find(x => !used.has(x)); if (s) what(s); }
  return shuffle(out, rnd);
}
/** Ista poteza za branje na zaslonu: polja ostanejo zapisana kot d4. */
const SAME = new Proxy({}, { get: (_, k) => k });
export const write = m => say(m, s => s, SAME, SAME);
