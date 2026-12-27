/** A row of numbers evened out over about `spread` steps: three passes of a plain mean, or a bell when it is small. */
function smear(from: Float32Array, to: Float32Array, start: number, step: number, n: number, spread: number, around: boolean, tmp: Float64Array) {
  for (let i = 0; i < n; i++) tmp[i] = from[start + i * step];
  const pick = around ? (i: number) => tmp[((i % n) + n) % n] : (i: number) => tmp[i < 0 ? 0 : i >= n ? n - 1 : i];
  if (spread < 2) {
    const reach = Math.ceil(spread * 3.5), bell = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * spread * spread)));
    const all = bell.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += pick(i + k) * bell[k + reach];
      to[start + i * step] = sum / all;
    }
    return;
  }
  const half = Math.max(1, Math.round((Math.sqrt(4 * spread * spread + 1) - 1) / 2)), wide = 2 * half + 1, next = new Float64Array(n);
  for (let pass = 0; pass < 3; pass++) {
    let sum = 0;
    for (let k = -half; k <= half; k++) sum += pick(k);
    for (let i = 0; i < n; i++) {
      next[i] = sum / wide;
      sum += pick(i + half + 1) - pick(i - half);
    }
    tmp.set(next);
  }
  for (let i = 0; i < n; i++) to[start + i * step] = tmp[i];
}

/** Numbers on `nx` × `ny` squares evened out. `around`: what leaves on one side comes in on the other. */
export function blurred(z: Float32Array, nx: number, ny: number, across: number, down: number, around: boolean): Float32Array {
  const out = new Float32Array(z.length), tmpX = new Float64Array(nx), tmpY = new Float64Array(ny);
  if (across > 0.2) for (let j = 0; j < ny; j++) smear(z, out, j * nx, 1, nx, across, around, tmpX);
  else out.set(z);
  if (down > 0.2) for (let i = 0; i < nx; i++) smear(out, out, i, nx, ny, down, around, tmpY);
  return out;
}
