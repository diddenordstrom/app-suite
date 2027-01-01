import { isTle, type Tle } from "../shared/station";

/*
 * The space station's orbit from CelesTrak (free, no key). They ask not to be asked often and shut out those who do,
 * so it is fetched twice a day for everybody, and left alone for hours after a failure. An old one is used meanwhile:
 * shared/station.ts stops trusting it when it is too old.
 */
const KEEP_MS = 12 * 3600_000;
const RETRY_MS = 3 * 3600_000;

export function createStation(base: string, { fetch: ask = fetch, now = Date.now }: { fetch?: typeof fetch; now?: () => number } = {}) {
  let tle: Tle | null = null, next = 0, busy: Promise<void> | null = null;
  async function load() {
    const r = await ask(`${base}/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE`, { signal: AbortSignal.timeout(10_000) });
    const lines = (await r.text()).split("\n").map((l) => l.trimEnd()).filter((l) => /^[12] /.test(l));
    if (!r.ok || !isTle(lines)) throw new Error(`no orbit (${r.status})`);
    tle = lines;
  }
  return async function station(): Promise<Tle | null> {
    if (now() >= next) busy ??= load().then(() => { next = now() + KEEP_MS; }, (e: Error) => { next = now() + RETRY_MS; console.warn(`space station: ${e.message}`); }).finally(() => { busy = null; });
    if (busy) await busy;
    return tle;
  };
}
export type GetStation = ReturnType<typeof createStation>;
