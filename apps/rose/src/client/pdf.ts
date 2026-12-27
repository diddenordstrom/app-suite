import type { Mark } from "@/shared/draw";
import type { Painting } from "@/shared/paint";
import { alphas, pdfContent, pdfFile } from "@/shared/pdf";
import { PAGE, type SIZES } from "@/shared/print";

export interface MadePdf { url: string; name: string }

const slug = (s: string) => s.toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tavla";

async function jpeg({ width, height, data }: Painting) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), c = canvas.getContext("2d");
  if (!c) throw new Error("no canvas");
  c.putImageData(new ImageData(data, width, height), 0, 0);
  const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.93));
  // Gives the memory back at once; a phone may need it.
  canvas.width = canvas.height = 0;
  if (!file || file.type !== "image/jpeg") throw new Error("the painting couldn't be saved");
  return { data: new Uint8Array(await file.arrayBuffer()), width, height };
}

export async function makePdf(marks: readonly Mark[], painting: Painting, size: (typeof SIZES)[number], title: string, name: string): Promise<MadePdf> {
  const picture = await jpeg(painting), content = pdfContent(marks, PAGE, size, true);
  const packed = new Uint8Array(await new Response(new Blob([content]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const file = pdfFile(packed, size, `${title} – Röse`, alphas(marks), picture);
  return { url: URL.createObjectURL(new Blob([file as BlobPart], { type: "application/pdf" })), name: `rose-${slug(name)}-${size.id}.pdf` };
}

export function save(pdf: MadePdf) {
  const a = document.createElement("a");
  a.href = pdf.url;
  a.download = pdf.name;
  document.body.append(a);
  a.click();
  a.remove();
}
