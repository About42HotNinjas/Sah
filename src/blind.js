// Zasloni za vadbo predstavljanja: barve polj, iskanje polj, poslušanje potez in igra miže.
import { Chess } from 'chess.js';
import { S, save, log } from './store.js';
import { lib, lessons } from './data.js';
import { frame, free } from './exercise.js';
import { analyse } from './engine.js';
import { speak, talks, hush, voiceKind } from './voice.js';
import { SQUARES, isDark, whyColor, spoken as spell, say, write, PIECE, PLIES, OPEN, shuffle, trace, questions } from './mind.js';
import { esc, sl, numbered, chance } from './util.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const LONG = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const sec = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
/** Preprosta deska za dotik polj; figure so lahko vidne, zakrite z žetoni ali skrite. */
function grid(host, { side = 'w', coords = true, onTap } = {}) {
  const list = side === 'w' ? SQUARES : [...SQUARES].reverse();
  host.innerHTML = `<div class="gb">${list.map((s, i) => `<button class="${isDark(s) ? 'd' : 'l'}" data-s="${s}" aria-label="${coords ? s : 'polje'}">${coords && i % 8 === 0 ? `<em class="rk">${s[1]}</em>` : ''}${coords && i > 55 ? `<em class="fl">${s[0]}</em>` : ''}<span></span></button>`).join('')}</div>`;
  const at = s => host.querySelector(`[data-s=${s}]`);
  host.firstChild.onclick = e => { const b = e.target.closest('[data-s]'); if (b) onTap?.(b.dataset.s); };
  return {
    /** show(barva, vrsta): 'full' | 'dot' | '' */
    put(chess, show = () => 'full') { for (const s of SQUARES) { const p = chess?.get(s), k = p && show(p.color); at(s).lastChild.innerHTML = !k ? '' : k === 'dot' ? `<i class="dot ${p.color}"></i>` : `<span class="cg-wrap"><piece class="${LONG[p.type]} ${p.color === 'w' ? 'white' : 'black'}"></piece></span>`; } },
    mark(s, cls) { at(s).classList.add(cls); }, clear() { host.querySelectorAll('.gb>button').forEach(b => b.classList.remove('ok1', 'no1', 'sel')); },
  };
}
const track = (k, max) => { const m = ((S.mind ||= {})[k] ||= { lvl: 1, run: 0, n: 0 }); m.lvl = Math.min(max, Math.max(1, m.lvl)); return m; };
/** need: koliko uspehov zapored odpre naslednjo stopnjo. Dva neuspeha zapored stopnjo znižata. */
function result(k, max, ok, need) {
  const t = track(k, max), was = t.lvl; t.n++; t.run = ok ? Math.max(0, t.run) + 1 : Math.min(0, t.run) - 1;
  if (t.run >= need && t.lvl < max) { t.lvl++; t.run = 0; } else if (t.run <= -2 && t.lvl > 1) { t.lvl--; t.run = 0; }
  if (ok) t.top = Math.max(t.top || 0, was); log('mind', ok); save();
  return t.lvl > was ? ` Naslednjič: stopnja ${t.lvl}.` : t.lvl < was ? ` Naslednjič korak lažje, stopnja ${t.lvl}.` : '';
}
/** Izbira stopnje s puščicama. */
function stepper(host, k, max, name, redo) {
  const t = track(k, max), el = document.createElement('div'); el.className = 'lvl';
  el.innerHTML = `<button aria-label="Lažje" ${t.lvl < 2 ? 'disabled' : ''}>‹</button><span>Stopnja ${t.lvl}/${max}: ${esc(name(t.lvl))}</span><button aria-label="Težje" ${t.lvl >= max ? 'disabled' : ''}>›</button>`;
  const set = d => { t.lvl += d; t.run = 0; save(); redo(); };
  el.firstChild.onclick = () => set(-1); el.lastChild.onclick = () => set(1); host.querySelector('.panel').append(el);
}

