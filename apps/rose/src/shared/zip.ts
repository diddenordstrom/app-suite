/** Several files in one, as they are: pictures don't get smaller by being packed again. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** 1 January 1980, the first day there is in a ZIP. */
const DAY = 0x21;
export function zipOf(files: readonly { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [], list: Uint8Array[] = [];
  let at = 0;
  for (const { name, data } of files) {
    const called = new TextEncoder().encode(name), crc = crc32(data);
    /** What both headers say, from the version needed on; 0x800 is that names are in UTF-8. */
    const said = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, DAY, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, called.length, true); };
    const head = new Uint8Array(30 + called.length), h = new DataView(head.buffer), entry = new Uint8Array(46 + called.length), e = new DataView(entry.buffer);
    h.setUint32(0, 0x04034b50, true);
    said(h, 4);
    head.set(called, 30);
    e.setUint32(0, 0x02014b50, true);
    e.setUint16(4, 20, true);
    said(e, 6);
    e.setUint32(42, at, true);
    entry.set(called, 46);
    parts.push(head, data);
    list.push(entry);
    at += head.length + data.length;
  }
  const end = new Uint8Array(22), v = new DataView(end.buffer), long = list.reduce((s, l) => s + l.length, 0);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, long, true);
  v.setUint32(16, at, true);
  const out = new Uint8Array(at + long + 22);
  let o = 0;
  for (const p of [...parts, ...list, end]) { out.set(p, o); o += p.length; }
  return out;
}
