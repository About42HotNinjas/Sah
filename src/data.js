import { key, line } from './util.js';
export let puzzles = [], lib = { o: [], f: {} }, tree = {}, lessons = [], names = {};
export const byPos = new Map(), pById = new Map(), bySan = new Map();
const get = async f => { const r = await fetch('data/' + f); if (!r.ok) throw new Error(f); return r.json(); };
export async function loadData() {
  let n; [puzzles, lib, tree, lessons, n] = await Promise.all(['puzzles.json', 'lib.json', 'tree.json', 'lessons.json', 'names.json'].map(get));
  puzzles.forEach(p => pById.set(p[0], p)); useData({ lib, names: n });
}
export function useData(d) { lib = d.lib; names = d.names; lib.o.forEach((o, i) => { o.i = i; bySan.set(o[2], o); }); }
export const family = o => o[1].split(':')[0];
export const variant = o => o[1].split(':').slice(1).join(':').trim();
export const slo = f => lib.f[f]?.[0] || f;
/** Najgloblja poimenovana otvoritev za zaporedje potez. */
export function nameOf(sans) {
  const st = line(sans.slice(0, 40));
  for (let n = st.length; n > 0; n--) { const o = bySan.get(sans.slice(0, n).join(' ')) || lib.o[names[key(st[n - 1].fen)]]; if (o) return o; }
  return null;
}
/** Seznam [poteza, % partij, % točk belega] ali prazen. */
export function replies(fen) { const t = tree[key(fen)]; return t ? { n: t.at(-1), moves: t.slice(0, -1) } : { n: 0, moves: [] }; }
/** Mapa otvoritve: sprejeti in odklonjeni gambit sodita k osnovni otvoritvi. */
export const folder = f => { const b = f.replace(/ (Accepted|Declined|Refused)\b.*$/, ''); return b; };
export const folderName = b => lib.f[b] ? lib.f[b][0] : (slo(Object.keys(lib.f).find(f => folder(f) === b) || b).replace(/[,]? (sprejeti|odklonjeni|zavrnjeni|sprejet|odklonjen|zavrnjen)$/i, ''));
let notes;
/** Razlage potez iz lekcij po položaju, da veljajo tudi pri drugem vrstnem redu potez. */
export function lessonMoves(fen) {
  if (!notes) {
    notes = new Map();
    for (const L of lessons) L.lines.forEach((l, i) => line(l.moves.map(m => m[0])).forEach((s, k) => {
      const at = notes.get(key(s.before)) || notes.set(key(s.before), {}).get(key(s.before)), t = l.moves[k][1];
      const mine = (s.color === L.side && !l.game) || at[s.san]?.mine;
      if (!at[s.san] || at[s.san].t.length < t.length) at[s.san] = { t, id: `${L.id}/${i}`, title: l.title, L }; at[s.san].mine = mine;
    }));
  }
  return notes.get(key(fen)) || {};
}
export const lessonLine = id => { const [l, i] = id.split('/'), L = lessons.find(x => x.id === l); return L && L.lines[i] ? { L, line: L.lines[i], i: +i } : null; };
/** Enoten opis linije za vadbo: 'bird/0' iz lekcij ali 'o/123' iz knjižnice. */
export function getLine(id, side) {
  if (id.startsWith('o/')) {
    const o = lib.o[+id.slice(2)]; if (!o) return null;
    const sans = o[2].split(' ');
    return { id, title: o[1], side: side || (sans.length % 2 ? 'w' : 'b'), steps: line(sans), notes: null, src: [] };
  }
  const x = lessonLine(id); if (!x) return null;
  return { id, title: `${x.L.title}: ${x.line.title}`, side: x.L.side, goal: x.line.goal, L: x.L, steps: line(x.line.moves.map(m => m[0])), notes: x.line.moves.map(m => m[1]), src: x.L.src };
}
