import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_SECONDS } from "@/shared/api";

export interface Recording { mime: string; data: ArrayBuffer; seconds: number }
export type RecorderState = "starting" | "recording" | "denied" | "unsupported";
/** A tap on the wrong button is not a memo. */
const MIN_SECONDS = 0.7;
export const BARS = 48;

/**
 * Records from the moment the page opens until `finish`, the minute is up, or the page is left; every one of those
 * hands the sound to `onDone`. `discard` does too, marked as not kept, so that it can still be taken back.
 */
export function useRecorder(onDone: (r: Recording | null, kept: boolean) => void) {
  const [state, setState] = useState<RecorderState>("starting");
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const stop = useRef<(keep: boolean) => void>(() => {});
  const sofar = useRef<() => Blob | null>(() => null);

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
      sofar.current = () => (chunks.length && rec.state === "recording" ? new Blob(chunks, { type: (rec.mimeType || type || "audio/mp4").split(";")[0] }) : null);
      rec.onstop = async () => {
        clearInterval(timer);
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
        // One bar per slot of the minute; each shows the loudest moment in it.
        const slot = Math.min(BARS - 1, Math.floor((s / MAX_SECONDS) * BARS));
        while (heights.length <= slot) heights.push(0);
        heights[slot] = Math.max(heights[slot], Math.sqrt(peak));
        setLevels([...heights]);
        setSeconds(Math.min(s, MAX_SECONDS));
        if (s >= MAX_SECONDS) stop.current(true);
      }, 100);
      // A phone call or a locked screen can end the microphone; keep what was said.
      stream.getTracks().forEach((t) => { t.onended = () => stop.current(true); });
      rec.start(1000);
      setState("recording");
      const onHide = () => stop.current(true);
      window.addEventListener("pagehide", onHide);
      cleanup = () => { window.removeEventListener("pagehide", onHide); stop.current(true); };
    })();
    return () => { gone = true; cleanup(); };
  }, []);

  return { state, seconds, levels, finish: useCallback(() => stop.current(true), []), discard: useCallback(() => stop.current(false), []), /** What is recorded so far; null when it is not recording. */ soFar: useCallback(() => sofar.current(), []) };
}