const METHOD = `<ol><li><b>Sidro:</b> a1 je temno. Spodaj desno (h1) je vedno svetlo.</li><li><b>Pravilo:</b> črke a, c, e, g so lihe, b, d, f, h so sode. Če sta črka in številka <b>enaki vrsti</b> (obe lihi ali obe sodi), je polje <b>temno</b>. Če sta različni, je <b>svetlo</b>.</li><li><b>Primer:</b> f6 je soda in soda, torej temno. e4 je liha in soda, torej svetlo.</li><li><b>Preveri s figuro:</b> skakač z vsako potezo zamenja barvo, lovec je ne zamenja nikoli.</li></ol>`;
const ROUND = 10;
const COLORS = ['polja a1 do d4', 'cela deska', 'cela deska, do 3 s na polje', 'ali sta polji iste barve'];
/** 1. Svetlo ali temno? */
export function colors(host, done, daily) {
  let alive = true, i = 0, good = 0, total = 0, t0;
  const t = track('colors', COLORS.length), lvl = t.lvl, f = frame(host, { title: lvl === 4 ? 'Iste barve?' : 'Svetlo ali temno?', sub: '' });
  const pool = shuffle(SQUARES.filter(s => lvl > 1 || (s[0] < 'e' && s[1] < '5'))), again = () => { stop(); inner = colors(host, done, daily); }; let inner;
  if (!t.n) f.board.insertAdjacentHTML('beforebegin', `<details class="note" open><summary><b>Metoda v štirih korakih</b></summary>${METHOD}</details>`);
  const big = s => { f.board.className = 'boardwrap bigq'; f.board.textContent = s; };
  function next() {
    if (!alive) return; if (i >= ROUND) return end();
    f.sub(`${i + 1} od ${ROUND}`); const a = pool[i], b = pool[i + ROUND] || pool[0], two = lvl === 4;
    big(two ? `${a} in ${b}` : a); f.msg(two ? 'Sta polji iste barve?' : 'Kakšne barve je polje? Poskusi brez deske.'); t0 = performance.now();
    speak(two ? `${spell(a)} in ${spell(b)}` : spell(a));
    const right = two ? isDark(a) === isDark(b) : isDark(a), ans = v => {
      const ms = performance.now() - t0; host.querySelector('details.note')?.removeAttribute('open'); total += Math.min(ms, 15000); i++;
      if (v === right) { good++; f.acts([]); f.msg('<b>Prav.</b>', 'good'); return setTimeout(next, 450); }
      f.board.className = 'boardwrap small'; const g = grid(f.board); g.mark(a, 'sel'); if (two) g.mark(b, 'sel');
      f.msg(`<b>${two ? (right ? 'Isti barvi.' : 'Različni barvi.') : `${a} je ${right ? 'temno' : 'svetlo'}.`}</b><br>${[a, ...(two ? [b] : [])].map(whyColor).join('<br>')}`, 'bad');
      f.acts([['Naprej', next, true]]);
    };
    f.acts(two ? [['Isti', () => ans(true)], ['Različni', () => ans(false)]] : [['Svetlo', () => ans(false)], ['Temno', () => ans(true)]]);
  }
  function end() {
    const avg = total / ROUND, ok = good >= 9 && (lvl !== 3 || avg <= 3000); if (good >= 9) t.best = Math.min(t.best || 1e9, avg);
    f.board.className = 'boardwrap bigq'; f.board.textContent = `${good}/${ROUND}`; f.sub('Konec kroga');
    f.msg(`<b>${ok ? 'Opravljeno.' : good >= 9 ? 'Vse znaš, zdaj še hitreje.' : 'Za naslednjo stopnjo potrebuješ 9 od 10.'}</b><br>Povprečno ${sec(avg)} na polje.${result('colors', COLORS.length, ok, 1)}`, ok ? 'good' : '');
    f.acts([['Še enkrat', again], ['Naprej', () => done({ ok }), true]]);
  }
  if (!daily) stepper(host, 'colors', COLORS.length, l => COLORS[l - 1], again);
  const stop = () => { alive = false; inner?.(); hush(); };
  next(); return stop;
}
const FIND = ['s črkami in številkami ob robu', 'brez oznak', 'brez oznak, s strani črnega'];
/** 2. Poišči izgovorjeno polje. */
export function squares(host, done, daily) {
  let alive = true, i = 0, good = 0, total = 0, t0, busy = true, inner, a;
  const lvl = track('squares', FIND.length).lvl, f = frame(host, { title: 'Poišči polje', sub: '' }), pool = shuffle(SQUARES), again = () => { stop(); inner = squares(host, done, daily); };
  f.board.classList.add('tap');
  const g = grid(f.board, { side: lvl === 3 ? 'b' : 'w', coords: lvl === 1, onTap: tap });
  const ask = () => { f.msg(S.ear && talks() ? 'Poslušaj in tapni polje.' : `Tapni <b class="sq">${a}</b>`); f.acts(talks() ? [['Ponovi', () => speak(spell(a))]] : []); speak(spell(a)); };
  function next() { if (!alive) return; if (i >= ROUND) return end(); g.clear(); a = pool[i]; f.sub(`${i + 1} od ${ROUND}`); ask(); t0 = performance.now(); busy = false; }
  function tap(s) {
    if (busy) return; busy = true; total += Math.min(performance.now() - t0, 15000); i++; g.mark(a, 'ok1');
    if (s === a) { good++; f.msg(`<b>${a}</b>, prav.`, 'good'); return setTimeout(next, 450); }
    g.mark(s, 'no1'); f.msg(`Tapnil si <b>${s}</b>. Polje <b>${a}</b> je označeno.`, 'bad'); f.acts([['Naprej', next, true]]);
  }
  function end() {
    const ok = good >= 9; f.sub('Konec kroga');
    f.msg(`<b>${good} od ${ROUND}</b>, povprečno ${sec(total / ROUND)}.${result('squares', FIND.length, ok, 1)}`, ok ? 'good' : ''); f.acts([['Še enkrat', again], ['Naprej', () => done({ ok }), true]]);
  }
  if (!daily) stepper(host, 'squares', FIND.length, l => FIND[l - 1], again);
  const stop = () => { alive = false; inner?.(); hush(); };
  next(); return stop;
}
const followName = l => `${PLIES[l - 1]} ${PLIES[l - 1] < 3 ? 'potezi' : PLIES[l - 1] < 5 ? 'poteze' : 'potez'}, ${l < OPEN ? 'začetni položaj je viden' : 'prazna deska'}`;
/** 3. Poslušaj poteze, predstavljaj si položaj in odgovori. */
export function follow(host, done, daily) {
  let alive = true, turn = 0, inner; const lvl = track('follow', PLIES.length).lvl, n = PLIES[lvl - 1], start = new Chess();
  const all = [...lib.o.map(o => o[2].split(' ')), ...lessons.flatMap(L => L.lines.map(l => l.moves.map(m => m[0])))].filter(a => a.length >= n);
  const sans = all[Math.floor(Math.random() * all.length)].slice(0, n), { moves, chess } = trace(sans), qs = questions(sans);
  const f = frame(host, { title: 'Poslušaj poteze', sub: `${n} ${n < 3 ? 'potezi' : n < 5 ? 'poteze' : 'potez'}, beli začne` }), again = () => { stop(); inner = follow(host, done, daily); };
  f.board.classList.add('tap'); let onTap = null; const g = grid(f.board, { onTap: s => onTap?.(s) });
  if (lvl < OPEN) g.put(start);
  const label = k => `${Math.floor(k / 2) + 1}.${k % 2 ? ' …' : ''} ${sl(sans[k])}`;
  async function tell() {
    const id = ++turn, ok = () => alive && id === turn; onTap = null;
    f.acts([['Ponovi od začetka', tell], ['Vem, vprašaj', () => { turn++; hush(); quiz(0); }, true]]);
    for (let k = 0; k < n; k++) {
      f.msg(S.ear && talks() ? `<b class="sq">${k + 1}/${n}</b> Poslušaj …` : `<b class="sq">${esc(label(k))}</b><br>${esc(write(moves[k]))}`);
      const t = performance.now(), heard = await speak(say(moves[k])); if (!ok()) return;
      await wait(heard ? 900 : Math.max(0, 2300 - (performance.now() - t))); if (!ok()) return;
    }
    f.msg(`${lvl < OPEN ? 'Deska še vedno kaže začetni položaj. ' : ''}V mislih odigraj poteze. Ko vidiš položaj, nadaljuj.`);
  }
  let good = 0;
  function quiz(k) {
    if (!alive) return; if (k >= qs.length) return end();
    const q = qs[k]; g.clear(); f.title(q.text); f.sub(`Vprašanje ${k + 1} od ${qs.length}`);
    const judge = (ok, s) => {
      onTap = null; if (ok) good++; g.mark(q.at, 'ok1'); if (!ok && s) g.mark(s, 'no1');
      f.msg(q.k === 'where' ? (ok ? `<b>Prav, na ${q.at}.</b>` : `<b>Na ${q.at}.</b> Tapnil si ${s}.`) : (ok ? '<b>Prav.</b>' : `<b>Ne, na ${q.at} je ${esc(q.right)}.</b>`), ok ? 'good' : 'bad'); f.acts([['Naprej', () => quiz(k + 1), true]]);
    };
    if (q.k === 'where') { f.msg('Tapni polje na deski.'); f.acts([]); onTap = s => judge(s === q.at, s); }
    else { f.msg('Izberi odgovor.'); f.acts(q.options.map(o => [o, () => judge(o === q.right)])); }
  }
  function end() {
    const ok = good === qs.length, r = new Chess(); let k = n; g.clear(); g.put(chess); f.title('Tak je položaj'); f.sub(numbered(sans));
    f.msg(`<b>${good} od ${qs.length}</b>.${result('follow', PLIES.length, ok, 2)} S puščicama preveri, kje si izgubil sled.`, ok ? 'good' : '');
    const el = document.createElement('div'); el.className = 'steps'; el.innerHTML = '<button aria-label="Na začetek">«</button><button aria-label="Prejšnja poteza">‹</button><button aria-label="Naslednja poteza">›</button><button aria-label="Na konec">»</button>'; f.board.after(el);
    const to = x => { k = Math.max(0, Math.min(n, x)); r.reset(); sans.slice(0, k).forEach(s => r.move(s)); g.clear(); g.put(r); if (k) { g.mark(moves[k - 1].from, 'sel'); g.mark(moves[k - 1].to, 'sel'); } };
    [() => to(0), () => to(k - 1), () => to(k + 1), () => to(n)].forEach((fn, j) => el.children[j].onclick = fn);
    f.acts([['Nova', again], ['Naprej', () => done({ ok }), true]]);
  }
  if (!daily) stepper(host, 'follow', PLIES.length, followName, again);
  const stop = () => { alive = false; inner?.(); hush(); };
  tell(); return stop;
}

