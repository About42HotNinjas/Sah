import { S, load, save, flush, restore, grade, due, log, ratePuzzle, streak } from './store.js';
import { loadData, lib, lessons, pById, family, variant, slo, nameOf, replies, getLine, folder, folderName, lessonMoves } from './data.js';
import { Chess } from 'chess.js';
import { puzzle, mistake, opening, helpHtml, free } from './exercise.js';
import { today, PARTS, pickPuzzles, lessonOrder, weakThemes } from './session.js';
import { fetchGames, fromPgn, monthUrl, parse, findErrors, TYPES } from './games.js';
import { analyse } from './engine.js';
import { train } from './train.js';
import { describe } from './comment.js';
import { makeBoard } from './board.js';
import { DRILLS, mindHome, blindGame } from './blind.js';
import { $, esc, sl, dayKey, addDays, plural, numbered, evalText, evalNum, line, chance } from './util.js';

const view = $('#view'); let stop = null, job = null;
let closeFree = null;
const swap = html => { closeFree?.(); stop?.(); stop = null; view.innerHTML = html; window.scrollTo(0, 0); };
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
    <a class="btn wide" href="#mize">Šahovnica v glavi in igra miže</a>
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
  else if (x.k === 'mind') stop = DRILLS[x.id][2](view, r => next(r.ok), true);
  else {
    const c = S.cards[x.id]; if (!c) return next(true);
    const end = r => { grade(x.id, {}, r.ok, r.hint); log(x.k === 'rev' ? 'rev' : 'err', r.ok); next(r.ok); };
    if (c.type === 'puz') { const p = pById.get(c.p); if (!p) return next(true); stop = puzzle(view, p, end, 'Ponavljanje'); }
    else if (c.type === 'err') stop = mistake(view, c.e, S.games[c.e.game], end, x.k === 'rev' ? 'Ponavljanje' : 'Iz tvoje partije');
    else { const L = getLine(c.l, c.side); if (!L) return next(true); stop = opening(view, L, 'test', end, true); }
  }
}
function puzzleDone(p, r) { S.seen[p[0]] = 1; ratePuzzle(p[3], r.ok && !r.hint); log('puz', r.ok); if (!r.ok) grade('p/' + p[0], { type: 'puz', p: p[0] }, false); }
/** Nova linija: preberi, nato odigraj z vodenjem. */
function teach(id, next, side) {
  const L = getLine(id, side); if (!L) return next(true);
  stop = opening(view, L, 'read', () => { stop?.(); stop = opening(view, L, 'guide', r => { grade('l/' + id, { type: 'line', l: id, side: L.side }, r.ok, r.hint); log('line', r.ok); next(r.ok); }, true); });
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

/** #mize: seznam vaj; #mize/<vaja> in #mize/igra */
function viewMind(arg) {
  swap(''); if (arg !== 'igra' && !DRILLS[arg]) { stop = mindHome(view); return; }
  view.innerHTML = '<a class="back" href="#mize">Šahovnica v glavi</a><div id="mz"></div>';
  const back = () => go('#mize'); stop = arg === 'igra' ? blindGame($('#mz'), back) : DRILLS[arg][2]($('#mz'), back);
}

/* ---------- Otvoritve ---------- */
/** Mape: vse variante iste otvoritve so skupaj, tudi sprejeti in odklonjeni gambiti. */
const FAMS = () => { const m = new Map(); for (const o of lib.o) { const f = folder(family(o)); if (!m.has(f)) m.set(f, []); m.get(f).push(o); } return [...m].sort((a, b) => b[1].length - a[1].length); };
let fams, query = '';
const count = a => new Set(a.map(o => o[1])).size;
const inFolder = f => lessons.filter(L => folder(L.opening.split(':')[0]) === f);
/** Predelano: linija ima kartico ali je bila odigrana v treningu. */
const isDone = id => !!(S.cards['l/' + id] || S.done?.[id]);
const tick = id => isDone(id) ? '<i class="ok" role="img" aria-label="Predelano">✓</i>' : '<i class="ok"></i>';
/** Zložljiv razdelek, ki si do zaprtja aplikacije zapomni, ali je odprt. */
const folds = new Map();
const fold = (key, head, body, open = false, cls = '') => `<details class="${cls}" data-k="${esc(key)}" ${folds.get(key) ?? open ? 'open' : ''}><summary>${head}</summary>${body}</details>`;
view.addEventListener('toggle', e => { if (e.target.dataset?.k) folds.set(e.target.dataset.k, e.target.open); }, true);
const row = (o, t, n = 1) => `<li><a href="#o/${o.i}">${tick('o/' + o.i)}${esc(t)}${n > 1 ? ` (${n})` : ''}</a></li>`;
/** Variante kot drevo: skupni del imena je podmapa, posamezna varianta je vrstica z imenom. */
function names(list, key) {
  const groups = new Map(), seen = {}, rows = [], subs = [];
  for (const x of list) { const g = x.parts[0] || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); }
  for (const [g, xs] of groups) {
    if (g && xs.length > 1 && xs.some(x => x.parts.length > 1)) subs.push([g, xs]);
    else for (const x of xs) { const t = x.parts.join(', ') || 'Osnovna'; seen[t] = (seen[t] || 0) + 1; rows.push([x.o, t, seen[t]]); }
  }
  if (!rows.length && subs.length === 1) return names(subs[0][1].map(x => ({ o: x.o, parts: x.parts.slice(1) })), key);
  subs.sort((a, b) => b[1].length - a[1].length); rows.sort((a, b) => (b[1] === 'Osnovna') - (a[1] === 'Osnovna'));
  const again = rows.filter(x => x[2] > 1), main = again.length > 1 ? rows.filter(x => x[2] === 1) : rows, ul = a => `<ul class="names">${a.map(x => row(...x)).join('')}</ul>`;
  return `${main.length ? ul(main) : ''}${again.length > 1 ? fold(`${key}/=`, `<b>Druge poti do istih variant</b> <span class="sub">${again.length}</span>`, ul(again), false, 'grp') : ''}${subs.map(([g, xs]) => fold(`${key}/${g}`, `<b>${esc(g)}</b> <span class="sub">${xs.filter(x => isDone('o/' + x.o.i)).length}/${xs.length}</span>`,
    names(xs.map(x => ({ o: x.o, parts: x.parts.slice(1) })), `${key}/${g}`), false, 'grp')).join('')}`;
}
const lineCount = n => plural(n, 'vodena linija', 'vodeni liniji', 'vodene linije', 'vodenih linij');
function viewOpenings() {
  fams ||= FAMS();
  swap(`<h1>Otvoritve</h1><a class="btn primary wide" href="#raziskuj">Raziskuj na deski</a><p class="sub">Ti premikaš, nasprotnik odgovarja sam, aplikacija pa pove, kaj poteza naredi in kateri odgovori so dobri.</p><div class="find"><input id="q" type="search" placeholder="Išči po imenu, npr. sicilijanska" aria-label="Išči otvoritev" value="${esc(query)}"></div><div id="res"></div>`);
  const q = $('#q'); q.oninput = () => { query = q.value; list(); }; list();
}
function list() {
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), q = norm(query.trim()), r = $('#res');
  if (q.length > 1) {
    const ws = q.split(/\s+/), hit = lib.o.filter(o => { const t = norm(o[1] + ' ' + slo(family(o)) + ' ' + o[0]); return ws.every(w => t.includes(w)); });
    const maps = fams.filter(([f]) => { const t = norm(f + ' ' + folderName(f)); return ws.every(w => t.includes(w)); });
    r.innerHTML = `${maps.length ? `<ul class="cards">${maps.slice(0, 8).map(card).join('')}</ul>` : ''}<p class="sub">${plural(hit.length, 'zadetek', 'zadetka', 'zadetki', 'zadetkov')}</p><ul class="list">${hit.slice(0, 120).map(o => `<li><a href="#o/${o.i}"><b>${esc(o[1])}</b><span>${esc(numbered(o[2].split(' ')))}</span></a></li>`).join('')}</ul>`; return;
  }
  const mine = [...new Set(lessonOrder().map(({ L }) => folder(L.opening.split(':')[0])))].map(f => fams.find(x => x[0] === f)).filter(Boolean);
  r.innerHTML = `<h2>Mape z vodenimi lekcijami</h2><ul class="cards">${mine.map(card).join('')}</ul>
    <h2>Vse otvoritve</h2><p class="sub">${count(lib.o)} otvoritev in variant v ${fams.length} mapah</p>
    <ul class="list">${fams.map(([f, a]) => `<li><a href="#f/${encodeURIComponent(f)}"><b>${esc(folderName(f))}</b><span>${esc(f)}, ${plural(count(a), 'varianta', 'varianti', 'variante', 'variant')}</span></a></li>`).join('')}</ul>`;
}
function card([f, a]) {
  const ls = inFolder(f), n = ls.reduce((s, L) => s + L.lines.length, 0), k = ls.reduce((s, L) => s + L.lines.filter((_, i) => isDone(`${L.id}/${i}`)).length, 0);
  return `<li><a href="#f/${encodeURIComponent(f)}"><b>${esc(folderName(f))}</b><span>${n ? `${lineCount(n)}, ${k} predelanih, ` : ''}${plural(count(a), 'varianta', 'varianti', 'variante', 'variant')}</span></a></li>`;
}
const ideas = f => { const [, i, w, b] = lib.f[f]; return `<section class="idea"><p class="lead">${esc(i)}</p><dl><div><dt>Načrt belega</dt><dd>${esc(w)}</dd></div><div><dt>Načrt črnega</dt><dd>${esc(b)}</dd></div></dl></section>`; };
/** Mapa ene otvoritve: ideja, raziskovanje, vse vodene linije s pomočjo in vse poimenovane variante. */
function viewFamily(f, open) {
  fams ||= FAMS(); f = folder(f); const a = fams.find(x => x[0] === f)?.[1]; if (!a) return viewOpenings();
  const subs = [...new Set(a.map(family))].sort((x, y) => x.length - y.length), ls = inFolder(f), parts = o => [...(family(o) === f ? [] : [slo(family(o))]), ...variant(o).split(/,\s*/).filter(Boolean)];
  if (open) folds.set('L/' + open, true);
  swap(`<a class="back" href="#otvoritve">Otvoritve</a><h1>${esc(folderName(f))}</h1><p class="sub">${esc(f)}</p>
    <div class="modes"><a class="btn primary" href="#treniraj/${encodeURIComponent(f)}">Treniraj</a><a class="btn" href="#raziskuj/${encodeURIComponent(f)}">Raziskuj</a></div>
    ${fold('ideja/' + subs[0], '<b>Ideja in načrti</b>', ideas(subs[0]))}
    ${ls.length ? `<h2>Vodene linije</h2>${ls.map(L => lessonBlock(L, !open && L === ls[0])).join('')}` : ''}
    ${fold('vse/' + f, `<h2>Vse variante</h2> <span class="sub">${new Set(a.filter(o => isDone('o/' + o.i)).map(o => o[1])).size}/${count(a)}</span>`, `<p class="sub">✓ pomeni, da si varianto že naredil.</p>${names(a.map(o => ({ o, parts: parts(o) })), f)}`, !ls.length, 'all')}
    ${subs.slice(1).map(s => fold('ideja/' + s, `<b>${esc(slo(s))}: ideja</b>`, ideas(s))).join('')}${srcOf(subs[0])}${mark(subs[0], status(subs[0]) + ' Poteze variant so iz zbirke Lichess.')}`);
  wireFlag();
  if (open) document.getElementById('L-' + open)?.scrollIntoView();
}
function lessonBlock(L, open) {
  const k = L.lines.filter((_, i) => isDone(`${L.id}/${i}`)).length;
  return `<details class="lesson" id="L-${L.id}" data-k="L/${L.id}" ${folds.get('L/' + L.id) ?? open ? 'open' : ''}><summary><span><b>${esc(L.title)}</b><span class="sub">${L.side === 'w' ? 'Za belega' : 'Za črnega'}, ${k}/${L.lines.length} predelano</span></span></summary>
    <p class="lead">${esc(L.intro)}</p>${L.gambit ? '<p class="note">Gambit: nekatere poteze so po oceni računalnika slabše, a praktično nevarne.</p>' : ''}
    ${L.plan.length ? `<details class="help"><summary><b>Pomoč: ideje, napake in odgovori</b></summary>${helpHtml(L)}</details>` : ''}
    <ul class="names">${L.lines.map((l, i) => `<li><a href="#p/${L.id}/${i}">${tick(`${L.id}/${i}`)}${esc(l.title)}</a></li>`).join('')}</ul>
    ${fold('viri/' + L.id, '<b>Viri in videi</b>', `<ul class="src">${L.src.map(([u, t]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>`)}${mark('l/' + L.id, 'Razlaga je osnutek. Poteze so preverjene s Stockfishem.')}</details>`;
}
function viewLesson(id) { const L = lessons.find(x => x.id === id); return L ? viewFamily(L.opening.split(':')[0], id) : viewOpenings(); }
const book = u => `https://en.wikibooks.org/wiki/${u.split('/').map(x => encodeURIComponent(x.replace(/ /g, '_'))).join('/')}`;
const srcOf = f => { const u = lib.f[f][4]; return u ? `<p><a href="${esc(/^https/.test(u) ? u : book(u))}" target="_blank" rel="noopener">Preberi več (v angleščini)</a></p>` : ''; };
const status = f => lib.f[f][4] ? 'Ideja je primerjana z neodvisnim virom.' : 'Osnutek ideje, še brez primerjave z virom.';
const mark = (id, t) => `<p class="mark">${esc(t)} <button class="link" data-flag="${esc(id)}">${S.flags.includes(id) ? 'Označeno kot napačno' : 'To ni prav'}</button></p>`;
function wireFlag() { view.querySelectorAll('[data-flag]').forEach(b => b.onclick = () => { const i = S.flags.indexOf(b.dataset.flag); i < 0 ? S.flags.push(b.dataset.flag) : S.flags.splice(i, 1); save(); b.textContent = i < 0 ? 'Označeno kot napačno' : 'To ni prav'; }); }
function modes(id, side, more = '') {
  return `<div class="modes"><button class="primary" data-m="guide">Vodi me</button><button data-m="read">Razloži</button><button data-m="test">Preveri me</button>${more}</div>${side ? `<div class="seg"><button data-side="w" aria-pressed="${side === 'w'}">Igram belega</button><button data-side="b" aria-pressed="${side === 'b'}">Igram črnega</button></div>` : ''}`;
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
  swap(`<a class="back" href="#f/${encodeURIComponent(folder(f))}">${esc(folderName(folder(f)))}</a><h1>${esc(variant(o) || slo(f))}</h1><p class="sub">${esc(o[1])} (${esc(o[0])})</p>
    <section class="ex"><div><div class="boardwrap"></div></div><div class="panel"><p><b>${evalNum(o[3])}</b> ${evalText(o[3])}. Računalnik bi nadaljeval ${esc(sl(o[4]))}.</p>${modes(id, side, `<a class="btn" href="#treniraj/o/${i}">Treniraj</a>`)}${isDone(id) ? '<p class="sub">✓ To varianto si že naredil.</p>' : ''}<div id="exp"></div></div></section>
    ${fold('ideja', '<b>Ideja otvoritve</b>', `${ideas(f)}${o[5] ? `<p><a href="${esc(book(o[5]))}" target="_blank" rel="noopener">Preberi več o tej varianti (v angleščini)</a></p>` : srcOf(f)}${mark(id, 'Ideja velja za celo družino. ' + status(f) + ' Opisi posameznih potez nastanejo samodejno iz položaja na deski.')}`)}`);
  view.querySelectorAll('[data-m]').forEach(b => b.onclick = () => play(id, b.dataset.m, side, () => viewOpening(i, side)));
  view.querySelectorAll('[data-side]').forEach(b => b.onclick = () => viewOpening(i, b.dataset.side));
  wireFlag(); stop = explorer($('.boardwrap'), $('#exp'), sans, side, { idea: 1 });
}
const VERDICT = [[3, 'Dobra poteza', 'good'], [8, 'Igralna poteza', 'good'], [13, 'Netočna poteza', 'meh'], [22, 'Napaka', 'bad'], [101, 'Huda napaka', 'bad']];
/** Prosto raziskovanje: po vsaki potezi razlaga, sodba in dobri odgovori. */
function explorer(host, out, sans, side, o = {}) {
  let cur = [...sans], ahead = o.ahead || [], alive = true, turn = 0; const seen = new Map();
  const bd = makeBoard(host, { fen: undefined, side, onMove: m => push(m.san), bar: true, path: () => cur });
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const evalAt = (fen, id) => { if (seen.has(fen)) return Promise.resolve(seen.get(fen)); return analyse(fen, 260000, true, 3, () => alive && id === turn).catch(() => undefined).then(r => { if (r) seen.set(fen, r); return r; }); };
  const why = (fen, san) => lessonMoves(fen)[san]?.t || describe(fen, san);
  const toSan = (fen, uci) => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  // ahead: poteze, ki jih puščica desno še lahko predvaja
  const push = san => { ahead = ahead[0] === san ? ahead.slice(1) : []; cur.push(san); draw(true); };
  const back = () => { if (cur.length) { ahead = [cur.at(-1), ...ahead]; cur.pop(); draw(); } };
  const forward = async () => {
    const id = turn, f = bd.chess.fen(); let s = ahead[0] || replies(f).moves[0]?.[0];
    if (!s && !bd.chess.isGameOver()) { const r = await evalAt(f, id); if (!alive || id !== turn) return; s = r?.pv[0] && toSan(f, r.pv[0]); }
    if (s) { ahead = ahead.slice(1); cur.push(s); draw(); }
  };
  const steps = document.createElement('div'); steps.className = 'steps';
  steps.innerHTML = '<button aria-label="Na začetek">«</button><button aria-label="Prejšnja poteza">‹</button><button aria-label="Naslednja poteza">›</button><button aria-label="Na konec">»</button>';
  const [first, prevB, nextB, lastB] = steps.children; host.after(steps);
  first.onclick = () => { ahead = [...cur, ...ahead]; cur = []; draw(); }; prevB.onclick = back; nextB.onclick = forward; lastB.onclick = () => { cur = [...cur, ...ahead]; ahead = []; draw(); };
  const keys = e => { if (e.target.matches?.('input,textarea')) return; if (e.key === 'ArrowLeft') back(); else if (e.key === 'ArrowRight') forward(); };
  addEventListener('keydown', keys);
  /** moved: poteza uporabnika; kick: nasprotnik naj začne; prior: ocena uporabnikove poteze pred odgovorom. */
  function draw(moved, kick, prior = '') {
    if (o.onEnd && !ahead.length && cur.length >= o.ahead.length) o.onEnd();
    const id = ++turn, st = line(cur), x = st.at(-1), fen = x ? x.fen : start, w = fen.split(' ')[1] === 'w', les = x && lessonMoves(x.before)[x.san];
    bd.set(fen, x && { from: x.uci.slice(0, 2), to: x.uci.slice(2, 4) }); bd.allow('both');
    const r = replies(fen), nm = nameOf(cur), pop = new Map(r.moves.map(([s, p, pt]) => [s, [p, pt]])), known = lessonMoves(fen);
    first.disabled = prevB.disabled = !cur.length; lastB.disabled = !ahead.length; nextB.disabled = bd.chess.isGameOver();
    const fam = nm ? family(nm) : o.fam, over = bd.chess.isGameOver();
    out.innerHTML = `${nm ? `<p class="sub"><a href="#o/${nm.i}">Odpri stran te variante</a></p>` : ''}
      <p class="trail">${esc(numbered(cur)) || 'Začetni položaj'}${ahead.length ? ` <span class="ahead">${esc(numbered([...cur, ...ahead]).split(' ').slice(numbered(cur).split(' ').filter(Boolean).length).join(' '))}</span>` : ''}</p>
      ${prior}${x ? `<div class="msg" id="mv" aria-live="polite"><p><b>${esc(numbered(cur).split(' ').at(-1))}</b> <span id="vd"></span></p><p>${esc(why(x.before, x.san))}</p><div id="more"></div>${les ? `<p class="sub">Iz lekcije <a href="#l/${les.L.id}">${esc(les.L.title)}: ${esc(les.title)}</a></p>` : ''}</div>` : ''}
      ${over ? `<p><b>${bd.chess.isCheckmate() ? 'Mat.' : 'Remi.'}</b></p>` : `<h2>Dobri odgovori ${w ? 'belega' : 'črnega'}</h2><div id="best"><p class="sub">Računam …</p></div>`}
      <div class="acts"><button data-f>Obrni desko</button></div>
      <label class="check"><input type="checkbox" id="auto" ${S.auto ? 'checked' : ''}> Nasprotnik odgovarja sam</label>
      ${r.moves.length ? fold('drugi', '<b>Kaj igrajo drugi</b>', `<ul class="reps">${r.moves.map(([s, p, pt]) => `<li><button data-s="${esc(s)}"><b>${esc(sl(s))}</b><span class="track"><i style="width:${p}%"></i></span><span>${p} %</span><span class="pt">beli ${pt} %</span></button></li>`).join('')}</ul><p class="sub">Iz ${r.n.toLocaleString('sl-SI')} partij igralcev 1500–2000 na Lichess. Desno je delež točk belega.</p>`) : ''}
      ${fam && !o.idea ? fold('nacrt', '<b>Načrt v tej otvoritvi</b>', ideas(fam)) : ''}`;
    wire();
    const yours = (moved || kick) && S.auto && !over && bd.chess.turn() !== side;
    if (yours) bd.allow(null);
    judge(id, x, fen, { over, known, pop, les, yours });
  }
  function wire() {
    out.querySelectorAll('[data-s]').forEach(b => b.onclick = () => push(b.dataset.s));
    const on = (s, f) => { const b = out.querySelector(s); if (b) b.onclick = f; };
    on('[data-f]', () => { side = side === 'w' ? 'b' : 'w'; bd.flip(side); draw(false, true); });
    out.querySelector('#auto').onchange = e => { S.auto = e.target.checked; save(); if (S.auto) draw(false, true); };
  }
  async function judge(id, x, fen, { over, known, pop, les, yours }) {
    const ok = () => alive && id === turn, w = fen.split(' ')[1] === 'w' ? 1 : -1;
    const now = over ? { cp: bd.chess.isCheckmate() ? -3000 : 0, top: [] } : await evalAt(fen, id); if (!ok()) return;
    if (!over) {
      const box = out.querySelector('#best');
      if (!now) box.innerHTML = '<p class="sub">Ocena ni na voljo. Poteze iz partij so v razdelku »Kaj igrajo drugi«.</p>';
      else {
        const tops = now.top.filter(t => chance(now.cp) - chance(t.cp) <= 8).map(t => [toSan(fen, t.pv[0]), t.cp * w, 0]);
        for (const [s, k] of Object.entries(known)) if (k.mine && !tops.some(t => t[0] === s)) tops.push([s, null, 1]);
        box.innerHTML = `<p class="sub">Stockfish: ${evalNum(now.cp * w)} ${evalText(now.cp * w)}</p><ul class="best">${tops.map(([s, cp, g]) => `<li><button class="row" data-s="${esc(s)}"><b>${esc(sl(s))}</b> <i>${cp === null ? 'iz lekcije' : evalNum(cp)}</i><span>${esc(why(fen, s))}${pop.has(s) ? ` Igra jo ${pop.get(s)[0]} % igralcev.` : ''}</span></button></li>`).join('')}</ul>`;
        box.querySelectorAll('[data-s]').forEach(b => b.onclick = () => push(b.dataset.s));
      }
    }
    const answer = () => { if (yours) setTimeout(() => { if (ok()) reply(fen, now, pop); }, 600); };
    if (!x || !now) return answer();
    const prev = await evalAt(x.before, id); if (!ok()) return; if (!prev) return answer();
    const loss = Math.max(0, chance(prev.cp) - chance(-now.cp)), best = toSan(x.before, prev.pv[0]), [, t, cls] = best === x.san ? VERDICT[0] : VERDICT.find(v => loss <= v[0]);
    const gambit = les?.mine && loss > 8, box = out.querySelector('#mv');
    box.className = 'msg ' + (gambit ? '' : cls); out.querySelector('#vd').textContent = best === x.san ? 'Najboljša poteza' : gambit ? 'Zavestno tveganje iz lekcije' : t;
    out.querySelector('#more').innerHTML = loss > 8 ? `${!over && now.pv[0] ? `<p>Najmočnejši odgovor je <b>${esc(sl(toSan(fen, now.pv[0])))}</b>. ${esc(why(fen, toSan(fen, now.pv[0])))}</p>` : ''}<p>Bolje je bilo <b>${esc(sl(best))}</b>. ${esc(why(x.before, best))}</p>` : best !== x.san && loss > 3 ? `<p>Računalnik ima rajši <b>${esc(sl(best))}</b>.</p>` : '';
    answer();
  }
  /** Odgovor nasprotnika: naključno po pogostosti v partijah, sicer najboljša poteza. */
  function reply(fen, now, pop) {
    let s = null, n = Math.random() * [...pop.values()].reduce((a, [p]) => a + p, 0);
    for (const [m, [p]] of pop) if ((n -= p) <= 0) { s = m; break; }
    s ||= now?.pv[0] && toSan(fen, now.pv[0]); if (!s) return bd.allow('both');
    const mv = out.querySelector('#mv'); let prior = '';
    if (mv) { mv.querySelectorAll('[id]').forEach(e => e.removeAttribute('id')); mv.removeAttribute('id'); mv.removeAttribute('aria-live'); mv.querySelector('p').prepend('Ti: '); prior = mv.outerHTML; }
    ahead = []; cur.push(s); draw(false, false, prior);
  }
  draw(false, o.start); return () => { alive = false; removeEventListener('keydown', keys); bd.destroy(); };
}
let trainSide = {};
const baseOf = a => a.reduce((m, o) => o[2].length < m.length ? o[2] : m, a[0][2]).split(' ');
/** #treniraj/<mapa> ali #treniraj/o/<varianta> */
function viewTrain(arg) {
  fams ||= FAMS(); const o = /^o\/\d+$/.test(arg) ? lib.o[+arg.slice(2)] : null, f = o ? folder(family(o)) : arg, a = fams.find(x => x[0] === f)?.[1]; if (!a) return viewOpenings();
  const base = o ? o[2].split(' ') : baseOf(a), side = trainSide[f] ||= inFolder(f)[0]?.side || (base.length % 2 ? 'w' : 'b');
  stop?.(); stop = null;
  swap(`<a class="back" href="${o ? '#o/' + o.i : '#f/' + encodeURIComponent(f)}">${esc(o ? variant(o) || slo(family(o)) : folderName(f))}</a><div class="seg"><button data-side="w" aria-pressed="${side === 'w'}">Igram belega</button><button data-side="b" aria-pressed="${side === 'b'}">Igram črnega</button></div><div id="tr"></div>`);
  view.querySelectorAll('[data-side]').forEach(b => b.onclick = () => { trainSide[f] = b.dataset.side; viewTrain(arg); });
  stop = train($('#tr'), { f, base, side, title: o ? variant(o) || slo(family(o)) : folderName(f), again: () => viewTrain(arg) });
}
/** Po koncu vaje: raziskovanje čez vajo, ki ob zaprtju ostane taka, kot je bila. */
free.open = (sans, side) => {
  closeFree?.(); const under = [...view.children], hid = under.filter(x => !x.hidden), y = scrollY, box = document.createElement('div');
  box.innerHTML = '<button class="link back">Nazaj na konec vaje</button><h1>Igraj naprej</h1><section class="ex"><div><div class="boardwrap"></div></div><div class="panel"></div></section>';
  hid.forEach(x => x.hidden = true); view.append(box); scrollTo(0, 0);
  const end = explorer(box.querySelector('.boardwrap'), box.querySelector('.panel'), sans, side, { start: true });
  closeFree = () => { closeFree = null; end(); box.remove(); hid.forEach(x => x.hidden = false); scrollTo(0, y); };
  box.querySelector('.back').onclick = () => closeFree();
};
/** Predogled vodene linije: puščici samo listata poteze, nič se ne beleži. */
function viewPreview(id) {
  const G = getLine(id); if (!G) return viewOpenings();
  const l = G.L.lines[+id.split('/')[1]], c = S.cards['l/' + id]?.card;
  swap(`<a class="back" href="#l/${G.L.id}">${esc(G.L.title)}</a><h1>${esc(l.title)}</h1>${l.goal ? `<p>${esc(l.goal)}</p>` : ''}${isDone(id) ? `<p class="sub">✓ Predelano${c ? `, naslednja ponovitev ${esc(new Date(c.due).toLocaleDateString('sl-SI'))}` : ''}</p>` : ''}
    <section class="ex"><div><div class="boardwrap"></div></div><div class="panel">${l.game ? '<p class="sub">Partija je samo za ogled. Listaj s puščicami in beri razlago, na pamet se je ni treba učiti.</p>' : modes()}<div id="exp"></div></div></section>`);
  view.querySelectorAll('[data-m]').forEach(b => b.onclick = () => play(id, b.dataset.m, undefined, () => viewPreview(id)));
  stop = explorer($('.boardwrap'), $('#exp'), [], G.side, { fam: G.L.opening.split(':')[0], ahead: G.steps.map(s => s.san), onEnd: l.game && (() => { (S.done ||= {})[id] = 1; save(); }) });
}
function viewExplore(f) {
  fams ||= FAMS(); const a = f && fams.find(x => x[0] === f)?.[1], base = a ? baseOf(a) : [];
  swap(`<a class="back" href="${a ? '#f/' + encodeURIComponent(f) : '#otvoritve'}">${a ? esc(folderName(f)) : 'Otvoritve'}</a><h1>Raziskuj</h1><section class="ex"><div><div class="boardwrap"></div></div><div class="panel" id="exp"></div></section>`);
  const L = a && inFolder(f)[0]; stop = explorer($('.boardwrap'), $('#exp'), base, L ? L.side : base.length % 2 || !a ? 'w' : 'b', { fam: a && family(a[0]), start: true });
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
  $('#us').onchange = e => { const v = e.target.value.trim(); if (v !== S.user) { if (job) { job.stop = true; job = null; } S.user = v; for (const [k, c] of Object.entries(S.cards)) if (c.type === 'err') delete S.cards[k]; S.games = {}; if (S.session) S.session.items = S.session.items.filter(x => x.done || S.cards[x.id] || x.k === 'puz' || x.k === 'line' || x.k === 'mind'); save(); } };
}

/* ---------- Usmerjanje ---------- */
const NAV = [['danes', 'Danes'], ['uganke', 'Uganke'], ['otvoritve', 'Otvoritve'], ['partije', 'Partije'], ['napredek', 'Napredek']];
const scrolled = new Map(); let last = '';
addEventListener('scroll', () => scrolled.set(location.hash, scrollY), { passive: true });
/** Vrnitev iz variante v mapo pokaže isto mesto na seznamu. */
function route() {
  const from = last; last = location.hash; show();
  if (/^#(f|l)\//.test(last) && /^#(o|p|treniraj|raziskuj)\//.test(from)) { const y = scrolled.get(last); if (y) scrollTo(0, y); }
}
function show() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'danes', [a, ...r] = h.split('/'), arg = r.join('/');
  if (a === 'vadba') { if (!view.querySelector('.ex')) { runSession(); } nav('danes'); return; }
  bar(null); nav({ o: 'otvoritve', f: 'otvoritve', l: 'otvoritve', deska: 'otvoritve', raziskuj: 'otvoritve', p: 'otvoritve', treniraj: 'otvoritve', g: 'partije', mize: 'danes' }[a] || a);
  ({ danes: viewToday, mize: () => viewMind(arg), uganke: viewPuzzles, otvoritve: viewOpenings, partije: viewGames, napredek: viewProgress, deska: () => viewExplore(), raziskuj: () => viewExplore(arg), p: () => viewPreview(arg), treniraj: () => viewTrain(arg), o: () => viewOpening(+arg), f: () => viewFamily(arg), l: () => viewLesson(arg), g: () => viewGame(arg) }[a] || viewToday)();
}
function nav(cur) { $('nav').innerHTML = NAV.map(([k, t]) => `<a href="#${k}" ${k === cur ? 'aria-current="page"' : ''}>${t}</a>`).join(''); }

(async () => {
  try {
    await load();
    const u = new URLSearchParams(location.search).get('u'); if (u && !S.user && /^[\w-]{2,30}$/.test(u)) { S.user = u; save(); }
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    await loadData();
    // vzorčne partije se ne ponavljajo; stare kartice postanejo kljukice
    for (const L of lessons) L.lines.forEach((l, i) => { const id = `${L.id}/${i}`; if (l.game && S.cards['l/' + id]) { delete S.cards['l/' + id]; (S.done ||= {})[id] = 1; save(); } if (l.game && S.session) S.session.items = S.session.items.filter(x => x.done || (x.id !== id && x.id !== 'l/' + id)); });
  } catch (e) { view.innerHTML = `<h1>Aplikacija se ni naložila</h1><p>Preveri povezavo in osveži stran. (${esc(e.message)})</p>`; return; }
  addEventListener('hashchange', route); route();
  if (S.user) sync();
  addEventListener('online', () => { if (S.user) sync(); });
  addEventListener('visibilitychange', () => { if (document.hidden) flush(); else if (S.user && !job && Date.now() - (S.synced || 0) > 36e5) sync(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
