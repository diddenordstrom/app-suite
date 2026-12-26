import { useEffect, useState, useSyncExternalStore } from "react";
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

export function startTimer(t: Omit<Timer, "end" | "quiet">, seconds: number): void {
  wakeSound();
  set([...timers.filter((x) => x.id !== t.id), { ...t, end: Date.now() + seconds * 1000, quiet: false }].sort((a, b) => a.end - b.end));
}
export const stopTimer = (id: string): void => set(timers.filter((t) => t.id !== id));
export const addMinute = (id: string): void => { wakeSound(); set(timers.map((t) => (t.id === id ? { ...t, end: Math.max(t.end, Date.now()) + 60_000, quiet: false } : t)).sort((a, b) => a.end - b.end)); };

let sound: AudioContext | null = null;
/** Browsers give sound only after a tap, so it is asked for when a timer is started. */
function wakeSound() {
  try {
    // An iPhone with the ring switch off would keep quiet otherwise.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    sound ??= new AudioContext();
    void sound.resume();
  } catch { /* the bar on the screen still tells */ }
}
function ring() {
  navigator.vibrate?.([300, 150, 300]);
  if (!sound || sound.state !== "running") return;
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
  if (!timers.some((t) => !t.quiet)) { clearInterval(ticking); ticking = undefined; return; }
  ticking ??= setInterval(() => {
    const now = Date.now(), over = timers.filter((t) => !t.quiet && t.end <= now);
    if (over.some((t) => now - t.end < RING_MS)) ring();
    if (over.some((t) => now - t.end >= RING_MS)) set(timers.map((t) => (now - t.end >= RING_MS ? { ...t, quiet: true } : t)));
  }, 1500);
}
watch();
