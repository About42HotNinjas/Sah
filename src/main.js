import { S, load, save, flush, restore, grade, due, log, ratePuzzle, streak } from './store.js';
import { loadData, lib, lessons, pById, family, variant, slo, nameOf, replies, getLine } from './data.js';
import { puzzle, mistake, opening } from './exercise.js';
import { today, PARTS, pickPuzzles, lessonOrder, weakThemes } from './session.js';
import { fetchGames, fromPgn, monthUrl, parse, findErrors, TYPES } from './games.js';
import { analyse } from './engine.js';
import { describe } from './comment.js';
import { makeBoard } from './board.js';
import { $, esc, sl, dayKey, addDays, plural, numbered, evalText, evalNum, line } from './util.js';

const view = $('#view'); let stop = null, job = null;
const swap = html => { stop?.(); stop = null; view.innerHTML = html; window.scrollTo(0, 0); };
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const n1 = x => String(Math.round(x));

/* ---------- Danes ---------- */
function viewToday() {
  const s = today(), left = s.items.filter(x => !x.done).length, st = streak();
  const row = ([k, t, d]) => {
    const a = s.items.filter(x => x.k === k), ok = a.filter(x => x.done).length;
    const empty = k === 'rev' ? 'Danes ni ničesar za ponoviti' : k === 'err' ? (S.user ? 'Najprej analiziraj partije' : 'Poveži chess.com v zavihku Partije') : 'Vse si že predelal';
    return `<li class="${a.length && ok === a.length ? 'done' : ''}"><div><b>${t}</b><span>${a.length ? d : empty}</span></div><i>${a.length ? `${ok}/${a.length}` : ''}</i></li>`;
  };
  swap(`<header class="hero"><p>${esc(new Date().toLocaleDateString('sl-SI', { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
    <h1>${left ? 'Današnja vadba' : 'Za danes je opravljeno'}</h1>
    <button class="primary big" id="start">${left ? (left < s.items.length ? 'Nadaljuj vadbo' : 'Začni vadbo') : 'Še nekaj ugank'}</button>
    <p>${st ? plural(st, 'dan', 'dneva', 'dni', 'dni') + ' zapored' : 'Prvi dan niza te čaka'}, rating ugank ${S.rating}</p></header>
    <ul class="parts">${PARTS.map(row).join('')}</ul>
    <div class="seg" role="group" aria-label="Dolžina vadbe">${[10, 20, 40].map(m => `<button data-min="${m}" aria-pressed="${S.minutes === m}">${m} min</button>`).join('')}</div>
    ${tip()}`);
  $('#start').onclick = () => left ? runSession() : go('#uganke');
  view.querySelectorAll('[data-min]').forEach(b => b.onclick = () => { S.minutes = +b.dataset.min; save(); viewToday(); });
}
function errStats() {
  const e = Object.values(S.cards).filter(c => c.type === 'err').map(c => c.e), by = {}; e.forEach(x => by[x.type] = (by[x.type] || 0) + 1);
  return { e, by: Object.entries(by).sort((a, b) => b[1] - a[1]), calm: e.filter(x => x.left > 300).length, quick: e.filter(x => x.quick).length, timed: e.filter(x => x.left !== null).length };
}
function tip() {
  const { by, calm, quick, timed } = errStats(); if (timed < 5) return '';
  const slow = calm / timed;
  return `<section class="tip"><h2>${slow > .5 ? 'Vzemi si več časa' : 'Na kaj paziti'}</h2><p>${slow > .5 ? `${n1(slow * 100)} % tvojih večjih napak se zgodi, ko imaš na uri še več kot 5 minut. ` : ''}${quick ? `${n1(quick / timed * 100)} % jih narediš v petih sekundah ali manj. ` : ''}Najpogostejša vrsta: ${esc(TYPES[by[0][0]].toLowerCase())}. Pred vsako potezo preveri šahe, jemanja in grožnje nasprotnika.</p></section>`;
}
function runItem(x, next) {
  if (x.k === 'puz') { const p = pById.get(x.id); if (!p) return next(true); stop = puzzle(view, p, r => { puzzleDone(p, r); next(r.ok); }); }
  else if (x.k === 'line') teach(x.id, next);
  else {
    const c = S.cards[x.id]; if (!c) return next(true);
    const end = r => { grade(x.id, {}, r.ok, r.hint); log(x.k === 'rev' ? 'rev' : 'err', r.ok); next(r.ok); };
    if (c.type === 'puz') { const p = pById.get(c.p); if (!p) return next(true); stop = puzzle(view, p, end, 'Ponavljanje'); }
    else if (c.type === 'err') stop = mistake(view, c.e, S.games[c.e.game], end, x.k === 'rev' ? 'Ponavljanje' : 'Iz tvoje partije');
    else { const L = getLine(c.l, c.side); if (!L) return next(true); stop = opening(view, L, 'test', end); }
  }
}
function puzzleDone(p, r) { S.seen[p[0]] = 1; ratePuzzle(p[3], r.ok && !r.hint); log('puz', r.ok); if (!r.ok) grade('p/' + p[0], { type: 'puz', p: p[0] }, false); }
/** Nova linija: preberi, nato odigraj z vodenjem. */
function teach(id, next, side) {
  const L = getLine(id, side); if (!L) return next(true);
  stop = opening(view, L, 'read', () => { stop?.(); stop = opening(view, L, 'guide', r => { grade('l/' + id, { type: 'line', l: id, side: L.side }, r.ok, r.hint); log('line', r.ok); next(r.ok); }); });
}
function runSession() {
  const s = today(), i = s.items.findIndex(x => !x.done);
  if (i < 0) return viewToday();
  stop?.(); stop = null; location.hash = '#vadba';
  bar(s.items.filter(x => x.done).length / s.items.length);
  runItem(s.items[i], () => { s.items[i].done = 1; save(); stop?.(); stop = null; window.scrollTo(0, 0); if (s.items.some(x => !x.done)) runSession(); else { bar(null); go('#danes'); } });
}
function bar(v) { const b = $('#bar'); b.hidden = v === null; b.firstChild.style.width = (v || 0) * 100 + '%'; }

