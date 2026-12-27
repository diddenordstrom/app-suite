import { useEffect, useState, useSyncExternalStore } from "react";
import { dropTimer, putTimer } from "./api";
import { load, save } from "./keep";

/** Kitchen timers. They are kept on the phone as the time they end, so they go on through a reload and other pages. */
export interface Timer { id: string; recipe: number; title: string; step: number; end: number; /** Has rung out, or been heard. */ quiet: boolean }

const KEPT = "recept:timers";
const RING_MS = 60_000;
let timers: Timer[] = (load<Timer[]>(KEPT) ?? []).filter((t) => t.end > Date.now() - 3600_000);
const listeners = new Set<() => void>();
const set = (next: Timer[]) => { timers = next; save(KEPT, next); for (const l of listeners) l(); watch(); };
export const useTimers = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => timers);

/** The time, told every half second while something is counting. */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** One after the other, so that a minute more never gets there before the start. Without a connection the phone's own ringing is what there is. */
let line: Promise<unknown> = Promise.resolve();
const tell = (what: () => Promise<unknown>) => { line = line.then(what).catch(() => { /* told again when the app is back */ }); };
const tellOf = (id: string) => tell(async () => { const t = timers.find((x) => x.id === id), left = t ? t.end - Date.now() : 0; if (t && left > 0) await putTimer(t.id, t.recipe, t.step, left); });

export function startTimer(t: Omit<Timer, "end" | "quiet">, seconds: number): void {
  wakeSound();
  set([...timers.filter((x) => x.id !== t.id), { ...t, end: Date.now() + seconds * 1000, quiet: false }].sort((a, b) => a.end - b.end));
  tellOf(t.id);
}
export const stopTimer = (id: string): void => { set(timers.filter((t) => t.id !== id)); tell(() => dropTimer(id)); };
/** Another time left for one that is going, or that has run out. */
export function setTimer(id: string, seconds: number): void {
  wakeSound();
  set(timers.map((t) => (t.id === id ? { ...t, end: Date.now() + Math.min(seconds, 24 * 3600) * 1000, quiet: false } : t)).sort((a, b) => a.end - b.end));
  tellOf(id);
}
export const addMinute = (id: string): void => { const t = timers.find((x) => x.id === id); if (t) setTimer(id, Math.max(0, t.end - Date.now()) / 1000 + 60); };

let sound: AudioContext | null = null;
/** "playback" is heard on an iPhone with the ring switch off, but stops the music in another app, which when it goes on again takes the sound from us. So only while ringing. */
function session(type: "playback" | "ambient") {
  const s = (navigator as { audioSession?: { type: string } }).audioSession;
  if (s && s.type !== type) s.type = type;
}
/** Browsers give sound only after a tap, so it is asked for when a timer is started. */
function wakeSound() {
  try {
    session("ambient");
    sound ??= new AudioContext();
    if (sound.state !== "running") sound.resume().catch(() => {});
  } catch { /* the bar on the screen still tells */ }
}
/** An iPhone takes the sound away when the app is put away or something else plays, and a reload loses it: it is asked for again on the way back and at every tap. */
const again = () => { if (timers.some((t) => !t.quiet)) wakeSound(); };
document.addEventListener("click", again);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (sound) again(); for (const t of timers) tellOf(t.id); } });
window.addEventListener("online", () => { for (const t of timers) tellOf(t.id); });

function ring() {
  navigator.vibrate?.([300, 150, 300]);
  if (!sound) return;
  try { session("playback"); } catch { /* as it is */ }
  // Tried again at the next ring, a second and a half from now.
  if (sound.state !== "running") return void sound.resume().catch(() => {});
  for (const [i, pitch] of [880, 1175, 880].entries()) {
    const at = sound.currentTime + i * 0.22, tone = sound.createOscillator(), level = sound.createGain();
    tone.frequency.value = pitch;
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    tone.connect(level).connect(sound.destination);
    tone.start(at);
    tone.stop(at + 0.21);
  }
}

let ticking: ReturnType<typeof setInterval> | undefined;
/** Rings for a minute, or until it is stopped. One that ran out while the app was put away long ago only shows it. */
function watch() {
  if (!timers.some((t) => !t.quiet)) { clearInterval(ticking); ticking = undefined; if (sound) session("ambient"); return; }
  ticking ??= setInterval(() => {
    const now = Date.now(), over = timers.filter((t) => !t.quiet && t.end <= now);
    if (over.some((t) => now - t.end < RING_MS)) ring();
    if (over.some((t) => now - t.end >= RING_MS)) set(timers.map((t) => (now - t.end >= RING_MS ? { ...t, quiet: true } : t)));
  }, 1500);
}
watch();
