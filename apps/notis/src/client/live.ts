import { useEffect, useRef, useState } from "react";
import { settle } from "@/shared/live";
import { sendLive } from "./api";

/** Words that have come; `rest` may still change. */
export interface Live { sure: string; rest: string }
const PAUSE_MS = 1200;
/** Failed tries in a row, each after a longer wait: another memo may be being written down. Then the memo is only recorded, as when there is no connection. */
const GIVE_UP = 5;

const LAST = "notis:live";
/** How long the words took the last time someone spoke, in ms; null = none came. Undefined = never tried on this phone. */
export const lastLive = (): number | null | undefined => { try { const v = localStorage.getItem(LAST); return v === null ? undefined : (JSON.parse(v) as number | null); } catch { return undefined; } };
const remember = (ms: number | null) => { try { localStorage.setItem(LAST, JSON.stringify(ms)); } catch { /* storage blocked */ } };

/**
 * Asks for the words of a memo while it is being recorded: all of it so far, one question at a time, and with a rest
 * as long as the answer took, so that a slow server gets fewer questions instead of a queue.
 */
export function useLive(recording: boolean, soFar: () => Blob | null, onWords: (l: Live) => void) {
  const words = useRef(onWords);
  useEffect(() => { words.current = onWords; });
  useEffect(() => {
    if (!recording) return;
    const over = new AbortController();
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const took: number[] = [];
    let failed = 0;
    void (async () => {
      let [before, size] = ["", 0];
      await wait(PAUSE_MS);
      while (!over.signal.aborted && failed < GIVE_UP) {
        const sound = soFar();
        if (!sound || sound.size === size) { await wait(300); continue; }
        size = sound.size;
        const asked = performance.now();
        let rest: number;
        try {
          const text = await sendLive(sound, over.signal);
          if (over.signal.aborted) return;
          failed = 0;
          took.push(performance.now() - asked);
          rest = Math.max(PAUSE_MS, took.at(-1)!);
          // Silence so far: still listening.
          if (text) words.current(settle(before, text));
          before = text;
        } catch { rest = PAUSE_MS * 2 ** ++failed; }
        await wait(rest);
      }
    })();
    return () => {
      over.abort();
      if (took.length) remember(Math.round(took.reduce((a, b) => a + b, 0) / took.length));
      else if (failed) remember(null);
    };
  }, [recording, soFar]);
}

/** Read once, when the page opens. */
export const useLastLive = () => useState(lastLive)[0];
