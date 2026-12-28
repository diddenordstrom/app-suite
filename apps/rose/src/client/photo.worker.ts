/** Develops photos away from the page. */
import type { Painting } from "@/shared/paint";
import { develop, type Work } from "@/shared/photo";

export interface PhotoAsk { id: number; cut: Painting; work: Work }
export type PhotoAnswer = { id: number; painting: Painting } | { id: number; error: string };

self.onmessage = ({ data: { id, cut, work } }: MessageEvent<PhotoAsk>) => {
  try {
    const painting = develop(cut, work);
    self.postMessage({ id, painting } satisfies PhotoAnswer, { transfer: [painting.data.buffer] });
  } catch (e) {
    self.postMessage({ id, error: String(e) } satisfies PhotoAnswer);
  }
};
