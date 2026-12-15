import { Inflate } from "fflate";

/**
 * A ZIP read by random access, one entry at a time, so a multi-gigabyte Apple Health export never has to
 * sit in memory whole (docs/decisions/fartlek-apple-health.md). `read` returns `len` bytes from `offset`:
 * `File.slice` in the browser, a Uint8Array in tests. Handles ZIP64, stored and deflated entries.
 */
export type ReadAt = (offset: number, len: number) => Promise<Uint8Array>;

export interface ZipEntry { name: string; method: number; compressedSize: number; size: number; localOffset: number }

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16)) + b[o + 3]! * 0x1000000;
const u64 = (b: Uint8Array, o: number) => u32(b, o) + u32(b, o + 4) * 0x100000000;

export function readAtBytes(bytes: Uint8Array): ReadAt {
  return async (offset, len) => bytes.subarray(offset, Math.min(bytes.length, offset + len));
}

export async function zipEntries(read: ReadAt, size: number): Promise<ZipEntry[]> {
  const tailLen = Math.min(size, 65536 + 22);
  const tail = await read(size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a ZIP file");
  let count = u16(tail, eocd + 10);
  let cdSize = u32(tail, eocd + 12);
  let cdOffset = u32(tail, eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    // ZIP64: a locator just before the end record points at the ZIP64 end record.
    const locAt = size - tailLen + eocd - 20;
    const loc = await read(locAt, 20);
    if (u32(loc, 0) !== 0x07064b50) throw new Error("broken ZIP64 file");
    const rec = await read(u64(loc, 8), 56);
    if (u32(rec, 0) !== 0x06064b50) throw new Error("broken ZIP64 file");
    count = u64(rec, 32); cdSize = u64(rec, 40); cdOffset = u64(rec, 48);
  }
  const cd = await read(cdOffset, cdSize);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length; i++) {
    if (u32(cd, p) !== 0x02014b50) throw new Error("broken ZIP directory");
    const nameLen = u16(cd, p + 28), extraLen = u16(cd, p + 30), commentLen = u16(cd, p + 32);
    let compressedSize = u32(cd, p + 20), uncompressed = u32(cd, p + 24), localOffset = u32(cd, p + 42);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nameLen));
    // The ZIP64 extra field holds, in order, only the values that overflowed.
    let e = p + 46 + nameLen;
    const end = e + extraLen;
    while (e + 4 <= end) {
      const id = u16(cd, e), len = u16(cd, e + 2);
      if (id === 1) {
        let q = e + 4;
        if (uncompressed === 0xffffffff) { uncompressed = u64(cd, q); q += 8; }
        if (compressedSize === 0xffffffff) { compressedSize = u64(cd, q); q += 8; }
        if (localOffset === 0xffffffff) { localOffset = u64(cd, q); }
      }
      e += 4 + len;
    }
    out.push({ name, method: u16(cd, p + 10), compressedSize, size: uncompressed, localOffset });
    p = end + commentLen;
  }
  return out;
}

async function dataStart(read: ReadAt, entry: ZipEntry): Promise<number> {
  const head = await read(entry.localOffset, 30);
  if (u32(head, 0) !== 0x04034b50) throw new Error(`broken ZIP entry ${entry.name}`);
  if (entry.method !== 0 && entry.method !== 8) throw new Error(`unsupported compression in ${entry.name}`);
  return entry.localOffset + 30 + u16(head, 26) + u16(head, 28);
}

/** The browser's own inflate (and Node's): some ten times faster than fflate on a big export. */
const hasNative = () => typeof DecompressionStream !== "undefined" && typeof TextDecoderStream !== "undefined";

/**
 * An entry's text, handed over in pieces as it is inflated. `onProgress` gets the share of the compressed
 * data read so far.
 */
export async function readEntryText(read: ReadAt, entry: ZipEntry, onText: (text: string) => void, opts: { chunkSize?: number; onProgress?: (share: number) => void; native?: boolean } = {}) {
  const start = await dataStart(read, entry);
  const step = opts.chunkSize ?? 4 * 1024 * 1024;
  const size = entry.compressedSize;
  if (opts.native ?? hasNative()) {
    let off = 0;
    const raw = new ReadableStream<Uint8Array>({
      async pull(ctrl) {
        if (off >= size) { ctrl.close(); return; }
        const len = Math.min(step, size - off);
        // A copy: a view into a larger buffer can't be handed to a stream that may transfer it.
        ctrl.enqueue((await read(start + off, len)).slice());
        off += len;
        opts.onProgress?.(off / Math.max(1, size));
      },
    });
    const bytes = entry.method === 8 ? raw.pipeThrough(new DecompressionStream("deflate-raw") as unknown as TransformStream<Uint8Array, Uint8Array>) : raw;
    const reader = bytes.pipeThrough(new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      onText(value);
    }
    if (size === 0) opts.onProgress?.(1);
    return;
  }
  const dec = new TextDecoder();
  const onChunk = (c: Uint8Array) => { const text = dec.decode(c, { stream: true }); if (text) onText(text); };
  const inflate = entry.method === 8 ? new Inflate((chunk) => onChunk(chunk)) : null;
  if (size === 0 && inflate) inflate.push(new Uint8Array(0), true);
  for (let off = 0; off < size; off += step) {
    const len = Math.min(step, size - off);
    const piece = await read(start + off, len);
    if (inflate) inflate.push(piece, off + len >= size); else onChunk(piece);
    opts.onProgress?.((off + len) / Math.max(1, size));
  }
  const rest = dec.decode();
  if (rest) onText(rest);
}

export async function readEntryAll(read: ReadAt, entry: ZipEntry, opts: { native?: boolean } = {}): Promise<string> {
  const parts: string[] = [];
  await readEntryText(read, entry, (t) => parts.push(t), opts);
  return parts.join("");
}
