import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_SECONDS } from "@/shared/api";

export interface Recording { mime: string; data: ArrayBuffer; seconds: number }
export type RecorderState = "starting" | "recording" | "denied" | "unsupported";
/** A tap on the wrong button is not a memo. */
const MIN_SECONDS = 0.7;
export const BARS = 48;
/** What one bar covers: short enough to see that it hears you. */
const BAR_SECONDS = 0.5;

/**
 * Records from the moment the page opens until `finish`, the time is up, or the page is left; every one of those
 * hands the sound to `onDone`. `discard` does too, marked as not kept, so that it can still be taken back.
 */
export function useRecorder(onDone: (r: Recording | null, kept: boolean) => void) {
  const [state, setState] = useState<RecorderState>("starting");
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const stop = useRef<(keep: boolean) => void>(() => {});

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
      const stayAwake = () => { if (!document.hidden && rec.state === "recording") navigator.wakeLock?.request("screen").then((l) => { if (rec.state === "recording") awake = l; else void l.release(); }, () => {}); };
      const chunks: Blob[] = [];
      const startedAt = performance.now();
      const elapsed = () => (performance.now() - startedAt) / 1000;
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const wave = new Uint8Array(analyser.fftSize);
      const heights: number[] = [];

      let keep = true;
      let length = 0;
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", stayAwake);
        void awake?.release();
        stream.getTracks().forEach((t) => t.stop());
        void context.close();
        const blob = new Blob(chunks);
        done.current(length >= MIN_SECONDS && blob.size ? { mime: (rec.mimeType || type || "audio/mp4").split(";")[0], data: await blob.arrayBuffer(), seconds: length } : null, keep);
      };
      stop.current = (k) => { if (rec.state === "inactive") return; keep = k; length = elapsed(); rec.stop(); };
      const timer = setInterval(() => {
        analyser.getByteTimeDomainData(wave);
        const peak = wave.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 128;
        const s = elapsed();
        // Each bar shows the loudest moment in it, and the latest ones are shown.
        const slot = Math.floor(s / BAR_SECONDS);
        while (heights.length <= slot) heights.push(0);
        heights[slot] = Math.max(heights[slot], Math.sqrt(peak));
        setLevels(heights.slice(-BARS));
        setSeconds(Math.min(s, MAX_SECONDS));
        if (s >= MAX_SECONDS) stop.current(true);
      }, 100);
      // A phone call or a locked screen can end the microphone; keep what was said.
      stream.getTracks().forEach((t) => { t.onended = () => stop.current(true); });
      rec.start(1000);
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

  return { state, seconds, levels, finish: useCallback(() => stop.current(true), []), discard: useCallback(() => stop.current(false), []) };
}