/* ---------- Uganke ---------- */
function viewPuzzles() {
  const p = pickPuzzles(1)[0];
  if (!p) return swap('<h1>Uganke</h1><p>Rešil si vse uganke na svoji ravni.</p>');
  swap(''); stop = puzzle(view, p, r => { puzzleDone(p, r); viewPuzzles(); }, `Tvoj rating ${S.rating}, uganka`);
}

/* ---------- Otvoritve ---------- */
const FAMS = () => { const m = new Map(); for (const o of lib.o) { const f = family(o); if (!m.has(f)) m.set(f, []); m.get(f).push(o); } return [...m].sort((a, b) => b[1].length - a[1].length); };
let fams, query = '';
const count = a => new Set(a.map(o => o[1])).size;
const item = o => `<li><a href="#o/${o.i}"><b>${esc(variant(o) || slo(family(o)))}</b><span>${esc(numbered(o[2].split(' ')))}</span></a></li>`;
function viewOpenings() {
  fams ||= FAMS();
  swap(`<h1>Otvoritve</h1><div class="find"><input id="q" type="search" placeholder="Išči po imenu, npr. sicilijanska" aria-label="Išči otvoritev" value="${esc(query)}"><a class="btn" href="#deska">Išči na deski</a></div><div id="res"></div>`);
  const q = $('#q'); q.oninput = () => { query = q.value; list(); }; list();
}
function list() {
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), q = norm(query.trim()), r = $('#res');
  if (q.length > 1) {
    const ws = q.split(/\s+/), hit = lib.o.filter(o => { const t = norm(o[1] + ' ' + slo(family(o)) + ' ' + o[0]); return ws.every(w => t.includes(w)); });
    r.innerHTML = `<p class="sub">${plural(hit.length, 'zadetek', 'zadetka', 'zadetki', 'zadetkov')}</p><ul class="list">${hit.slice(0, 120).map(o => `<li><a href="#o/${o.i}"><b>${esc(o[1])}</b><span>${esc(numbered(o[2].split(' ')))}</span></a></li>`).join('')}</ul>`; return;
  }
  r.innerHTML = `<h2>Vodene lekcije</h2><ul class="cards">${lessonOrder().map(({ L, n }) => {
    const k = L.lines.filter((_, i) => S.cards[`l/${L.id}/${i}`]).length;
    return `<li><a href="#l/${L.id}"><b>${esc(L.title)}</b><span>${L.side === 'w' ? 'Za belega' : 'Za črnega'}, ${k}/${L.lines.length} predelano${n ? `. V tvojih partijah: ${n}×` : ''}</span></a></li>`; }).join('')}</ul>
    <h2>Vse otvoritve</h2><p class="sub">${count(lib.o)} otvoritev in variant v ${fams.length} družinah</p>
    <ul class="list">${fams.map(([f, a]) => `<li><a href="#f/${encodeURIComponent(f)}"><b>${esc(slo(f))}</b><span>${esc(f)}, ${plural(count(a), 'varianta', 'varianti', 'variante', 'variant')}</span></a></li>`).join('')}</ul>`;
}
const ideas = f => { const [, i, w, b] = lib.f[f]; return `<section class="idea"><p class="lead">${esc(i)}</p><dl><div><dt>Načrt belega</dt><dd>${esc(w)}</dd></div><div><dt>Načrt črnega</dt><dd>${esc(b)}</dd></div></dl></section>`; };
function viewFamily(f) {
  fams ||= FAMS(); const a = fams.find(x => x[0] === f)?.[1]; if (!a) return viewOpenings();
  const ls = lessons.filter(L => L.opening.startsWith(f));
  swap(`<a class="back" href="#otvoritve">Otvoritve</a><h1>${esc(slo(f))}</h1><p class="sub">${esc(f)}</p>${ideas(f)}
    ${ls.length ? `<h2>Vodene lekcije</h2><ul class="cards">${ls.map(L => `<li><a href="#l/${L.id}"><b>${esc(L.title)}</b><span>${L.side === 'w' ? 'Za belega' : 'Za črnega'}</span></a></li>`).join('')}</ul>` : ''}
    <h2>Variante</h2><ul class="list">${a.map(item).join('')}</ul>${srcOf(f)}${mark(f, status(f) + ' Poteze variant so iz zbirke Lichess.')}`); wireFlag();
}
const book = u => `https://en.wikibooks.org/wiki/${u.split('/').map(x => encodeURIComponent(x.replace(/ /g, '_'))).join('/')}`;
const srcOf = f => { const u = lib.f[f][4]; return u ? `<p><a href="${esc(/^https/.test(u) ? u : book(u))}" target="_blank" rel="noopener">Preberi več (v angleščini)</a></p>` : ''; };
const status = f => lib.f[f][4] ? 'Ideja je primerjana z neodvisnim virom.' : 'Osnutek ideje, še brez primerjave z virom.';
const mark = (id, t) => `<p class="mark">${esc(t)} <button class="link" data-flag="${esc(id)}">${S.flags.includes(id) ? 'Označeno kot napačno' : 'To ni prav'}</button></p>`;
function wireFlag() { view.querySelectorAll('[data-flag]').forEach(b => b.onclick = () => { const i = S.flags.indexOf(b.dataset.flag); i < 0 ? S.flags.push(b.dataset.flag) : S.flags.splice(i, 1); save(); b.textContent = i < 0 ? 'Označeno kot napačno' : 'To ni prav'; }); }
function modes(id, side) {
  return `<div class="modes"><button class="primary" data-m="guide">Vodi me</button><button data-m="read">Razloži</button><button data-m="test">Preveri me</button></div>${side ? `<div class="seg"><button data-side="w" aria-pressed="${side === 'w'}">Igram belega</button><button data-side="b" aria-pressed="${side === 'b'}">Igram črnega</button></div>` : ''}`;
}
function play(id, mode, side, back) {
  const L = getLine(id, side), end = () => { stop?.(); stop = null; back(); };
  swap(''); stop = opening(view, L, mode, r => {
    if (r.read) { stop?.(); return play(id, 'guide', side, back); }
    grade('l/' + id, { type: 'line', l: id, side: L.side }, r.ok, r.hint); log('line', r.ok); end();
  });
  const b = document.createElement('button'); b.className = 'link back'; b.textContent = 'Zapri'; b.onclick = end; view.prepend(b);
}
function viewOpening(i, side) {
  const o = lib.o[i]; if (!o) return viewOpenings();
  const id = 'o/' + i, sans = o[2].split(' '), f = family(o); side ||= sans.length % 2 ? 'w' : 'b';
  swap(`<a class="back" href="#f/${encodeURIComponent(f)}">${esc(slo(f))}</a><h1>${esc(variant(o) || slo(f))}</h1><p class="sub">${esc(o[1])} (${esc(o[0])})</p>
    <section class="ex"><div class="boardwrap"></div><div class="panel"><p class="trail">${esc(numbered(sans))}</p><p><b>${evalNum(o[3])}</b> ${evalText(o[3])}. Računalnik bi nadaljeval ${esc(sl(o[4]))}.</p>${modes(id, side)}<h2>Pogosti odgovori</h2><div id="exp"></div></div></section>
    <h2>Ideja otvoritve</h2>${ideas(f)}${o[5] ? `<p><a href="${esc(book(o[5]))}" target="_blank" rel="noopener">Preberi več o tej varianti (v angleščini)</a></p>` : srcOf(f)}${mark(id, 'Ideja velja za celo družino. ' + status(f) + ' Opisi posameznih potez nastanejo samodejno iz položaja na deski.')}`);
  view.querySelectorAll('[data-m]').forEach(b => b.onclick = () => play(id, b.dataset.m, side, () => viewOpening(i, side)));
  view.querySelectorAll('[data-side]').forEach(b => b.onclick = () => viewOpening(i, b.dataset.side));
  wireFlag(); stop = explorer($('.boardwrap'), $('#exp'), sans, side);
}
/** Deska s pogostimi odgovori; vleči je mogoče obe strani. */
function explorer(host, out, sans, side, onName) {
  let cur = [...sans], alive = true; const base = sans.length;
  const bd = makeBoard(host, { fen: undefined, side, onMove: m => { cur.push(m.san); draw(); } });
  function draw() {
    const st = line(cur), x = st.at(-1); bd.set(x ? x.fen : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', x && { from: x.uci.slice(0, 2), to: x.uci.slice(2, 4) }); bd.allow('both');
    const r = replies(bd.chess.fen()), o = nameOf(cur); onName?.(o, cur);
    out.innerHTML = `${cur.length > base || onName ? `<p class="trail">${esc(numbered(cur)) || 'Začetni položaj'}</p>${cur.length ? `<p>${esc(describe(x.before, x.san))}</p>` : ''}` : ''}
      ${r.moves.length ? `<ul class="reps">${r.moves.map(([s, p, w]) => `<li><button data-s="${esc(s)}"><b>${esc(sl(s))}</b><span class="track"><i style="width:${p}%"></i></span><span>${p} %</span><span class="pt">beli ${w} %</span></button></li>`).join('')}</ul><p class="sub">Iz ${r.n.toLocaleString('sl-SI')} partij igralcev 1500–2000 na Lichess. Desno je delež točk belega.</p>` : '<p class="sub">Za ta položaj ni dovolj partij. Potezo lahko odigraš na deski ali vprašaš računalnik.</p>'}
      <div class="acts">${cur.length > (onName ? 0 : base) ? '<button data-b>Nazaj</button>' : ''}<button data-e>Oceni položaj</button></div><p id="ev"></p>`;
    out.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { cur.push(b.dataset.s); draw(); });
    const bk = out.querySelector('[data-b]'); if (bk) bk.onclick = () => { cur.pop(); draw(); };
    out.querySelector('[data-e]').onclick = async () => {
      const e = out.querySelector('#ev'), fen = bd.chess.fen(); e.textContent = 'Računam …';
      const a = await analyse(fen, 400000, true).catch(() => null); if (!alive || bd.chess.fen() !== fen) return;
      if (!a) return void (e.textContent = 'Ocena ni na voljo.');
      const cp = a.cp * (fen.split(' ')[1] === 'w' ? 1 : -1), c = new (bd.chess.constructor)(fen), pv = [];
      for (const u of a.pv.slice(0, 5)) try { pv.push(sl(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)); } catch { break; }
      e.textContent = `${evalNum(cp)} ${evalText(cp)}. Najbolje: ${pv.join(' ')}`; bd.arrow(a.pv[0]);
    };
  }
  draw(); return () => { alive = false; bd.destroy(); };
}
function viewBoard() {
  swap(`<a class="back" href="#otvoritve">Otvoritve</a><h1>Išči na deski</h1><section class="ex"><div class="boardwrap"></div><div class="panel"><p id="nm"></p><div id="exp"></div></div></section>`);
  stop = explorer($('.boardwrap'), $('#exp'), [], 'w', o => $('#nm').innerHTML = o ? `<a href="#o/${o.i}"><b>${esc(slo(family(o)))}</b>${variant(o) ? ', ' + esc(variant(o)) : ''}</a>` : 'Odigraj poteze in poiskal bom ime otvoritve.');
}
function viewLesson(id) {
  const L = lessons.find(x => x.id === id); if (!L) return viewOpenings();
  swap(`<a class="back" href="#otvoritve">Otvoritve</a><h1>${esc(L.title)}</h1><p class="lead">${esc(L.intro)}</p>
    ${L.gambit ? '<p class="note">Gambit: nekatere poteze so po oceni računalnika slabše, a praktično nevarne.</p>' : ''}
    <ul class="lines">${L.lines.map((l, i) => { const c = S.cards[`l/${id}/${i}`]?.card; return `<li><h2>${esc(l.title)}</h2><p class="trail">${esc(numbered(l.moves.map(m => m[0])))}</p><p class="sub">${c ? `Naslednja ponovitev ${esc(new Date(c.due).toLocaleDateString('sl-SI'))}` : 'Še ni predelano'}</p><div data-l="${i}">${modes()}</div></li>`; }).join('')}</ul>
    <h2>Preberi in poglej več</h2><ul class="src">${L.src.map(([u, t]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>${mark('l/' + id, 'Razlaga je osnutek. Poteze so preverjene s Stockfishem.')}`);
  view.querySelectorAll('[data-l]').forEach(d => d.querySelectorAll('[data-m]').forEach(b => b.onclick = () => play(`${id}/${d.dataset.l}`, b.dataset.m, undefined, () => viewLesson(id)))); wireFlag();
}

