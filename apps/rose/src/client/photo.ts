import type { Painting } from "@/shared/paint";
import { boxOf, type Box, type Work } from "@/shared/photo";
import type { Wash } from "@/shared/sky";
import type { PhotoAnswer, PhotoAsk } from "./photo.worker";

/** More than a 70 × 100 can show, and as much as an older phone's canvas holds. */
const LONGEST_SIDE = 4600;
export async function readPhoto(file: Blob): Promise<ImageBitmap> {
  const whole = await createImageBitmap(file, { imageOrientation: "from-image" }), long = Math.max(whole.width, whole.height);
  if (long <= LONGEST_SIDE) return whole;
  const less = await createImageBitmap(whole, { resizeWidth: Math.round((whole.width * LONGEST_SIDE) / long), resizeHeight: Math.round((whole.height * LONGEST_SIDE) / long), resizeQuality: "high" });
  whole.close();
  return less;
}
export async function fetchPhoto(id: string): Promise<ImageBitmap> {
  const res = await fetch(`/photos/${id}.jpg`);
  if (!res.ok) throw new Error(`photo: ${res.status}`);
  return readPhoto(await res.blob());
}

/** A photo of one's own. It is kept here and nowhere else, so it is gone when the page is loaded anew. */
let own: ImageBitmap | null = null, mark = "";
export const ownPhoto = () => own;
/** Tells one photo from another, so that the words of one don't end up under the next. */
export const ownMark = () => mark;
const MARK = "rose:photo:1";
/** The mark of the one that was picked last in this tab, also after it has been loaded anew. */
export const lastMark = () => { try { return sessionStorage.getItem(MARK); } catch { return null; } };
/** Says whether it is the same one as last time. */
export function setOwnPhoto(photo: ImageBitmap, file: Blob): boolean {
  const before = lastMark();
  own?.close();
  own = photo;
  mark = `${file.size}-${photo.width}x${photo.height}`;
  try { sessionStorage.setItem(MARK, mark); } catch { /* no storage: it is taken for a new one */ }
  return mark === before;
}

let worker: Worker | null = null, last = 0;
const waiting = new Map<number, { done: (p: Painting) => void; fail: (e: Error) => void }>();
export async function developed(photo: ImageBitmap, cut: Box, work: Work): Promise<Painting> {
  const box = boxOf(work.sheet, work.edge), width = Math.round(box.w * work.perCm), height = Math.round(box.h * work.perCm);
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("no canvas");
  c.imageSmoothingQuality = "high";
  c.drawImage(photo, cut.x, cut.y, cut.w, cut.h, 0, 0, width, height);
  const { data } = c.getImageData(0, 0, width, height);
  canvas.width = canvas.height = 0;
  return sent((id) => ({ id, cut: { width, height, data: data as Painting["data"] }, work }), [data.buffer]);
}
/** Colour on paper, faded or splattered. */
export const washed = (wash: Wash) => sent((id) => ({ id, wash }));
function sent(ask: (id: number) => PhotoAsk, transfer: Transferable[] = []): Promise<Painting> {
  if (!worker) {
    worker = new Worker(new URL("./photo.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: got }: MessageEvent<PhotoAnswer>) => {
      const who = waiting.get(got.id);
      waiting.delete(got.id);
      if ("error" in got) who?.fail(new Error(got.error)); else who?.done(got.painting);
    };
    worker.onerror = (e) => { for (const w of waiting.values()) w.fail(new Error(e.message)); waiting.clear(); worker?.terminate(); worker = null; };
  }
  const id = ++last;
  return new Promise((done, fail) => { waiting.set(id, { done, fail }); worker!.postMessage(ask(id), transfer); });
}
