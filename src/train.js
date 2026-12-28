import { Chess } from 'chess.js';
import { S, save, log } from './store.js';
import { lib, lessons, family, folder, variant, slo, nameOf, replies, lessonMoves } from './data.js';
import { frame, sheet, helpHtml, recommend, pager, free, FREE } from './exercise.js';
import { makeBoard } from './board.js';
import { analyse } from './engine.js';
import { describe } from './comment.js';
import { esc, sl, chance, line, numbered } from './util.js';

const START = new Chess().fen(), LENGTH = 8, FINE = 5, PLAYABLE = 8;
const wait = ms => new Promise(r => setTimeout(r, ms));
const any = a => a[Math.floor(Math.random() * a.length)];
const lessonsIn = f => lessons.filter(L => folder(L.opening.split(':')[0]) === f);
const recent = [];

/** Variante mape, ki se nadaljujejo iz odigranih potez. Vodene linije in poimenovane variante imajo enako težo. */
export function continuations(f, cur) {
  const fits = a => a.length > cur.length && cur.every((s, i) => s === a[i]);
  return [lessonsIn(f).flatMap(L => L.lines.map(l => l.moves.map(m => m[0]))).filter(fits),
    lib.o.filter(o => folder(family(o)) === f).map(o => o[2].split(' ')).filter(fits)];
}
/** Poteza velja, če je iz lekcije za to stran ali če izgubi le malo možnosti za zmago. */
export const verdict = (loss, own) => own || loss <= FINE ? 'good' : loss <= PLAYABLE ? 'ok' : 'bad';

