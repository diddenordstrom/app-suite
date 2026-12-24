import zlib from "node:zlib";

export interface ZipFile { name: string; at: Date; /** Read when its turn comes, so only one file is in memory at a time. */ content: () => Buffer }

/** A zip without compression, one file at a time: every system opens it and it needs no dependency. */
export function* zip(files: Iterable<ZipFile>): Generator<Buffer> {
  const directory: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const data = f.content();
    const time = (f.at.getHours() << 11) | (f.at.getMinutes() << 5) | (f.at.getSeconds() >> 1);
    const date = ((Math.max(1980, f.at.getFullYear()) - 1980) << 9) | ((f.at.getMonth() + 1) << 5) | f.at.getDate();
    // Shared by the local header and the directory: version, flags (names are UTF-8), method 0, time, sizes.
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(time, 6);
    common.writeUInt16LE(date, 8);
    common.writeUInt32LE(zlib.crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(name.length, 22);
    yield Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), common, name]);
    if (data.length) yield data;
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from("PK\x01\x02", "latin1"), Buffer.from([20, 0]), common, rest, name]));
    offset += 4 + 26 + name.length + data.length;
  }
  const dir = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  yield Buffer.concat([dir, end]);
}

export function zipStream(files: Iterable<ZipFile>): ReadableStream<Uint8Array> {
  const parts = zip(files);
  return new ReadableStream({
    pull(c) {
      const { value, done } = parts.next();
      if (done) c.close();
      else c.enqueue(new Uint8Array(value));
    },
  });
}
