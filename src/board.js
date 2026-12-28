import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { analyse } from './engine.js';
import { chance, evalNum, evalText } from './util.js';

const PROMO = [['q', 'Dama'], ['n', 'Skakač'], ['r', 'Trdnjava'], ['b', 'Lovec']];
/** Deska. onMove(potezaVChessJs) dobi šele dovoljeno potezo; deska ostane v novem položaju do set(). */
export function makeBoard(host, { fen, side = 'w', onMove, bar = false }) {
  host.innerHTML = '<div class="cg"></div>';
  const meter = bar ? evalBar(host) : null;
  const el = host.querySelector('.cg'), col = s => s === 'w' ? 'white' : 'black';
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
    meter?.show(chess);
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
    arrow(uci, brush = 'green') { if (!el.offsetWidth) return; cg.setAutoShapes(uci ? [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }] : []); },
    mark(sq) { cg.setAutoShapes([{ orig: sq, brush: 'blue' }]); },
    flip(s) { cg.set({ orientation: col(s) }); meter?.side(s); }, destroy() { meter?.stop(); cg.destroy(); },
  };
  meter?.side(side); sync(); return api;
}

/** Vrstica ob deski: Stockfishova ocena trenutnega položaja, beli del je delež belega. */
function evalBar(host) {
  host.classList.add('hasbar');
  const el = document.createElement('div'); el.className = 'evalbar'; el.innerHTML = '<i></i><b></b>'; el.setAttribute('role', 'img'); host.prepend(el);
  let now = '', timer;
  const put = cp => { el.firstChild.style.height = Math.max(3, Math.min(97, chance(cp))) + '%'; el.lastChild.textContent = evalNum(cp).replace(/^[+−]/, ''); el.classList.toggle('black', cp < 0); el.setAttribute('aria-label', `Stockfish: ${evalNum(cp)} ${evalText(cp)}`); el.classList.remove('wait'); };
  return {
    side(s) { el.classList.toggle('flip', s === 'b'); },
    show(chess) {
      const fen = chess.fen(); if (fen === now) return; now = fen; clearTimeout(timer);
      if (chess.isCheckmate()) return put(chess.turn() === 'w' ? -3000 : 3000);
      if (chess.isGameOver()) return put(0);
      el.classList.add('wait');
      timer = setTimeout(async () => { const w = fen.split(' ')[1] === 'w' ? 1 : -1, r = await analyse(fen, 150000, false, 1, () => now === fen).catch(() => null); if (r && now === fen) put(r.cp * w); }, 200);
    },
    stop() { now = ''; clearTimeout(timer); },
  };
}
