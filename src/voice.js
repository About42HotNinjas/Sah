// Glas telefona: najprej slovenski, sicer soroden. Če ga ni, vaje tečejo z napisi.
import { S } from './store.js';
const syn = globalThis.speechSynthesis; let voice = null, kept;
function pick() { const vs = syn?.getVoices() || [], by = re => vs.find(v => re.test(v.lang)); voice = by(/^sl\b/i) || by(/^sl_/i) || by(/^(hr|bs|sr)([-_]|$)/i) || null; }
pick(); syn?.addEventListener?.('voiceschanged', pick);
/** 'sl', 'hr' (soroden jezik) ali null. */
export const voiceKind = () => { if (!voice) pick(); return !voice ? null : /^sl/i.test(voice.lang) ? 'sl' : 'hr'; };
export const talks = () => !!voiceKind() && !S.mute;
export const hush = () => syn?.cancel();
/** Izgovori in počaka do konca. Vrne false, če glasu ni ali je spodletelo. */
export function speak(text) {
  if (!talks()) return Promise.resolve(false);
  syn.cancel();
  return new Promise(ok => {
    const u = kept = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; u.rate = .9;
    const t = setTimeout(() => ok(false), 2500 + text.length * 130);
    u.onend = () => { clearTimeout(t); ok(true); }; u.onerror = () => { clearTimeout(t); ok(false); }; syn.speak(u);
  });
}
