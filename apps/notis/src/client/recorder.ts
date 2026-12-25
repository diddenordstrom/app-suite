import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_SECONDS } from "@/shared/api";

export interface Recording { mime: string; data: ArrayBuffer; seconds: number }
export type RecorderState = "starting" | "recording" | "paused" | "denied" | "unsupported";
/** A tap on the wrong button is not a memo. */
const MIN_SECONDS = 0.7;
/** How long the screen is kept on for someone who has paused; after that it may go dark to spare the battery. */
const PAUSED_AWAKE_MS = 2 * 60_000;

/**
 * Records from the moment the page opens until `finish`, the time is up, or the page is left; every one of those
 * hands the sound to `onDone`. A pause leaves no silence behind: neither the sound nor the time goes on.
 * `discard` does too, marked as not kept, so that it can still be taken back.
 */
export function useRecorder(onDone: (r: Recording | null, kept: boolean) => void) {
  const [state, setState] = useState<RecorderState>("starting");
  const [seconds, setSeconds] = useState(0);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const stop = useRef<(keep: boolean) => void>(() => {});
  const pause = useRef(() => {});
  const loudness = useRef<() => number>(() => 0);

  useEffect(() => {
    let gone = false;
    let cleanup = () => {};
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setState("unsupported");
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: false } }); } catch { if (!gone) setState("denied"); return; }
      if (gone) return stream.getTracks().forEach((t) => t.stop());

      const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64_000 });
      // Speaking for minutes without touching the screen would let it lock, and a locked iPhone stops the microphone.
      let awake: WakeLockSentinel | undefined;
      let sleepy: ReturnType<typeof setTimeout> | undefined;
      const letSleep = () => { void awake?.release(); awake = undefined; };
      const stayAwake = () => { if (awake && !awake.released) return; if (!document.hidden && rec.state === "recording") navigator.wakeLock?.request("screen").then((l) => { if (rec.state === "recording") awake = l; else void l.release(); }, () => {}); };
      const chunks: Blob[] = [];
      let [before, since] = [0, performance.now()];
      const elapsed = () => before + (rec.state === "recording" ? (performance.now() - since) / 1000 : 0);
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const wave = new Uint8Array(analyser.fftSize);
      // Asked for by what draws it, as often as it draws. The root brings quiet speech up.
      loudness.current = () => {
        if (rec.state !== "recording") return 0;
        analyser.getByteTimeDomainData(wave);
        return Math.sqrt(wave.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 128);
      };

      let keep = true;
      let length = 0;
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", stayAwake);
        clearTimeout(sleepy);
        letSleep();
        loudness.current = () => 0;
        stream.getTracks().forEach((t) => t.stop());
        void context.close();
        const blob = new Blob(chunks);
        done.current(length >= MIN_SECONDS && blob.size ? { mime: (rec.mimeType || type || "audio/mp4").split(";")[0], data: await blob.arrayBuffer(), seconds: length } : null, keep);
      };
      stop.current = (k) => { if (rec.state === "inactive") return; keep = k; length = elapsed(); rec.stop(); };
      const timer = setInterval(() => {
        const s = elapsed();
        // Whole seconds, so that the page is only drawn again when there is something new to show.
        setSeconds(Math.min(Math.floor(s), MAX_SECONDS));
        if (s >= MAX_SECONDS) stop.current(true);
      }, 200);
      pause.current = () => {
        if (rec.state === "recording") {
          before = elapsed();
          rec.pause();
          sleepy = setTimeout(letSleep, PAUSED_AWAKE_MS);
          setState("paused");
        } else if (rec.state === "paused") {
          clearTimeout(sleepy);
          rec.resume();
          since = performance.now();
          void context.resume();
          stayAwake();
          setState("recording");
        }
      };
      // A phone call or a locked screen can end the microphone; keep what was said.
      stream.getTracks().forEach((t) => { t.onended = () => stop.current(true); });
      rec.start(1000);
      since = performance.now();
      stayAwake();
      // The browser lets go of the lock when the app is out of sight.
      document.addEventListener("visibilitychange", stayAwake);
      setState("recording");
      const onHide = () => stop.current(true);
      window.addEventListener("pagehide", onHide);
      cleanup = () => { window.removeEventListener("pagehide", onHide); stop.current(true); };
    })();
    return () => { gone = true; cleanup(); };
  }, []);

  return { state, seconds, /** How loud it is now, 0 to 1. */ level: useCallback(() => loudness.current(), []), /** Pauses, or goes on. */ pause: useCallback(() => pause.current(), []), finish: useCallback(() => stop.current(true), []), discard: useCallback(() => stop.current(false), []) };
}
