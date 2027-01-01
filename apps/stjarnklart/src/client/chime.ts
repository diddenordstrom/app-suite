/** A faint sound when something is lit, since an iPhone can't buzz for a web app. Off in Settings, and with the phone's own silent switch. */
const KEY = "sound";
export const soundOn = () => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
export const setSound = (on: boolean) => { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* blocked */ } };
let audio: AudioContext | null = null;
/** From a tap: a phone lets nothing sound that wasn't asked for with a finger. */
export function wakeSound() {
  if (!soundOn() || typeof AudioContext === "undefined") return;
  audio ??= new AudioContext();
  void audio.resume().catch(() => {});
}
export function chime() {
  if (!soundOn() || audio?.state !== "running") return;
  const now = audio.currentTime;
  [392, 587.33, 783.99].forEach((hz, i) => {
    const tone = audio!.createOscillator(), loud = audio!.createGain(), at = now + i * 0.16;
    tone.frequency.value = hz;
    loud.gain.setValueAtTime(0, at); loud.gain.linearRampToValueAtTime(0.07, at + 0.03); loud.gain.exponentialRampToValueAtTime(0.0005, at + 1.4);
    tone.connect(loud).connect(audio!.destination); tone.start(at); tone.stop(at + 1.5);
  });
}