/* ---------- Partije ---------- */
let state = '', blocked = false;
function viewGames() {
  const gs = Object.values(S.games).sort((a, b) => b.t - a.t), done = gs.filter(g => g.done);
  if (!S.user) {
    swap(`<h1>Tvoje partije</h1><p class="lead">Vpiši uporabniško ime na chess.com. Aplikacija prebere samo javne partije in jih analizira v tvoji napravi. Gesla ne potrebuje.</p>
      <form id="u" class="find"><input id="user" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Uporabniško ime" aria-label="Uporabniško ime na chess.com" required><button class="primary">Poveži</button></form>`);
    $('#u').onsubmit = e => { e.preventDefault(); S.user = $('#user').value.trim(); save(); viewGames(); sync(); }; return;
  }
  const { by, e } = errStats(), max = by[0]?.[1] || 1;
  swap(`<h1>Tvoje partije</h1><p class="sub">${esc(S.user)} na chess.com. Analiziranih ${done.length} od ${gs.length}.</p>
    <div class="acts"><button class="primary" id="sync">${job ? 'Ustavi analizo' : 'Prenesi in analiziraj'}</button></div><p id="st" aria-live="polite">${esc(state)}</p>
    <details id="man" ${blocked ? 'open' : ''}><summary>Dodaj partije z datoteko</summary><ol><li>Prenesi mesec: ${[0, 1].map(k => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - k, 1); return `<a href="${esc(monthUrl(S.user, d))}" target="_blank" rel="noopener">${esc(d.toLocaleDateString('sl-SI', { month: 'long', year: 'numeric' }))}</a>`; }).join(' ali ')}. Odpre se chess.com in shrani datoteko PGN.</li><li><label class="btn">Izberi datoteko<input type="file" id="pgnf" accept=".pgn,application/vnd.chess-pgn,application/x-chess-pgn,text/plain,application/octet-stream" multiple hidden></label></li></ol>
      <p class="sub">Lahko tudi prilepiš PGN ene ali več partij.</p><textarea id="pgn" rows="4" aria-label="PGN"></textarea><button id="addpgn">Dodaj in analiziraj</button></details>
    ${e.length ? `<h2>Kje izgubljaš</h2><ul class="bars">${by.map(([t, n]) => `<li><span>${esc(TYPES[t])}</span><span class="track"><i style="width:${n / max * 100}%"></i></span><b>${n}</b></li>`).join('')}</ul>${tip()}` : ''}
    <h2>Zadnje partije</h2><ul class="list">${gs.slice(0, 60).map(g => { const o = g.open !== null && lib.o[g.open], k = Object.values(S.cards).filter(c => c.type === 'err' && c.e.game === g.id).length;
      return `<li><a href="#g/${encodeURIComponent(g.id)}"><b class="r${g.res * 2}">${g.res === 1 ? 'Zmaga' : g.res ? 'Remi' : 'Poraz'}</b> proti ${esc(g.opp)}<span>${esc(new Date(g.t * 1000).toLocaleDateString('sl-SI'))}, ${o ? esc(slo(family(o))) : 'brez imena'}. ${g.skipped ? 'Analiza ni uspela' : g.done ? (k ? plural(k, 'napaka', 'napaki', 'napake', 'napak') : 'Brez večjih napak') : 'Čaka na analizo'}</span></a></li>`; }).join('') || '<li class="sub">Prenesi partije, da se prikažejo tukaj.</li>'}</ul>`);
  const take = text => { const gs = fromPgn(text, S.user); if (!gs.length) return tell(`V datoteki ni primernih partij igralca ${S.user}.`); if (job) return tell('Počakaj, da se konča trenutna analiza.'); sync(gs); };
  $('#addpgn').onclick = () => take($('#pgn').value);
  $('#pgnf').onchange = async e => take((await Promise.all([...e.target.files].map(f => f.text()))).join('\n\n'));
  $('#sync').onclick = () => { if (job) { job.stop = true; job = null; state = 'Analiza je ustavljena.'; viewGames(); } else sync(); };
}
const tell = t => { state = t; const e = $('#st'); if (e) e.textContent = t; };
const onGames = () => location.hash === '#partije';
const waiting = () => Object.values(S.games).filter(g => !g.done && g.raw).sort((a, b) => b.t - a.t);
function addGames(raw) {
  let n = 0;
  for (const g of raw) {
    let p; try { p = parse(g, S.user); } catch { continue; }
    if (S.games[p.id]) continue;
    const { moves, clk, ...m } = p, short = p.n < 10; n++;
    S.games[p.id] = { ...m, done: short ? 1 : 0, ...(short ? {} : { raw: g }) };
  }
  return n;
}
/** Prenos in analiza. Čakajoče partije so shranjene, zato se delo po prekinitvi nadaljuje. */
async function sync(given) {
  if (job || !S.user) return; const j = job = { stop: false }, lock = await navigator.wakeLock?.request('screen').catch(() => null);
  let note = '', bad = 0; blocked = false;
  if (onGames()) viewGames();
  try {
    tell(given ? 'Berem partije …' : 'Prenašam partije …');
    try { const raw = given || await fetchGames(S.user), n = addGames(raw); S.synced = Date.now(); note = n ? '' : 'Novih partij ni.'; }
    catch (e) { note = e.message; blocked = e.kind === 'blocked'; }
    if (j.stop) return;
    save(); if (onGames()) viewGames();
    const todo = waiting(); let k = 0;
    for (const g of todo) {
      k++;
      try {
        const p = parse(g.raw, S.user), { errs, at10 } = await findErrors(p, f => { if (j.stop) throw new Error('stop'); return analyse(f, 70000); }, v => tell(`Analiziram partijo ${k} od ${todo.length}: ${n1(v * 100)} %. Aplikacijo pusti odprto.`));
        if (j.stop) return;
        errs.slice(0, 3).forEach((e, i) => { const id = `e/${g.id}/${i}`; S.cards[id] ||= { type: 'err', e, card: null }; });
        delete g.raw; Object.assign(g, { done: 1, at10 }); await flush(); if (onGames()) viewGames();
      } catch (e) { if (e.message === 'stop') return; bad++; g.fails = (g.fails || 0) + 1; if (g.fails >= 3) { delete g.raw; g.done = 1; g.skipped = 1; } save(); if (bad >= 3) break; }
    }
    state = [todo.length > bad ? 'Analiza je končana. Napake te čakajo v dnevni vadbi.' : '', bad ? `Neuspešno analiziranih: ${bad}. Poskusil bom ob naslednjem zagonu.` : '', note].filter(Boolean).join(' ');
  } catch (e) { state = 'Nekaj je šlo narobe: ' + e.message; }
  finally { lock?.release?.().catch(() => {}); if (job === j) { job = null; if (onGames()) viewGames(); } }
}
function viewGame(id) {
  const g = S.games[id]; if (!g) return go('#partije');
  const es = Object.entries(S.cards).filter(([, c]) => c.type === 'err' && c.e.game === id).sort((a, b) => a[1].e.mv - b[1].e.mv), o = g.open !== null && lib.o[g.open];
  swap(`<a class="back" href="#partije">Partije</a><h1>${g.res === 1 ? 'Zmaga' : g.res ? 'Remi' : 'Poraz'} proti ${esc(g.opp)}</h1><p class="sub">${esc(new Date(g.t * 1000).toLocaleString('sl-SI'))}, igral si ${g.side === 'w' ? 'belega' : 'črnega'}</p>
    ${o ? `<p>Otvoritev: <a href="#o/${o.i}">${esc(o[1])}</a>${g.at10 != null ? `. Po 10 potezah: ${evalNum(g.side === 'w' ? g.at10 : -g.at10)}` : ''}</p>` : ''}
    <ul class="list">${es.map(([k, c]) => `<li><button class="row" data-e="${esc(k)}"><b>${c.e.mv}. poteza: ${esc(sl(c.e.played))}</b><span>${esc(TYPES[c.e.type])}, −${c.e.drop} odstotnih točk možnosti za zmago</span></button></li>`).join('') || `<li class="sub">${g.done ? 'V tej partiji ni bilo večjih napak.' : 'Partija še čaka na analizo.'}</li>`}</ul>
    <p><a class="btn" href="${esc(g.url)}" target="_blank" rel="noopener">Odpri na chess.com</a></p>`);
  view.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { const k = b.dataset.e; swap(''); stop = mistake(view, S.cards[k].e, g, r => { grade(k, {}, r.ok, r.hint); log('err', r.ok); viewGame(id); }); });
}

