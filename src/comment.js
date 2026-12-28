import { Chess } from 'chess.js';
const NAME = { p: 'kmeta', n: 'skakača', b: 'lovca', r: 'trdnjavo', q: 'damo', k: 'kralja' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };
const CENTER = ['d4', 'e4', 'd5', 'e5'];

/** Kratka razlaga poteze samo iz dejstev na deski, brez ugibanja o načrtih. */
export function describe(before, san) {
  const c = new Chess(before), m = c.move(san), us = m.color, them = us === 'w' ? 'b' : 'w', out = [];
  if (c.isCheckmate()) return 'Mat!';
  const home = us === 'w' ? '1' : '8';
  if (m.san.startsWith('O-O')) out.push(m.san === 'O-O' ? 'Mala rokada: kralj gre na varno, trdnjava pa v igro.' : 'Velika rokada: kralj se umakne, trdnjava pa takoj stopi na linijo d.');
  else if (m.isEnPassant?.()) out.push('Vzame kmeta mimogrede.');
  else if (m.captured) out.push(`Vzame ${NAME[m.captured]} na ${m.to}.`);
  else if (m.piece === 'p') {
    if (CENTER.includes(m.to)) out.push('Zavzame prostor v sredini.');
    else if (/[bg][36]/.test(m.to) && m.from[1] === (us === 'w' ? '2' : '7')) out.push('Lovcu odpre mesto na dolgi diagonali.');
    else if (/[cf]/.test(m.to[0]) && /[45]/.test(m.to[1])) out.push('Pritisne na sredino s strani.');
  } else if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home) out.push(`Razvije ${NAME[m.piece]}.`);
  if (!m.captured && m.piece === 'p' && /[de]/.test(m.from[0]) && m.from[1] === (us === 'w' ? '2' : '7')) out.push(m.from[0] === 'e' ? 'Odpre pot lovcu in dami.' : 'Odpre pot damskemu lovcu.');
  if (m.promotion) out.push(`Kmeta spremeni v ${NAME[m.promotion]}.`);
  if (c.inCheck()) out.push('Šah.');
  // Napadi premaknjene figure: samo tarče, ki so vrednejše ali nebranjene.
  const hit = [];
  for (const row of c.board()) for (const p of row) if (p && p.color === them && p.type !== 'k' && c.attackers(p.square, us).includes(m.to)) {
    if (VAL[p.type] > VAL[m.piece] || !c.attackers(p.square, them).length) hit.push(p);
  }
  if (hit.length > 1) out.push(`Napade ${NAME[hit[0].type]} na ${hit[0].square} in ${NAME[hit[1].type]} na ${hit[1].square}.`);
  else if (hit[0]) out.push(`Napade ${NAME[hit[0].type]} na ${hit[0].square}.`);
  if (!hit.length && 'nb'.includes(m.piece)) {
    const mid = CENTER.filter(s => c.attackers(s, us).includes(m.to)); if (mid.length) out.push(`Nadzoruje ${mid.slice(0, 2).join(' in ')}.`);
  }
  return out.slice(0, 3).join(' ') || (m.piece === 'p' ? `Premakne kmeta na ${m.to}.` : `Prestavi ${NAME[m.piece]} na ${m.to}.`);
}
