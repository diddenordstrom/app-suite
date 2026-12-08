/** Thrown from handlers; the app's onError turns it into `{ error }` with the status. */
export class ApiError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 429, message: string) {
    super(message);
  }
}

export const badRequest = (msg: string) => new ApiError(400, msg);
export const notFound = (msg = "not found") => new ApiError(404, msg);
export const conflict = (msg: string) => new ApiError(409, msg);

/** At most `max` events per key within `windowMs`; `blocked` only looks, `record` counts. In memory, resets on restart. */
export function createCounter({ max, windowMs }: { max: number; windowMs: number }) {
  const events = new Map<string, number[]>();
  const recent = (key: string, now: number) => {
    const r = (events.get(key) ?? []).filter((t) => t > now - windowMs);
    if (r.length) events.set(key, r);
    else events.delete(key);
    return r;
  };
  return {
    blocked: (key: string, now: number) => recent(key, now).length >= max,
    record(key: string, now: number) {
      const r = recent(key, now);
      r.push(now);
      events.set(key, r);
      if (events.size > 10_000) for (const k of events.keys()) recent(k, now);
    },
  };
}