/** Trening: nasprotnik izbere naključno varianto, uporabnik išče dobre poteze. */
export function train(host, { f, base, side, title, again }) {
  const ui = frame(host, { title, sub: `Treniraj: igraš ${side === 'w' ? 'belega' : 'črnega'}` });
  const missed = (S.miss ||= {})[f] ||= [];
  let cur = [...base], over = false, turn = 0, target = null, mine = 0, first = 0, tried = 0, level = 0, evals = new Map(), busy = true;
  let log0 = [], logged = false;
  const bd = makeBoard(ui.board, { fen: START, side, onMove: move, bar: true });
  const fen = () => bd.chess.fen();
  const evalAt = p => { if (!evals.has(p)) evals.set(p, analyse(p, 260000, true, 3, () => !over).catch(() => null).then(r => { if (!r) evals.delete(p); return r; })); return evals.get(p); };
  const san = (p, u) => new Chess(p).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san;
  const own = (p, s) => lessonMoves(p)[s]?.mine;
  const why = (p, s) => { const t = lessonMoves(p)[s]?.t, d = describe(p, s); return !t ? d : t.length < 30 && t !== d ? `${t} ${d}` : t; };
  const show = () => { const x = line(cur).at(-1); bd.set(x ? x.fen : START, x && { from: x.uci.slice(0, 2), to: x.uci.slice(2, 4) }); };
  const seen = k => { const x = line(cur.slice(0, k)).at(-1); return x ? [x.fen, { from: x.uci.slice(0, 2), to: x.uci.slice(2, 4) }] : [START]; };
  const page = pager(host, bd, { count: () => cur.length, ready: () => !busy || over, at: seen, live: () => { show(); bd.allow(over ? 'both' : side); },
    turn: k => k >= base.length && (k % 2 ? 'b' : 'w') === side ? side : null,
    text: k => `<p class="trail">${esc(numbered(cur, k)) || 'Začetni položaj'}</p>${k ? `<p><b>${esc(sl(cur[k - 1]))}</b> ${esc(why(seen(k - 1)[0], cur[k - 1]))}</p>` : ''}<p class="sub">${k >= base.length && (k % 2 ? 'b' : 'w') === side ? 'Preizkusi drugo potezo: povem ti, ali je prava, in nadaljuješ od tu. S puščico desno se vrneš.' : 'S puščico desno se vrneš naprej.'}</p>` });
  const idle = v => { busy = !v; page.paint(); };
  /** Poteza iz starejšega položaja: isto le prelista, druga zavrže nadaljevanje. */
  function rewind(k) { cur = cur.slice(0, k); log0 = log0.filter(x => x.n < k); mine = log0.length; first = log0.filter(x => x.ok).length; tried = level = 0; target = null; }
  /** Ime variante, ki jo igra nasprotnik; ko je ni, ime doseženega položaja. */
  function label() {
    const n = target && cur.every((s, i) => s === target[i]) ? nameOf(target) : nameOf(cur), o = n || nameOf(cur); if (!o) return;
    const own = variant(o); ui.title(own || slo(family(o))); ui.sub(`${own ? slo(family(o)) + ', ' : ''}igraš ${side === 'w' ? 'belega' : 'črnega'}`);
  }
  const trail = () => `<p class="trail">${esc(numbered(cur))}</p>`;

  function pick() {
    const back = missed.map(m => m.split(' ')).filter(m => m.length > cur.length && (m.length % 2 ? 'b' : 'w') === side && cur.every((s, i) => s === m[i]));
    if (back.length && Math.random() < .4) return any(back);
    let [a, b] = continuations(f, cur); const unseen = x => { const y = x.filter(l => !recent.includes(l.join(' '))); return y.length ? y : x; };
    a = unseen(a); b = unseen(b); const pool = a.length && b.length ? (Math.random() < .5 ? a : b) : a.length ? a : b;
    if (!pool.length) return null;
    const t = any(pool); recent.push(t.join(' ')); if (recent.length > 40) recent.shift(); return t;
  }
  /** Poteza nasprotnika: izbrana varianta, nato pogosti odgovori, nazadnje ena boljših potez motorja. */
  async function answer() {
    if (!target || target.length <= cur.length || !cur.every((s, i) => s === target[i])) target = pick();
    if (target) return target[cur.length];
    const r = replies(fen()).moves; let n = Math.random() * r.reduce((a, m) => a + m[1], 0);
    for (const [s, p] of r) if ((n -= p) <= 0) return s;
    const p = fen(), e = await evalAt(p); if (!e?.top.length) return null;
    return san(p, any(e.top.filter(t => chance(e.cp) - chance(t.cp) <= 6)).pv[0]);
  }
  async function next(html = '') {
    const id = ++turn; if (over) return;
    if (bd.chess.isGameOver() || mine >= LENGTH) return finish(html);
    if (bd.chess.turn() !== side) {
      bd.allow(null); idle(false); const [s] = await Promise.all([answer(), wait(550)]); if (over || id !== turn) return;
      if (!s) return finish(html);
      const p = fen(); bd.play(s); cur.push(s); label(); html += `<p>Nasprotnik: <b>${esc(sl(s))}</b> ${esc(why(p, s))}</p>`;
      if (bd.chess.isGameOver()) return finish(html);
    }
    tried = level = 0; if (!target || target.length <= cur.length || !cur.every((s, i) => s === target[i])) target = pick(); label(); ask(html); evalAt(fen()); bd.allow(side); idle(true);
  }
  function ask(html, cls = '') {
    ui.msg(`${trail()}${html}<p class="ask">Poišči dobro potezo.</p>`, cls);
    const help = async () => {
      const p = fen(), id = turn, e = await evalAt(p); if (over || id !== turn || p !== fen()) return;
      const s = bestAt(p, e); if (!s) return; level++; if (!tried) miss(p); tried++;
      const m = new Chess(p).move(s); if (level === 2) bd.mark(m.from); if (level > 2) bd.arrow(m.from + m.to);
      ui.msg(`${trail()}<p>Ideja: ${esc(why(p, s))}</p>${level > 2 ? `<p>Poteza: <b>${esc(sl(s))}</b></p>` : level === 2 ? '<p>Premakni označeno figuro.</p>' : ''}<p class="ask">Tvoja poteza.</p>`); buttons();
    };
    const buttons = () => { const L = lessonsIn(f).find(x => x.side === side); ui.acts([...(level < 3 ? [[['Namig', 'Kaj naj premaknem?', 'Pokaži potezo'][level], help]] : []), ...(L ? [['Pomoč', () => sheet(helpHtml(L))]] : []), ['Končaj', () => finish('')]]); };
    buttons();
  }
  /** Najprej poteza iz lekcije, ki še vodi po izbrani varianti, sicer najboljša po motorju. */
  function bestAt(p, e) {
    const k = lessonMoves(p), t = target && cur.every((s, i) => s === target[i]) && target[cur.length];
    if (t && k[t]?.mine) return t;
    return Object.keys(k).find(s => k[s].mine) || (e?.pv[0] ? san(p, e.pv[0]) : replies(p).moves[0]?.[0]);
  }
  function miss() { const k = cur.join(' '); if (!missed.includes(k)) { missed.push(k); if (missed.length > 20) missed.shift(); save(); } }
  async function move(m) {
    if (over && page.at === null) { show(); bd.allow('both'); return free.open([...cur, m.san], side); }
    if (page.at === null ? over || busy : busy && !over) return;
    if (page.at !== null) { const k = page.at; if (cur[k] === m.san) return page.go(k + 1); page.leave(); rewind(k); over = false; turn++; }
    idle(false); bd.allow(null); const p = m.before, id = turn;
    let v = 'good', best = null, reply = null;
    if (!own(p, m.san) && !bd.chess.isCheckmate()) {
      const slow = setTimeout(() => { if (!over && id === turn) ui.msg(`${trail()}<p>Preverjam <b>${esc(sl(m.san))}</b> …</p>`); }, 350);
      const e = await evalAt(p), hit = e?.top.find(t => san(p, t.pv[0]) === m.san);
      let cp = hit?.cp, r = null; if (e && !hit) { r = bd.chess.isGameOver() ? { cp: 0, pv: [] } : await evalAt(m.after); cp = r && -r.cp; }
      clearTimeout(slow); if (over || id !== turn) return;
      if (e && cp != null) { v = verdict(chance(e.cp) - chance(cp), false); reply = r?.pv[0] && san(m.after, r.pv[0]); }
      best = bestAt(p, e);
    }
    if (v === 'bad') {
      miss(); tried++;
      await wait(500); if (over) return; show(); bd.allow(side); idle(true);
      return ask(`<p><b>${esc(sl(m.san))}</b> tu ni dobro.${reply ? ` Nasprotnik odgovori <b>${esc(sl(reply))}</b>. ${esc(why(m.after, reply))}` : ''} Poskusi znova.</p>`, 'bad');
    }
    if (!tried) { first++; const i = missed.indexOf(cur.join(' ')); if (i >= 0) missed.splice(i, 1); }
    log0.push({ p, s: m.san, n: cur.length, ok: !tried }); mine++; cur.push(m.san); save();
    const other = best && best !== m.san;
    next(`<p><b>${esc(sl(m.san))}</b> ${v === 'ok' ? 'je igralno.' : other ? 'je tudi dobro.' : 'je prav.'} ${esc(why(p, m.san))}${other ? ` V tej postavitvi se igra tudi ${esc(sl(best))}.` : ''}</p>`);
  }
  /** Odigrana varianta in vodena linija dobita kljukico v mapi. */
  function markDone() {
    const d = S.done ||= {}, nm = nameOf(cur); if (nm && folder(family(nm)) === f) d['o/' + nm.i] = 1;
    for (const L of lessonsIn(f)) L.lines.forEach((l, i) => { const n = Math.min(l.moves.length, cur.length); if (n > base.length + 4 && (n === l.moves.length || mine >= LENGTH) && l.moves.slice(0, n).every((m, k) => m[0] === cur[k])) d[`${L.id}/${i}`] = 1; });
  }
  /** Na koncu: ime variante, njena ideja, pomen potez in načrt za naprej. */
  function ideas() {
    const nm = nameOf(cur), fam = nm && folder(family(nm)) === f ? family(nm) : Object.keys(lib.f).find(x => folder(x) === f), plan = lib.f[fam];
    let line0 = null, L = null, deep = base.length;
    for (const x of lessonsIn(f)) for (const l of x.lines) { let i = 0; while (i < cur.length && l.moves[i]?.[0] === cur[i]) i++; if (i > deep) { deep = i; line0 = l; L = x; } }
    const keyMoves = log0.map(x => ({ ...x, t: lessonMoves(x.p)[x.s]?.t || describe(x.p, x.s) })).filter(x => x.t.length > 24 && !x.t.startsWith('Prestavi'));
    return `<h3>Ideje te variante</h3>${nm ? `<p><b>${esc(slo(family(nm)))}</b>${variant(nm) ? ', ' + esc(variant(nm)) : ''}</p>` : ''}<p>${esc(line0?.goal || plan[1])}</p>
      ${keyMoves.length ? `<h3>Zakaj te poteze</h3><ul class="why">${keyMoves.slice(0, LENGTH).map(x => `<li><b>${Math.floor(x.n / 2) + 1}.${x.n % 2 ? '..' : ''} ${esc(sl(x.s))}</b> ${esc(x.t)}</li>`).join('')}</ul>` : ''}
      <h3>Kako naprej</h3><p>${esc(side === 'w' ? plan[2] : plan[3])}</p>${L?.side === side && L.plan.length ? `<details class="help"><summary><b>Več idej in pogoste napake</b></summary>${helpHtml(L)}</details>` : ''}`;
  }
  function finish(html) {
    if (over) return; over = true; turn++; bd.allow('both'); idle(true); label(); if (mine && !logged) { logged = true; log('line', first === mine); } if (mine > 3) markDone(); save();
    const all = mine && first === mine;
    ui.msg(`${trail()}${html}<p><b>${!mine ? 'Trening je končan.' : all ? 'Vse poteze si našel v prvem poskusu!' : `V prvem poskusu si našel ${first} od ${mine} potez.`}</b>${mine && !all ? ' Zgrešeni položaji se bodo v tem treningu vrnili.' : ''}</p>${FREE}${mine ? '<div class="rec"></div>' + ideas() : ''}`, all ? 'good' : ''); recommend(host.querySelector('.rec'), bd, side);
    ui.acts([['Nova varianta', again, true], ['Raziskuj sam', () => free.open(cur, side)]]);
  }
  show(); next();
  return () => { over = true; turn++; page.stop(); bd.destroy(); };
}
