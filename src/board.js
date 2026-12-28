import { Chessground } from 'chessground';
import { Chess } from 'chess.js';

const PROMO = [['q', 'Dama'], ['n', 'Skakač'], ['r', 'Trdnjava'], ['b', 'Lovec']];
/** Deska. onMove(potezaVChessJs) dobi šele dovoljeno potezo; deska ostane v novem položaju do set(). */
export function makeBoard(host, { fen, side = 'w', onMove }) {
  host.innerHTML = '<div class="cg"></div>';
  const el = host.firstChild, col = s => s === 'w' ? 'white' : 'black';
  let chess = new Chess(fen), free = null;
  const dests = () => { const d = new Map(); for (const m of chess.moves({ verbose: true })) d.set(m.from, [...(d.get(m.from) || []), m.to]); return d; };
  const can = () => free === 'both' || free === chess.turn();
  const cg = Chessground(el, {
    fen, orientation: col(side), coordinates: true, animation: { duration: 180 }, highlight: { lastMove: true, check: true },
    draggable: { showGhost: true }, premovable: { enabled: false }, drawable: { enabled: true, eraseOnClick: false },
    movable: { free: false, showDests: true, events: { after: go } },
  });
  async function go(from, to) {
    const opts = chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
    let promotion; if (opts.length > 1) promotion = await ask();
    const m = chess.move({ from, to, promotion }); sync(m); onMove?.(m);
  }
  function ask() {
    return new Promise(ok => {
      const d = document.createElement('div'); d.className = 'promo';
      d.innerHTML = PROMO.map(([p, n]) => `<button data-p="${p}">${n}</button>`).join('');
      d.onclick = e => { const p = e.target.dataset.p; if (p) { d.remove(); ok(p); } }; host.append(d);
    });
  }
  function sync(m) {
    cg.set({ fen: chess.fen(), turnColor: col(chess.turn()), check: chess.inCheck(), lastMove: m ? [m.from, m.to] : undefined,
      movable: { color: can() ? col(chess.turn()) : undefined, dests: can() ? dests() : new Map() } });
  }
  const api = {
    get chess() { return chess; },
    /** who: 'w' | 'b' | 'both' | null (kdo sme vleči) */
    allow(who) { free = who; sync(chess.history({ verbose: true }).at(-1) || api.last); },
    set(f, last) { chess = new Chess(f); api.last = last; cg.setAutoShapes([]); sync(last); },
    play(uciOrSan) {
      const m = /^[a-h][1-8][a-h][1-8]/.test(uciOrSan) ? chess.move({ from: uciOrSan.slice(0, 2), to: uciOrSan.slice(2, 4), promotion: uciOrSan[4] }) : chess.move(uciOrSan);
      cg.setAutoShapes([]); sync(m); return m;
    },
    arrow(uci, brush = 'green') { cg.setAutoShapes(uci ? [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }] : []); },
    mark(sq) { cg.setAutoShapes([{ orig: sq, brush: 'blue' }]); },
    flip(s) { cg.set({ orientation: col(s) }); }, destroy() { cg.destroy(); },
  };
  sync(); return api;
}