/* ---------- Napredek ---------- */
function viewProgress() {
  const c = Object.values(S.cards).filter(x => x.card), total = Object.values(S.days).reduce((a, d) => a + d.n, 0), ok = Object.values(S.days).reduce((a, d) => a + d.ok, 0);
  const t0 = new Date(), start = addDays(t0, -(83 + (t0.getDay() + 6) % 7 - 6)), cells = [];
  for (let d = start; dayKey(d) <= dayKey(t0); d = addDays(d, 1)) { const n = S.days[dayKey(d)]?.n || 0; cells.push(`<i class="h${n ? Math.min(4, 1 + Math.floor(n / 6)) : 0}" title="${esc(d.toLocaleDateString('sl-SI'))}: ${n}"></i>`); }
  swap(`<h1>Napredek</h1><dl class="nums"><div><dt>Rating ugank</dt><dd>${S.rating}</dd></div><div><dt>Dni zapored</dt><dd>${streak()}</dd></div><div><dt>Pravilnih</dt><dd>${total ? n1(ok / total * 100) + ' %' : '–'}</dd></div><div><dt>V ponavljanju</dt><dd>${c.length}</dd></div></dl>
    <h2>Zadnjih 12 tednov</h2><div class="heat">${cells.join('')}</div>
    <h2>Naslednji teden</h2><p>${plural(due(addDays(t0, 6)).length, 'ponovitev', 'ponovitvi', 'ponovitve', 'ponovitev')} v prihodnjih 7 dneh.</p>
    <h2>Varnostna kopija</h2><p>Napredek je shranjen samo v tej napravi. ${S.lastBackup ? `Zadnja kopija: ${esc(new Date(S.lastBackup).toLocaleDateString('sl-SI'))}.` : 'Kopije še nimaš.'}</p>
    <div class="acts"><button class="primary" id="exp">Shrani kopijo</button><label class="btn">Obnovi iz kopije<input type="file" id="imp" accept="application/json,.json" hidden></label></div><p id="msg" aria-live="polite"></p>
    <h2>Nastavitve</h2><label class="field">Rating ugank<input id="rt" type="number" min="800" max="2600" step="50" value="${S.rating}"></label><label class="field">Uporabniško ime na chess.com<input id="us" value="${esc(S.user)}" autocapitalize="none" spellcheck="false"></label>
    ${S.flags.length ? `<h2>Označeno kot napačno</h2><ul class="src">${S.flags.map(f => `<li>${esc(f.startsWith('o/') ? lib.o[+f.slice(2)]?.[1] : f.startsWith('l/') ? lessons.find(l => l.id === f.slice(2))?.title : slo(f))}</li>`).join('')}</ul>` : ''}
    <p class="mark">Uganke, otvoritve in statistika: Lichess (CC0). Razlage primerjane z Wikibooks. Analiza: Stockfish (GPL). Aplikacija ni povezana s podjetjem Chess.com. <a href="https://github.com/About42HotNinjas/Sah" target="_blank" rel="noopener">Izvorna koda</a></p>`);
  $('#exp').onclick = () => { S.lastBackup = Date.now(); save(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = `sah-kopija-${dayKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); $('#msg').textContent = 'Kopija je shranjena med prenose.'; };
  $('#imp').onchange = async e => { try { await restore(JSON.parse(await e.target.files[0].text())); viewProgress(); $('#msg').textContent = 'Napredek je obnovljen.'; } catch { $('#msg').textContent = 'Ta datoteka ni veljavna kopija.'; } };
  $('#rt').onchange = e => { const v = +e.target.value; if (v >= 800 && v <= 2600) { S.rating = v; if (S.session) S.session.items = S.session.items.filter(x => x.done || x.k !== 'puz').concat(pickPuzzles(S.session.items.filter(x => !x.done && x.k === 'puz').length).map(p => ({ k: 'puz', id: p[0] }))); save(); } };
  $('#us').onchange = e => { const v = e.target.value.trim(); if (v !== S.user) { if (job) { job.stop = true; job = null; } S.user = v; for (const [k, c] of Object.entries(S.cards)) if (c.type === 'err') delete S.cards[k]; S.games = {}; if (S.session) S.session.items = S.session.items.filter(x => x.done || S.cards[x.id] || x.k === 'puz' || x.k === 'line'); save(); } };
}

/* ---------- Usmerjanje ---------- */
const NAV = [['danes', 'Danes'], ['uganke', 'Uganke'], ['otvoritve', 'Otvoritve'], ['partije', 'Partije'], ['napredek', 'Napredek']];
function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'danes', [a, ...r] = h.split('/'), arg = r.join('/');
  if (a === 'vadba') { if (!view.querySelector('.ex')) { runSession(); } nav('danes'); return; }
  bar(null); nav({ o: 'otvoritve', f: 'otvoritve', l: 'otvoritve', deska: 'otvoritve', g: 'partije' }[a] || a);
  ({ danes: viewToday, uganke: viewPuzzles, otvoritve: viewOpenings, partije: viewGames, napredek: viewProgress, deska: viewBoard, o: () => viewOpening(+arg), f: () => viewFamily(arg), l: () => viewLesson(arg), g: () => viewGame(arg) }[a] || viewToday)();
}
function nav(cur) { $('nav').innerHTML = NAV.map(([k, t]) => `<a href="#${k}" ${k === cur ? 'aria-current="page"' : ''}>${t}</a>`).join(''); }

(async () => {
  try {
    await load();
    const u = new URLSearchParams(location.search).get('u'); if (u && !S.user && /^[\w-]{2,30}$/.test(u)) { S.user = u; save(); }
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    await loadData();
  } catch (e) { view.innerHTML = `<h1>Aplikacija se ni naložila</h1><p>Preveri povezavo in osveži stran. (${esc(e.message)})</p>`; return; }
  addEventListener('hashchange', route); route();
  if (S.user) sync();
  addEventListener('online', () => { if (S.user) sync(); });
  addEventListener('visibilitychange', () => { if (document.hidden) flush(); else if (S.user && !job && Date.now() - (S.synced || 0) > 36e5) sync(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
