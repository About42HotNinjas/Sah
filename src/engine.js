/** Tanek ovoj okoli Stockfisha v ločeni niti. Zahteve tečejo ena za drugo; nujne gredo naprej. */
let w, queue = [], cur = null, ready, dog, multi = 1;
const LIMIT = 40000, cache = new Map();
const cached = j => { const r = cache.get(j.fen); return r && r.nodes >= j.nodes && r.lines >= j.multi ? r.value : null; };
/** Če motor obstane, ga zaženemo znova in isto zahtevo poskusimo še enkrat. */
function revive() {
  const c = cur; cur = null; w?.terminate(); ready = null;
  if (c) { if (c.again) c.no(new Error('Stockfish se ne odziva.')); else { c.again = true; c.last = null; queue.unshift(c); } }
  start().then(pump, e => { queue.splice(0).forEach(j => j.no(e)); });
}
function start() {
  if (ready) return ready;
  ready = new Promise((ok, no) => {
    w = new Worker('engine/stockfish-19-lite-single.js'); multi = 1;
    const slow = setTimeout(() => { w.terminate(); ready = null; no(new Error('Stockfish se ni zagnal.')); }, LIMIT);
    w.onerror = e => { clearTimeout(slow); if (cur) return revive(); ready = null; no(new Error('Stockfish se ni zagnal: ' + (e.message || ''))); };
    w.onmessage = ({ data }) => {
      const s = String(data);
      if (s.startsWith('uciok')) { w.postMessage('setoption name Hash value 32'); w.postMessage('isready'); }
      else if (s.startsWith('readyok')) { clearTimeout(slow); ok(); }
      else if (cur && s.startsWith('info') && s.includes(' pv ')) {
        const m = s.match(/score (cp|mate) (-?\d+)/), pv = s.split(' pv ')[1].trim().split(' '), k = +(s.match(/ multipv (\d+)/)?.[1] || 1);
        if (m && !/ (upper|lower)bound /.test(s)) {
          const r = { cp: m[1] === 'mate' ? (+m[2] > 0 ? 3000 - +m[2] : -3000 - +m[2]) : +m[2], pv };
          cur.top[k - 1] = r; if (k === 1) cur.last = r;
        }
      } else if (cur && s.startsWith('bestmove')) {
        clearTimeout(dog); const c = cur, value = c.last ? { ...c.last, best: s.split(' ')[1], top: c.top.filter(Boolean) } : null; cur = null;
        if (value) { cache.delete(c.fen); cache.set(c.fen, { value, nodes: c.nodes, lines: c.multi }); if (cache.size > 400) cache.delete(cache.keys().next().value); }
        c.ok(value); pump();
      }
    };
    w.postMessage('uci');
  });
  return ready;
}
function pump() {
  if (cur) return;
  for (; queue.length; queue.shift()) { const j = queue[0], hit = cached(j); if (hit) j.ok(hit); else if (j.alive && !j.alive()) j.ok(null); else break; }
  if (!queue.length) return;
  cur = queue.shift(); cur.top = []; clearTimeout(dog); dog = setTimeout(revive, LIMIT);
  if (cur.multi !== multi) w.postMessage('setoption name MultiPV value ' + (multi = cur.multi));
  w.postMessage('position fen ' + cur.fen); w.postMessage('go nodes ' + cur.nodes);
}
/** Ocena z vidika strani na potezi: {cp, pv (uci), best, top}. Zahteva, ki po alive() ni več potrebna, vrne null. */
export async function analyse(fen, nodes = 150000, urgent = false, lines = 1, alive = null) {
  await start();
  return new Promise((ok, no) => { const j = { fen, nodes, ok, no, alive, multi: lines, top: [], last: null }; urgent ? queue.unshift(j) : queue.push(j); pump(); });
}
