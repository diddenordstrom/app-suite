import { useEffect, useState } from "react";
import type { Grid } from "@/shared/heights";
import type { Dark, Painting } from "@/shared/paint";
import type { PlaceId } from "@/shared/places";
import type { Answer, Ask, Wish } from "./paint.worker";

export interface Painted { painting: Painting; dark: Dark }
let worker: Worker | null = null, last = 0;
const known = new Set<PlaceId>(), waiting = new Map<number, { done: (p: Painted) => void; fail: (e: Error) => void }>();

/** Paints one wish; `perCm` is how fine, in dots for each of the page's 50 centimetres across. */
export function painted(wish: Wish, grid: Grid, perCm: number): Promise<Painted> {
  if (!worker) {
    worker = new Worker(new URL("./paint.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      const who = waiting.get(data.id);
      waiting.delete(data.id);
      if ("error" in data) who?.fail(new Error(data.error));
      else who?.done(data);
    };
    worker.onerror = (e) => { for (const w of waiting.values()) w.fail(new Error(e.message)); waiting.clear(); worker?.terminate(); worker = null; known.clear(); };
  }
  const ask: Ask = { id: ++last, wish, perCm, grid: known.has(wish.place) ? undefined : grid };
  known.add(wish.place);
  return new Promise((done, fail) => { waiting.set(ask.id, { done, fail }); worker!.postMessage(ask); });
}

/** The painting for a wish. While a new one is being made the one before stays; of many wishes in a row only the last is painted. */
export function usePainting(wish: Wish, grid: Grid | null): { now: Painted | null; busy: boolean; failed: boolean } {
  const key = JSON.stringify(wish), [got, setGot] = useState<{ key: string; now: Painted | null; failed: boolean }>({ key: "", now: null, failed: false });
  useEffect(() => {
    if (!grid) return;
    let here = true;
    const soon = setTimeout(() => {
      painted(JSON.parse(key) as Wish, grid, 18).then((now) => here && setGot({ key, now, failed: false }), (e: unknown) => { console.error(e); if (here) setGot((g) => ({ key, now: g.now, failed: true })); });
    }, 30);
    return () => { here = false; clearTimeout(soon); };
  }, [key, grid]);
  return { now: got.now, busy: got.key !== key, failed: got.failed && got.key === key };
}
