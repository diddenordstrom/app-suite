import type { Picture } from "@/shared/api";

const LARGE = 1800;
const SMALL = 480;

function drawn(source: CanvasImageSource, w: number, h: number, longest: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, longest / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const g = canvas.getContext("2d")!;
  // A see-through picture would turn black as a JPEG.
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve({ blob: b, width: canvas.width, height: canvas.height }) : reject(new Error("no picture"))), "image/jpeg", quality));
}

/**
 * A photo made small on the phone, before it is saved: a few hundred kB instead of several MB, right way up, and drawn
 * anew so that where and when it was taken does not come along.
 */
export async function shrink(file: Blob): Promise<{ picture: Picture; data: ArrayBuffer; small: ArrayBuffer }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const large = await drawn(img, img.naturalWidth, img.naturalHeight, LARGE, 0.82);
    const small = await drawn(img, img.naturalWidth, img.naturalHeight, SMALL, 0.75);
    return { picture: { id: crypto.randomUUID(), width: large.width, height: large.height }, data: await large.blob.arrayBuffer(), small: await small.blob.arrayBuffer() };
  } finally { URL.revokeObjectURL(url); }
}
