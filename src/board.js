import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { analyse } from './engine.js';
import { S, save } from './store.js';
import { nameOf, family, variant, slo } from './data.js';
import { chance, evalNum, evalText, esc, sl } from './util.js';

const PROMO = [['q', 'Dama'], ['n', 'Skakač'], ['r', 'Trdnjava'], ['b', 'Lovec']];
/** Deska. onMove(potezaVChessJs) dobi šele dovoljeno potezo; deska ostane v novem položaju do set(). */
export function makeBoard(host, { fen, side = 'w', onMove, bar = false, path = null, quiet = false }) {
  host.innerHTML = '<div class="cg"></div>';
  let hints = [], best = [];
  const paint = () => cg.setAutoShapes([...best, ...hints]);
  const meter = bar ? evalBar(host, path, quiet, u => { best = u && el.offsetWidth ? [{ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: 'yellow' }] : []; paint(); }) : null;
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
    set(f, last) { chess = new Chess(f); api.last = last; hints = []; paint(); sync(last); },
    play(uciOrSan) {
      const m = /^[a-h][1-8][a-h][1-8]/.test(uciOrSan) ? chess.move({ from: uciOrSan.slice(0, 2), to: uciOrSan.slice(2, 4), promotion: uciOrSan[4] }) : chess.move(uciOrSan);
      hints = []; paint(); sync(m); return m;
    },
    arrow(uci, brush = 'green') { if (!el.offsetWidth) return; hints = uci ? [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }] : []; paint(); },
    mark(sq) { hints = [{ orig: sq, brush: 'blue' }]; paint(); },
    flip(s) { cg.set({ orientation: col(s) }); meter?.side(s); }, /** Med reševanjem Stockfish ne izda poteze. */
    quiet(q) { meter?.quiet(q); }, destroy() { meter?.stop(); cg.destroy(); },
  };
  meter?.side(side); sync(); return api;
}

/** Pod desko: ime otvoritve po odigranih potezah in najboljša poteza Stockfisha, ki jo dotik skrije.
 * Vrstica ob deski: Stockfishova ocena trenutnega položaja, beli del je delež belega. */
function evalBar(host, path, quiet, arrow) {
  host.classList.add('hasbar');
  const el = document.createElement('div'); el.className = 'evalbar'; el.innerHTML = '<i></i><b></b>'; el.setAttribute('role', 'img'); host.prepend(el);
  const info = document.createElement('div'); info.className = 'info'; info.innerHTML = '<p class="oname"></p><button class="sf"></button>'; host.after(info);
  const [name, sf] = info.children; let top = null, on = quiet ? false : null; // on: null velja nastavitev, sicer samo za to vajo
  const visible = () => on ?? S.best;
  const tell = () => {
    sf.setAttribute('aria-pressed', visible()); arrow(visible() && top ? top.uci : null);
    sf.innerHTML = !visible() ? 'Pokaži najboljšo potezo' : top ? `Stockfish: <b>${esc(sl(top.san))}</b> ${evalNum(top.cp)}` : top === null ? 'Stockfish računa …' : 'Konec igre';
  };
  sf.onclick = () => { if (on === null) { S.best = !S.best; save(); } else on = !on; tell(); };
  const title = () => { const o = path && nameOf(path()); name.innerHTML = o ? `<span>${esc(o[0])}</span> ${esc(slo(family(o)))}${variant(o) ? ', ' + esc(variant(o)) : ''}` : 'Začetni položaj'; };
  let now = '', timer;
  const put = cp => { el.firstChild.style.height = Math.max(3, Math.min(97, chance(cp))) + '%'; el.lastChild.textContent = evalNum(cp).replace(/^[+−]/, ''); el.classList.toggle('black', cp < 0); el.setAttribute('aria-label', `Stockfish: ${evalNum(cp)} ${evalText(cp)}`); el.classList.remove('wait'); };
  return {
    quiet(q) { on = q ? false : null; tell(); },
    side(s) { el.classList.toggle('flip', s === 'b'); },
    show(chess) {
      setTimeout(title); const fen = chess.fen(); if (fen === now) return; now = fen; clearTimeout(timer); top = chess.isGameOver() ? undefined : null; tell();
      if (chess.isCheckmate()) return put(chess.turn() === 'w' ? -3000 : 3000);
      if (chess.isGameOver()) return put(0);
      el.classList.add('wait');
      timer = setTimeout(async () => { const w = fen.split(' ')[1] === 'w' ? 1 : -1, r = await analyse(fen, 150000, false, 1, () => now === fen).catch(() => null); if (r && now === fen) { put(r.cp * w); top = { uci: r.pv[0], cp: r.cp * w, san: new Chess(fen).move({ from: r.pv[0].slice(0, 2), to: r.pv[0].slice(2, 4), promotion: r.pv[0][4] }).san }; tell(); } }, 200);
    },
    stop() { now = ''; clearTimeout(timer); },
  };
}
