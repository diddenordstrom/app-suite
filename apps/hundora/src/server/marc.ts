/** Libris' records, in MARC as XML: just enough to read a few fields of each. */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const plainText = (xml: string) => xml.replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
  .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, d?: string, x?: string, name?: string) => { const n = d ? Number(d) : x ? parseInt(x, 16) : 0; return name ? ENTITIES[name] ?? all : n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; })
  .replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

export const sub = (field: string, code: string) => [...field.matchAll(new RegExp(`<subfield code="${code}">(.*?)</subfield>`, "gs"))].map((m) => plainText(m[1]));
export const recordsOf = (marc: string) => (marc.match(/<record>.*?<\/record>/gs) ?? []).map((r) => {
  const fields = (tag: string) => [...r.matchAll(new RegExp(`<datafield[^>]*tag="${tag}"[^>]*>(.*?)</datafield>`, "gs"))].map((m) => m[1]);
  return { fields, all: (tag: string, code: string) => fields(tag).flatMap((f) => sub(f, code)), control: (tag: string) => r.match(new RegExp(`<controlfield tag="${tag}">(.*?)<`, "s"))?.[1] ?? "" };
});
