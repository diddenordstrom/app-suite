import type { Mark } from "@/shared/draw";
import { pdfContent, pdfFile } from "@/shared/pdf";
import { PAGE, type SIZES } from "@/shared/print";

export interface MadePdf { url: string; name: string }

const slug = (s: string) => s.toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tavla";

export async function makePdf(marks: readonly Mark[], size: (typeof SIZES)[number], title: string): Promise<MadePdf> {
  const content = pdfContent(marks, PAGE, size);
  const packed = new Uint8Array(await new Response(new Blob([content]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const file = pdfFile(packed, size, `${title} – Röse`);
  return { url: URL.createObjectURL(new Blob([file as BlobPart], { type: "application/pdf" })), name: `rose-${slug(title)}-${size.id}.pdf` };
}

export function save(pdf: MadePdf) {
  const a = document.createElement("a");
  a.href = pdf.url;
  a.download = pdf.name;
  document.body.append(a);
  a.click();
  a.remove();
}
