/** Develops photos, and washes colour onto paper, away from the page. */
import type { Painting } from "@/shared/paint";
import { develop, type Work } from "@/shared/photo";
import { wash, type Wash } from "@/shared/sky";

export type PhotoAsk = { id: number; cut: Painting; work: Work } | { id: number; wash: Wash };
export type PhotoAnswer = { id: number; painting: Painting } | { id: number; error: string };

self.onmessage = ({ data }: MessageEvent<PhotoAsk>) => {
  const { id } = data;
  try {
    const painting = "wash" in data ? wash(data.wash) : develop(data.cut, data.work);
    self.postMessage({ id, painting } satisfies PhotoAnswer, { transfer: [painting.data.buffer] });
  } catch (e) {
    self.postMessage({ id, error: String(e) } satisfies PhotoAnswer);
  }
};