const SEE = [['Žetoni', 'Vidiš, kje so figure, ne pa katere so.'], ['Samo moje', 'Nasprotnikovih figur ne vidiš.'], ['Prazna deska', 'Vse figure imaš samo v glavi.']];
const FOE = [['Lahek', 14, .22], ['Srednji', 6, .05], ['Močan', 1.5, 0]];
/** Nasprotnikova poteza: med Stockfishovimi predlogi izbira toliko ohlapneje, kolikor lažji je. */
async function answer(c, foe, alive) {
  const [, T, slip] = FOE[foe], legal = c.moves({ verbose: true }); if (Math.random() < slip) return legal[Math.floor(Math.random() * legal.length)];
  const r = await analyse(c.fen(), 60000, true, 5, alive); if (!r) return null;
  const top = r.top.length ? r.top : [r], w = top.map(t => Math.exp(-(chance(r.cp) - chance(t.cp)) / T)); let x = Math.random() * w.reduce((a, b) => a + b, 0), k = 0;
  while (k < w.length - 1 && (x -= w[k]) > 0) k++; const u = top[k].pv[0];
  return legal.find(m => m.from + m.to + (m.promotion || '') === u);
}
/** 4. Igra miže. Nedokončana partija počaka v S.mind.game. */
export function blindGame(host, back) {
  const M = S.mind ||= {}, o = M.opt ||= { see: 0, foe: 0, side: 'w' }; let alive = true;
  const stop = () => { alive = false; hush(); };
  if (!M.game) { setup(); return stop; }
  play(); return stop;
  function setup() {
    const seg = (k, list, cur) => `<div class="seg" role="group">${list.map(([v, t]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
    host.innerHTML = `<section class="ex"><div class="panel"><h2>Igra miže</h2><p class="sub">Nasprotnik potezo pove, ti tapneš začetno in končno polje. Če izgubiš sled, pokukaj.</p>
      <h3>Kaj vidiš</h3>${seg('see', SEE.map((x, i) => [i, x[0]]), o.see)}<p class="sub">${SEE[o.see][1]}</p><h3>Nasprotnik</h3>${seg('foe', FOE.map((x, i) => [i, x[0]]), o.foe)}<h3>Igram</h3>${seg('side', [['w', 'Belega'], ['b', 'Črnega']], o.side)}<button class="primary wide" id="go">Začni partijo</button></div></section>`;
    host.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { o[b.dataset.k] = b.dataset.k === 'side' ? b.dataset.v : +b.dataset.v; save(); setup(); });
    host.querySelector('#go').onclick = () => { M.game = { ...o, sans: [], peeks: 0, bad: 0 }; save(); play(); };
  }
  function play() {
    const G = M.game, c = new Chess(); G.sans.forEach(s => c.move(s));
    const f = frame(host, { title: 'Igra miže', sub: `${SEE[G.see][0]}, nasprotnik: ${FOE[G.foe][0].toLowerCase()}` }); let sel = null, busy = false, peek = 0, over = false;
    f.board.classList.add('tap'); const g = grid(f.board, { side: G.side, onTap: tap });
    const show = k => k === G.side ? (G.see === 0 ? 'dot' : G.see === 1 ? 'full' : '') : G.see === 0 ? 'dot' : '';
    const draw = () => { g.clear(); g.put(c, show); if (sel) g.mark(sel, 'sel'); };
    const log1 = document.createElement('div'); host.querySelector('.panel').append(log1);
    const list = () => { const open = log1.querySelector('details')?.open; log1.innerHTML = `<details ${open ? 'open' : ''}><summary><b>Zapis potez</b></summary><p class="trail">${esc(numbered(G.sans)) || 'Še ni potez.'}</p></details>`; };
    const mine = () => c.turn() === G.side;
    const acts = () => f.acts([['Pokukaj', look], ['Ponovi', () => { const m = c.history({ verbose: true }).at(-1); if (m) speak(say(m)); tell(); }], ['Vzemi nazaj', undo], ['Končaj', finish]]);
    function tell(extra = '') {
      const m = c.history({ verbose: true }).at(-1); const his = m && m.color !== G.side;
      f.msg(`${extra ? `<p>${extra}</p>` : ''}${his ? (S.ear && talks() ? '<p>Nasprotnik je povedal potezo. Tapni Ponovi, če je nisi slišal.</p>' : `<p>Nasprotnik: <b class="sq">${esc(sl(m.san))}</b> ${esc(write(m))}</p>`) : ''}<p>${mine() ? 'Ti si na potezi.' : 'Nasprotnik razmišlja …'}</p>`, extra ? 'bad' : '');
    }
    function look() { if (over) return; const id = ++peek; G.peeks++; save(); g.put(c); setTimeout(() => { if (alive && id === peek && !over) draw(); }, 3000); }
    function undo() { if (busy || !mine() || G.sans.length < 2) return; c.undo(); c.undo(); G.sans.splice(-2); sel = null; save(); list(); draw(); tell(); }
    function tap(s) {
      if (busy || over || !mine()) return;
      const own = c.get(s)?.color === G.side;
      if (!sel || s === sel) { sel = sel ? null : s; draw(); if (sel) f.msg(`<b class="sq">${s}</b> Zdaj tapni končno polje.`); else tell(); return; }
      const ms = c.moves({ square: sel, verbose: true }).filter(m => m.to === s);
      if (!ms.length) { const a = sel, p = c.get(a); G.bad++; save(); sel = null; draw(); return tell(!p || p.color !== G.side ? `Na ${a} ni tvoje figure.` : `Poteza z ${a} na ${s} ni mogoča${own ? ', tam stoji tvoja figura' : c.inCheck() ? ', v šahu si' : ''}.`); }
      if (ms.length > 1) { f.msg('V katero figuro promoviraš?'); return f.acts(ms.map(m => [PIECE[m.promotion], () => { acts(); move(m); }])); }
      move(ms[0]);
    }
    function move(m) { sel = null; c.move(m.san); G.sans.push(m.san); save(); list(); draw(); reply(); }
    async function reply() {
      if (c.isGameOver()) return finish(); tell(); if (mine()) return; busy = true;
      let m; try { [m] = await Promise.all([answer(c, G.foe, () => alive), wait(500)]); } catch { m = null; }
      if (!alive || over) return; busy = false;
      if (!m) { f.msg('Nasprotnik se ne odziva.', 'bad'); return f.acts([['Poskusi znova', () => { acts(); reply(); }], ['Končaj', finish]]); }
      c.move(m.san); G.sans.push(m.san); save(); list(); draw(); tell(); speak(say(c.history({ verbose: true }).at(-1))); if (c.isGameOver()) finish();
    }
    function finish() {
      if (over) return; over = true; const n = Math.ceil(G.sans.length / 2); M.game = null;
      if (n >= 5) { M.games = (M.games || 0) + 1; log('mind', true); } save(); g.clear(); g.put(c);
      f.title(c.isCheckmate() ? (c.turn() === G.side ? 'Mat, izgubil si' : 'Mat, zmagal si!') : c.isGameOver() ? 'Remi' : 'Partija je končana'); f.sub('Tak je položaj na deski.');
      f.msg(`Odigral si ${n} ${n % 100 === 1 ? 'potezo' : n % 100 === 2 ? 'potezi' : n % 100 === 3 || n % 100 === 4 ? 'poteze' : 'potez'} miže. Pokukal si ${G.peeks}-krat, neveljavnih poskusov je bilo ${G.bad}.`);
      f.acts([['Preglej s Stockfishem', () => free.open(G.sans, G.side)], ['Nova partija', () => setup()], ['Naprej', back, true]]);
    }
    acts(); list(); draw(); reply();
  }
}

export const DRILLS = { colors: ['Barve polj', 'Svetlo ali temno, brez deske', colors, COLORS.length], squares: ['Poišči polje', 'Slišiš polje, tapneš ga na deski', squares, FIND.length], follow: ['Poslušaj poteze', 'Slediš partiji, ne da bi jo videl', follow, PLIES.length] };
/** Vaje za dnevno vadbo: poslušanje vsak dan, kadar sta vsaj dve, in osnova, ki še ni osvojena. */
export function dailyDrills(n, day = Math.floor(Date.now() / 864e5)) {
  const base = ['colors', 'squares'].filter(k => (S.mind?.[k]?.top || 0) < DRILLS[k][3]), cycle = [...base, 'follow'];
  return n === 1 ? [cycle[day % cycle.length]] : [...(base.length ? [base[day % base.length]] : []), ...Array(n).fill('follow')].slice(0, n);
}
export function mindHome(host) {
  const line = k => { const t = S.mind?.[k], [n, d, , max] = DRILLS[k]; return `<li><a href="#mize/${k}"><b>${n}</b><span>${d}. Stopnja ${t?.lvl || 1}/${max}${t?.best ? `, najhitreje ${sec(t.best)}` : ''}</span></a></li>`; };
  host.innerHTML = `<a class="back" href="#danes">Danes</a><h1>Šahovnica v glavi</h1><p>Vadi po vrsti od zgoraj navzdol, nekaj minut na dan.</p>
    <ul class="cards">${Object.keys(DRILLS).map(line).join('')}<li><a href="#mize/igra"><b>Igra miže</b><span>${S.mind?.game ? 'Nadaljuj začeto partijo' : 'Partija proti Stockfishu s skritimi figurami'}</span></a></li></ul>
    <details class="help"><summary><b>Kako ločiš svetla in temna polja</b></summary>${METHOD}</details>
    <details class="help"><summary><b>Kako slediš potezam</b></summary><ol><li>Ob vsaki potezi si zamisli, kako figura zapusti staro polje in pristane na novem.</li><li>Ne glej cele deske naenkrat. Zapomni si samo, kaj se je spremenilo glede na začetni položaj.</li><li>Vsakih nekaj potez v mislih preglej: kje so kralja, kateri kmetje so se premaknili, katere figure manjkajo.</li></ol></details>
    <div id="vo"></div>`;
  const box = host.querySelector('#vo'), draw = () => {
    const k = voiceKind();
    box.innerHTML = `<h2>Glas</h2><p class="sub">${k === 'sl' ? 'Poteze bere slovenski glas tvoje naprave.' : k ? 'Slovenskega glasu na napravi nisem našel, zato bere soroden.' : 'Na napravi nisem našel primernega glasu, zato se poteze samo izpišejo. Poglej v nastavitve telefona pod »Pretvorba besedila v govor«.'}</p>
      ${k ? `<label class="check"><input type="checkbox" id="v1" ${S.mute ? '' : 'checked'}> Beri na glas</label><label class="check"><input type="checkbox" id="v2" ${S.ear ? 'checked' : ''}> Samo poslušam, brez napisa</label><div class="acts"><button id="v3">Preizkusi glas</button></div>` : ''}`;
    if (!k) return; box.querySelector('#v1').onchange = e => { S.mute = !e.target.checked; save(); }; box.querySelector('#v2').onchange = e => { S.ear = e.target.checked; save(); };
    box.querySelector('#v3').onclick = () => speak('e štiri, e pet, skakač na ef tri');
  };
  draw(); const t = setTimeout(draw, 1200); return () => { clearTimeout(t); hush(); };
}
