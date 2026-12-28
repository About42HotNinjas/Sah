/** Tanek ovoj okoli Stockfisha v ločeni niti. Zahteve tečejo ena za drugo; nujne gredo naprej. */
let w, queue = [], cur = null, ready;
function start() {
  if (ready) return ready;
  ready = new Promise((ok, no) => {
    w = new Worker('engine/stockfish-19-lite-single.js');
    w.onerror = e => { ready = null; no(new Error('Stockfish se ni zagnal: ' + (e.message || ''))); };
    w.onmessage = ({ data }) => {
      const s = String(data);
      if (s.startsWith('uciok')) { w.postMessage('setoption name Hash value 32'); w.postMessage('isready'); }
      else if (s.startsWith('readyok')) ok();
      else if (cur && s.startsWith('info') && s.includes(' pv ')) {
        const m = s.match(/score (cp|mate) (-?\d+)/), pv = s.split(' pv ')[1].trim().split(' ');
        if (m && !/ (upper|lower)bound /.test(s)) cur.last = { cp: m[1] === 'mate' ? (+m[2] > 0 ? 3000 - +m[2] : -3000 - +m[2]) : +m[2], pv };
      } else if (cur && s.startsWith('bestmove')) {
        const c = cur; cur = null; c.ok(c.last ? { ...c.last, best: s.split(' ')[1] } : null); pump();
      }
    };
    w.postMessage('uci');
  });
  return ready;
}
function pump() {
  if (cur || !queue.length) return;
  cur = queue.shift();
  w.postMessage('position fen ' + cur.fen); w.postMessage('go nodes ' + cur.nodes);
}
/** Ocena z vidika strani na potezi: {cp, pv (uci), best}. */
export async function analyse(fen, nodes = 150000, urgent = false) {
  await start();
  return new Promise(ok => { const j = { fen, nodes, ok, last: null }; urgent ? queue.unshift(j) : queue.push(j); pump(); });
}
