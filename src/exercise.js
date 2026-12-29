import { Chess } from 'chess.js';
import { makeBoard } from './board.js';
import { analyse } from './engine.js';
import { describe } from './comment.js';
import { TYPES } from './games.js';
import { esc, sl, chance, numbered, evalNum } from './util.js';
import { slo, lib, lessonMoves } from './data.js';

export function sheet(html) {
  const d = document.createElement('dialog'); d.className = 'sheet'; d.innerHTML = `<div class="help">${html}</div><button class="primary">Nazaj na desko</button>`;
  d.querySelector('button').onclick = () => d.close(); d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const uciOf = m => m.from + m.to + (m.promotion || '');
const THEME = { fork: 'vilice', pin: 'vezava', skewer: 'nabodalo', discoveredAttack: 'odkriti napad', hangingPiece: 'nebranjena figura', trappedPiece: 'ujeta figura', deflection: 'odvračanje', attraction: 'privabljanje', backRankMate: 'mat na zadnji vrsti', sacrifice: 'žrtev', defensiveMove: 'obrambna poteza', quietMove: 'tiha poteza', intermezzo: 'vmesna poteza', promotion: 'promocija', advancedPawn: 'napredovani kmet', mateIn1: 'mat v 1', mateIn2: 'mat v 2', mateIn3: 'mat v 3', kingsideAttack: 'napad na kraljevem krilu', exposedKing: 'odprt kralj', rookEndgame: 'trdnjavska končnica', pawnEndgame: 'kmečka končnica', bishopEndgame: 'lovska končnica', knightEndgame: 'skakaška končnica', queenEndgame: 'damska končnica', capturingDefender: 'odstranitev branilca', clearance: 'sprostitev polja', xRayAttack: 'rentgenski napad', zugzwang: 'nujnica', equality: 'reševanje remija' };
export const themeName = t => THEME[t] || t;

export function frame(host, { title, sub }) {
  host.innerHTML = `<section class="ex"><div class="boardwrap"></div><div class="panel">
    <h2>${esc(title)}</h2><p class="sub">${esc(sub || '')}</p><div class="msg" aria-live="polite"></div><div class="acts"></div></div></section>`;
  const q = s => host.querySelector(s);
  return { board: q('.boardwrap'), title: t => q('h2').textContent = t, sub: t => q('.sub').textContent = t,
    msg: (html, cls = '') => { q('.msg').className = 'msg ' + cls; q('.msg').innerHTML = html; },
    acts: list => { q('.acts').innerHTML = ''; for (const [t, fn, primary] of list) { const b = document.createElement('button'); b.textContent = t; if (t === 'Naprej') { b.textContent = '›'; b.setAttribute('aria-label', t); b.classList.add('go'); } if (primary) b.classList.add('primary'); b.onclick = fn; q('.acts').append(b); } } };
}

/** Prosto raziskovanje po koncu vaje; odpre ga main.js, vaja pod njim ostane nedotaknjena. */
export const free = { open() {} };
export const FREE = '<p class="sub">Zdaj lahko prosto igraš naprej: nasprotnik odgovarja sam, Stockfish pa sproti računa.</p>';
/** Puščica nazaj vzame potezo nazaj na zadnji položaj, kjer je na potezi uporabnik; vaja od tam teče naprej. */
export function takeback(host, { count, own, ready, save, load, to }) {
  const el = document.createElement('div'); el.className = 'steps';
  el.innerHTML = '<button aria-label="Od začetka">«</button><button aria-label="Vzemi potezo nazaj">‹</button><button aria-label="Razveljavi vračanje">›</button>';
  const wrap = host.querySelector('.boardwrap'), box = document.createElement('div'); wrap.before(box); box.append(wrap, el, host.querySelector('.info'));
  let undone = []; const [first, back, redo] = el.children;
  const spots = () => { const a = []; for (let k = 0; k < count(); k++) if (own(k)) a.push(k); return a; };
  const paint = () => { const on = ready(), any = spots().length; first.disabled = back.disabled = !on || !any; redo.disabled = !on || !undone.length; };
  const go = k => { if (!ready() || k === undefined) return; undone.push(save()); to(k); paint(); };
  const again = () => { if (ready() && undone.length) { load(undone.pop()); paint(); } };
  first.onclick = () => go(spots()[0]); back.onclick = () => go(spots().at(-1)); redo.onclick = again;
  const keys = e => { if (e.target.matches?.('input,textarea') || !el.offsetParent) return; if (e.key === 'ArrowLeft') go(spots().at(-1)); else if (e.key === 'ArrowRight') again(); };
  addEventListener('keydown', keys); paint();
  return { paint, clear() { undone = []; paint(); }, stop() { removeEventListener('keydown', keys); } };
}

/** Uganka Lichess: prva poteza je nasprotnikova. done({ok, hint}) po kliku Naprej. */
export function puzzle(host, p, done, label = 'Uganka') {
  const [, fen, mv, rating, themes, op] = p, moves = mv.split(' ');
  const me = fen.split(' ')[1] === 'w' ? 'b' : 'w';
  const f = frame(host, { title: `${me === 'w' ? 'Beli' : 'Črni'} na potezi`, sub: `${label}, težavnost ${rating}` });
  let i = 0, failed = false, hint = false, busy = true, over = false;
  const bd = makeBoard(f.board, { fen, side: me, onMove: tried });
  const base = () => { const c = new Chess(fen); let l; for (let k = 0; k < i; k++) l = c.move({ from: moves[k].slice(0, 2), to: moves[k].slice(2, 4), promotion: moves[k][4] }); return [c.fen(), l]; };
  const acts = () => f.acts([['Namig', () => { hint = true; bd.mark(moves[i].slice(0, 2)); }], ['Pokaži rešitev', show]]);
  async function opp() { busy = true; bd.allow(null); await wait(380); if (over) return; bd.play(moves[i++]); bd.allow(me); busy = false; }
  async function tried(m) {
    if (busy || over) return;
    if (uciOf(m) === moves[i] || bd.chess.isCheckmate()) {
      i++; if (i >= moves.length || bd.chess.isCheckmate()) return finish();
      f.msg('Prava poteza. Nadaljuj.', 'good'); return opp();
    }
    failed = true; busy = true; bd.allow(null); f.msg(`<b>${esc(sl(m.san))}</b> ni prava poteza. Poglej šahe, jemanja in grožnje ter poskusi znova.`, 'bad');
    await wait(650); if (over) return; bd.set(...base()); bd.allow(me); busy = false;
  }
  async function show() { failed = true; over = true; bd.allow(null); f.acts([]); bd.set(...base()); while (i < moves.length) { await wait(650); if (!host.isConnected) return; bd.play(moves[i++]); } finish(); }
  function finish() {
    over = true; bd.allow(null);
    const t = themes.split(' ').map(themeName).join(', '), fam = op && Object.keys(lib.f).find(x => x.replace(/['’.,]/g, '').replace(/ /g, '_') === op);
    f.msg(`<b>${failed ? 'Ta se bo vrnila v ponavljanju.' : 'Rešeno!'}</b><br>Motiv: ${esc(t)}.${fam ? ` Iz otvoritve: ${esc(slo(fam))}.` : ''}`, failed ? 'bad' : 'good');
    f.acts([['Naprej', () => done({ ok: !failed, hint }), true]]);
  }
  f.msg('Poišči najboljšo potezo.'); acts(); opp();
  return () => { over = true; bd.destroy(); };
}

/** Napaka iz uporabnikove partije. Sprejme tudi druge poteze, če so po oceni motorja skoraj enako dobre. */
export function mistake(host, e, g, done, label = 'Iz tvoje partije') {
  const when = g ? new Date(g.t * 1000).toLocaleDateString('sl-SI') : '';
  const f = frame(host, { title: 'Kaj bi moral igrati?', sub: g ? `${label}: proti ${g.opp}, ${when}, ${e.mv}. poteza` : label });
  let failed = false, hint = false, over = false, busy = false;
  const bd = makeBoard(f.board, { fen: e.fen, side: e.side, onMove: tried }); bd.allow(e.side);
  const best = new Chess(e.fen).move({ from: e.best.slice(0, 2), to: e.best.slice(2, 4), promotion: e.best[4] });
  async function tried(m) {
    if (over || busy) return; busy = true; bd.allow(null);
    let good = uciOf(m) === e.best || bd.chess.isCheckmate();
    if (!good && m.san !== e.played) {
      f.msg('Preverjam tvojo potezo …');
      const r = await analyse(m.after, 200000, true).catch(() => null);
      if (over) return; if (!r) { f.msg(`Poteze <b>${esc(sl(m.san))}</b> zdaj ne morem oceniti. Poskusi najti drugo ali poglej rešitev.`); bd.set(e.fen); bd.allow(e.side); busy = false; return; }
      good = chance(e.before) - chance(-r.cp) <= 5;
    }
    if (good) return finish(m);
    failed = true; f.msg(m.san === e.played ? `<b>${esc(sl(m.san))}</b> si igral tudi v partiji. Kaj po tem naredi nasprotnik?` : `<b>${esc(sl(m.san))}</b> ni dovolj. Poskusi znova.`, 'bad');
    await wait(750); if (over) return; bd.set(e.fen); bd.allow(e.side); busy = false;
  }
  function finish(m) {
    over = true; bd.allow(null); if (!m) { bd.set(e.fen); bd.play(e.best); }
    const alt = m && uciOf(m) !== e.best;
    f.msg(`<b>${alt ? 'Tudi to je dobro.' : failed ? 'Zapomni si to potezo.' : 'Točno tako!'}</b>
      <p>Najboljše je <b>${esc(sl(best.san))}</b>. ${esc(describe(e.fen, best.san))}</p>
      ${e.pv?.length > 1 ? `<p>Nadaljevanje: ${esc(e.pv.map(sl).join(' '))}</p>` : ''}
      <p>V partiji si igral <b>${esc(sl(e.played))}</b>${e.reply ? ` in dovolil ${esc(sl(e.reply))}` : ''}. Možnost za zmago je padla za ${e.drop} odstotnih točk.</p>
      ${e.quick ? `<p class="note">Za to potezo si porabil ${e.spent} s, na uri pa si imel še ${Math.floor(e.left / 60)} min. Tu se je splačalo ustaviti.</p>` : ''}
      <p class="sub">${esc(TYPES[e.type])}</p>`, failed ? 'bad' : 'good');
    f.acts([['Naprej', () => done({ ok: !failed, hint }), true]]);
    if (g) { const a = document.createElement('a'); a.href = g.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Odpri partijo'; a.className = 'btn'; host.querySelector('.acts').append(a); }
  }
  f.msg(`Tu si v partiji zgrešil. ${e.side === 'w' ? 'Beli' : 'Črni'} je na potezi.`);
  f.acts([['Namig', () => { hint = true; bd.mark(e.best.slice(0, 2)); }], ['Pokaži rešitev', () => { failed = true; finish(null); }]]);
  return () => { over = true; bd.destroy(); };
}

/** Konec otvoritve: do tri priporočene naslednje poteze in najboljši odgovor nanje. Dotik pokaže puščico. */
export async function recommend(box, bd, side) {
  if (!box) return; const fen = bd.chess.fen(); if (bd.chess.isGameOver()) return box.remove();
  const mine = bd.chess.turn() === side, sign = bd.chess.turn() === 'w' ? 1 : -1;
  box.innerHTML = `<h3>Priporočeno nadaljevanje</h3><p class="sub">Računam …</p>`;
  const r = await analyse(fen, 300000, true, 3, () => box.isConnected).catch(() => null); if (!box.isConnected) return;
  if (!r) return void (box.lastChild.textContent = 'Stockfish zdaj ni na voljo.');
  const rows = r.top.filter(t => chance(r.cp) - chance(t.cp) <= 6).map(t => {
    const c = new Chess(fen), go = u => u && c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san, s = go(t.pv[0]), re = go(t.pv[1]);
    return `<li><button class="row" data-u="${t.pv[0]}"><b>${esc(sl(s))}</b> <i>${evalNum(t.cp * sign)}</i><span>${esc(lessonMoves(fen)[s]?.t || describe(fen, s))}${re ? ` ${mine ? 'Nato nasprotnik' : 'Ti odgovoriš'} ${esc(sl(re))}.` : ''}</span></button></li>`;
  });
  box.innerHTML = `<h3>${mine ? 'Priporočene naslednje poteze' : 'Na potezi je nasprotnik. Pričakuj'}</h3><ul class="best">${rows.join('')}</ul>`;
  box.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { bd.arrow(b.dataset.u); toBoard(); }); 
}
const toBoard = () => document.querySelector('.boardwrap')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
/** Linija otvoritve. mode: 'read' (razloži), 'guide' (vodi me), 'test' (preveri me). */
/** Pomoč lekcije: načrti, napake in odgovori na vprašanja. */
export function helpHtml(L) {
  const part = (t, a, cls = '') => a?.length ? `<h3>${t}</h3><dl class="${cls}">${a.map(([x, y]) => `<div><dt>${esc(x)}</dt><dd>${esc(y)}</dd></div>`).join('')}</dl>` : '';
  return part('Ideje in načrti', L.plan) + part('Česa ne delati', L.avoid, 'no') + part('Kaj če …', L.help);
}
export function opening(host, L, mode, done, daily = false) {
  const N = L.steps.length, note = k => L.notes?.[k] || describe(L.steps[k].before, L.steps[k].san);
  const f = frame(host, { title: L.title, sub: { read: 'Razlaga poteze za potezo', guide: `Vodi me: igraš ${L.side === 'w' ? 'belega' : 'črnega'}`, test: `Preveri me: igraš ${L.side === 'w' ? 'belega' : 'črnega'}` }[mode] });
  const sans = L.steps.map(s => s.san), start = L.steps[0].before; let i = 0, errs = 0, miss = 0, hint = false, over = false, go;
  const bd = makeBoard(f.board, { fen: start, side: L.side, onMove: m => mode === 'read' ? (go(N), free.open([...sans, m.san], L.side)) : tried(m), bar: true, path: () => sans.slice(0, i), quiet: daily });
  const hush = q => { if (daily) bd.quiet(q); };
  const last = k => k ? { from: L.steps[k - 1].uci.slice(0, 2), to: L.steps[k - 1].uci.slice(2, 4) } : undefined;
  const at = k => k ? L.steps[k - 1].fen : start;
  const trail = () => `<p class="trail">${esc(numbered(sans, i)) || 'Začetni položaj'}</p>`;
  if (mode === 'read') {
    go = k => {
      i = Math.max(0, Math.min(N, k)); bd.set(at(i), last(i));
      f.msg(`${trail()}<p>${i ? `<b>${esc(sl(sans[i - 1]))}</b> ${esc(note(i - 1))}` : `${L.goal ? esc(L.goal) + ' ' : ''}S puščico desno prebereš, čemu služi vsaka poteza.`}</p>${i === N ? FREE + '<div class="rec"></div>' : ''}`); if (i === N) { bd.allow('both'); recommend(host.querySelector('.rec'), bd, L.side); }
      f.acts([['Zdaj igraj sam', () => done({ ok: true, read: true }), i === N]]);
      first.disabled = prev.disabled = !i; next.disabled = end.disabled = i === N;
    };
    const el = document.createElement('div'), wrap = f.board, box = document.createElement('div'); el.className = 'steps'; wrap.before(box); box.append(wrap, el, host.querySelector('.info'));
    el.innerHTML = '<button aria-label="Na začetek">«</button><button aria-label="Prejšnja poteza">‹</button><button aria-label="Naslednja poteza">›</button><button aria-label="Na konec">»</button>';
    const [first, prev, next, end] = el.children; first.onclick = () => go(0); prev.onclick = () => go(i - 1); next.onclick = () => go(i + 1); end.onclick = () => go(N);
    const keys = e => { if (!el.offsetParent) return; if (e.key === 'ArrowLeft') go(i - 1); else if (e.key === 'ArrowRight') go(i + 1); }; addEventListener('keydown', keys);
    go(0); return () => { removeEventListener('keydown', keys); bd.destroy(); };
  }
  let busy = true;
  const resume = () => { over = i >= N; hush(!over); bd.set(at(i), last(i)); if (over) finish(); else next(); };
  const page = takeback(host, { count: () => i, own: k => L.steps[k]?.color === L.side, ready: () => !busy, save: () => i, load: k => { i = k; resume(); }, to: k => { i = k; resume(); } });
  const idle = v => { busy = !v; page.paint(); };
  const say = (t, c) => f.msg((mode === 'guide' || c ? trail() : '') + t, c);
  async function next(html = '') {
    if (over) return; if (i >= N) return finish();
    if (L.steps[i].color !== L.side) {
      idle(false); bd.allow(null); await wait(480); if (over) return;
      bd.play(sans[i]); const k = i++; if (i >= N) return finish(mode === 'guide' ? `<p><b>${esc(sl(sans[k]))}</b> ${esc(note(k))}</p>` : '');
      if (mode === 'guide') html += `<p>Nasprotnik: <b>${esc(sl(sans[k]))}</b> ${esc(note(k))}</p>`;
    }
    miss = 0; let level = 0, shown = false; const ask = html + '<p class="ask">Tvoja poteza.</p>'; say(ask); bd.allow(L.side); idle(true);
    const help = () => { // ideja, nato figura, nato poteza
      level++; hint = true; const own = note(i), auto = describe(L.steps[i].before, L.steps[i].san), idea = own.length < 30 && own !== auto ? `${own} ${auto}` : own;
      if (level === 2) bd.mark(L.steps[i].uci.slice(0, 2));
      say(`${ask}<p>Ideja: ${esc(idea)}</p>${level === 2 ? '<p>Premakni označeno figuro.</p>' : ''}`); show();
    };
    const right = () => { if (!shown) errs++; shown = hint = true; bd.arrow(L.steps[i].uci); say(`${ask}<p>Pravilno: <b>${esc(sl(sans[i]))}</b>. ${esc(note(i))}</p>`); };
    const show = () => f.acts([...(level < 2 ? [[['Namig', 'Kaj naj premaknem?'][level], help]] : []), ['Pravilno', right], ...(L.L?.plan?.length ? [['Pomoč', () => sheet(helpHtml(L.L))]] : [])]);
    show();
  }
  async function tried(m) {
    if (over) { bd.set(at(i), last(i)); bd.allow('both'); return free.open([...sans, m.san], L.side); }
    if (m.san === sans[i]) { page.clear(); const k = i++; return next(`<p>✓ <b>${esc(sl(sans[k]))}</b> je pravilno.${mode === 'guide' ? ' ' + esc(note(k)) : ''}</p>`); }
    errs++; miss++; bd.allow(null); idle(false);
    say(`<p><b>${esc(sl(m.san))}</b> ni poteza te linije.${mode === 'guide' || miss > 1 ? ` Namig: ${esc(note(i))}` : ''}</p>`, 'bad');
    await wait(700); if (over) return; bd.set(at(i), last(i)); bd.allow(L.side); idle(true); if (miss > 1) bd.arrow(L.steps[i].uci);
  }
  function finish(extra = '') {
    over = true; hush(false); bd.allow('both'); idle(true);
    f.msg(`${trail()}${extra}<p><b>${errs ? `Konec linije. Napačnih poskusov: ${errs}.` : 'Celo linijo si odigral brez napake!'}</b></p>${FREE}<div class="rec"></div>`, errs ? '' : 'good'); recommend(host.querySelector('.rec'), bd, L.side);
    f.acts([['Naprej', () => done({ ok: errs === 0 || (mode === 'guide' && errs < 3), hint: hint || errs > 0 }), true], ['Igraj naprej', () => free.open(sans, L.side)]]);
  }
  next(); return () => { over = true; page.stop(); bd.destroy(); };
}
