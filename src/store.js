import { fsrs, createEmptyCard, Rating, TypeConvert } from 'ts-fsrs';
import { dayKey, addDays, gameId } from './util.js';

const F = fsrs({ enable_short_term: false, enable_fuzz: true, request_retention: 0.88, maximum_interval: 365 });
const fresh = () => ({ v: 1, user: '', rating: 1600, tries: 0, minutes: 20, cards: {}, seen: {}, days: {}, games: {}, flags: [], lines: {}, session: null, lastBackup: null, auto: true, best: true });
export let S = fresh();
let db, timer;

const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('sah', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
/** Starejši zapisi so partije vodili po naslovu; zdaj po času konca in nasprotniku. */
export function migrate(s) {
  for (const [k, g] of Object.entries(s.games)) {
    const id = gameId(g.t, g.opp); if (k === id) continue;
    delete s.games[k]; s.games[id] ||= { ...g, id };
    for (const c of Object.values(s.cards)) if (c.type === 'err' && c.e.game === k) c.e.game = id;
  }
  return s;
}
export async function load() {
  db = await open();
  const v = await new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get('state'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  if (v) S = migrate(Object.assign(fresh(), v));
  navigator.storage?.persist?.();
}
export function flush() {
  clearTimeout(timer); timer = null;
  return new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(S, 'state'); t.oncomplete = ok; t.onerror = () => no(t.error); });
}
export function save() { if (!timer) timer = setTimeout(flush, 250); }
export function restore(o) {
  if (!o || typeof o !== 'object' || !o.cards || !o.days) throw new Error('oblika');
  S = migrate(Object.assign(fresh(), o)); return flush();
}

/** Zabeleži odgovor. ok: pravilno, hint: s pomočjo. */
export function grade(id, data, ok, hint, now = new Date()) {
  const c = S.cards[id] || (S.cards[id] = { ...data, card: null });
  const card = c.card ? TypeConvert.card(c.card) : createEmptyCard(now);
  const next = F.next(card, now, ok ? (hint ? Rating.Hard : Rating.Good) : Rating.Again).card;
  c.card = JSON.parse(JSON.stringify(next)); save();
  return c;
}
export function due(now = new Date()) {
  const end = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), 1);
  return Object.entries(S.cards).filter(([, c]) => c.card && new Date(c.card.due) < end)
    .sort((a, b) => new Date(a[1].card.due) - new Date(b[1].card.due)).map(([id]) => id);
}
export function log(kind, ok) {
  const d = S.days[dayKey()] || (S.days[dayKey()] = { n: 0, ok: 0, kinds: {} });
  d.n++; if (ok) d.ok++; d.kinds[kind] = (d.kinds[kind] || 0) + 1; save();
}
export function ratePuzzle(p, ok) {
  const e = 1 / (1 + 10 ** ((p - S.rating) / 400));
  S.rating = Math.round(S.rating + (S.tries < 20 ? 40 : 18) * ((ok ? 1 : 0) - e)); S.tries++; save();
}
export function streak() {
  let n = 0, d = new Date();
  if (!S.days[dayKey(d)]?.n) d = addDays(d, -1);
  while (S.days[dayKey(d)]?.n) { n++; d = addDays(d, -1); }
  return n;
}
