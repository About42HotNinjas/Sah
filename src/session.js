import { S, save, due } from './store.js';
import { dayKey, line } from './util.js';
import { puzzles, lessons } from './data.js';
import { THEMES } from './games.js';
import { dailyDrills } from './blind.js';

const PLAN = { 10: [5, 3, 1, 1, 1], 20: [10, 6, 1, 2, 1], 40: [20, 12, 2, 4, 2] };
/** Kateri motivi so uporabniku najbolj potrebni, po napakah iz partij. */
export function weakThemes() {
  const n = {}; for (const c of Object.values(S.cards)) if (c.type === 'err') for (const t of THEMES[c.e.type] || []) n[t] = (n[t] || 0) + 1;
  return Object.keys(n);
}
export function pickPuzzles(n, avoid = new Set()) {
  const weak = new Set(weakThemes()), out = [];
  for (let w = 100; out.length < n && w <= 900; w += 100) {
    const pool = puzzles.filter(p => Math.abs(p[3] - (S.rating - 120)) <= w && !S.seen[p[0]] && !avoid.has(p[0]));
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const hit = pool.filter(p => p[4].split(' ').some(t => weak.has(t))), rest = pool;
    for (const p of [...hit.slice(0, Math.ceil(n / 2)), ...rest]) if (out.length < n && !avoid.has(p[0])) { avoid.add(p[0]); out.push(p); }
  }
  return out;
}
/** Lekcije po vrsti pomembnosti: najprej otvoritve, ki jih uporabnik igra in v njih izgublja. */
export function lessonOrder() {
  const games = Object.values(S.games);
  return lessons.map((L, k) => {
    const ls = L.lines.map(l => l.moves.map(m => m[0]));
    let w = 0, n = 0;
    for (const g of games) if (g.side === L.side && g.sans) {
      const same = Math.max(...ls.map(l => { let i = 0; while (i < l.length && l[i] === g.sans[i]) i++; return i; }));
      if (same >= (L.id === 'bird' ? 1 : 2)) { n++; w += 1 + 2 * (1 - g.res); }
    }
    return { L, n, w: w - k / 1000 };
  }).sort((a, b) => b.w - a.w);
}
export function nextLines(n) {
  const out = []; for (const { L } of lessonOrder()) L.lines.forEach((l, i) => { const id = `${L.id}/${i}`; if (!l.game && !S.cards['l/' + id] && out.length < n) out.push(id); });
  return out;
}
export const newErrors = n => Object.entries(S.cards).filter(([, c]) => c.type === 'err' && !c.card)
  .sort((a, b) => (S.games[b[1].e.game]?.t || 0) - (S.games[a[1].e.game]?.t || 0) || b[1].e.drop - a[1].e.drop).slice(0, n).map(([id]) => id);

export const PARTS = [['rev', 'Ponavljanje', 'Stvari, ki jih je čas osvežiti'], ['puz', 'Uganke', 'Taktika na tvoji ravni'], ['mind', 'Šahovnica v glavi', 'Predstavljanje brez figur'], ['line', 'Otvoritev', 'Nova linija z idejami'], ['err', 'Tvoje napake', 'Položaji iz tvojih partij']];
export function today() {
  const d = dayKey();
  if (S.session?.d !== d || S.session.min !== S.minutes) {
    const old = S.session?.d === d ? S.session.items.filter(x => x.done) : [];
    const [r, p, l, e, m] = PLAN[S.minutes], cut = (k, a) => a.slice(0, Math.max(0, a.length - old.filter(x => x.k === k).length));
    const items = [...cut('rev', due().slice(0, r)).map(id => ({ k: 'rev', id })), ...cut('puz', pickPuzzles(p)).map(x => ({ k: 'puz', id: x[0] })),
      ...cut('mind', dailyDrills(m)).map(id => ({ k: 'mind', id })), ...cut('line', nextLines(l)).map(id => ({ k: 'line', id })), ...cut('err', newErrors(e)).map(id => ({ k: 'err', id }))];
    S.session = { d, min: S.minutes, items: [...old, ...items] }; save();
  }
  const s = S.session, want = PLAN[S.minutes][3], have = s.items.filter(x => x.k === 'err');
  if (!s.items.some(x => x.k === 'mind')) { s.items.push(...dailyDrills(PLAN[S.minutes][4]).map(id => ({ k: 'mind', id }))); save(); }
  if (have.length < want) { // napake, ki jih je analiza našla šele danes
    const used = new Set(have.map(x => x.id)); const add = newErrors(want + used.size).filter(id => !used.has(id)).slice(0, want - have.length);
    if (add.length) { s.items.push(...add.map(id => ({ k: 'err', id }))); save(); }
  }
  return s;
}
