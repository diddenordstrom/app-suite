/** What somebody thought of a book in the end, as another reader gets it: the rating, the stamps and the line. */
import type { readings } from "./db/schema";
import { maySeeLine, maySeeLonger, saidStatus } from "./hold";
import { stampsFor } from "./stamps";
import type { Longer, Person, Verdict } from "../shared/api";

type Row = typeof readings.$inferSelect;

export const saysSomething = (r: Row) => saidStatus(r) !== null && (r.rating !== null || r.line !== null || r.longer !== null || r.stamps.length > 0);

/** Whether there is more to read, never the text: it can be long, and is asked for by itself. */
export const longerOf = (r: Row, viewerId: number, at: { finished: boolean }): Longer => (r.longer === null ? null : maySeeLonger(r, viewerId, at) ? "open" : "held");

export function verdictOf(r: Row, viewerId: number, at: { finished: boolean }, by: Person, friend: boolean, liked: (l: Row, open: boolean) => { hearts: number; hearted: boolean }): Verdict {
  const open = maySeeLine(r, viewerId, at);
  return { by, friend, status: saidStatus(r)!, rating: r.rating, stamps: stampsFor(r, viewerId, at), line: open ? r.line : null, lineHeld: !open && r.line !== null, longer: longerOf(r, viewerId, at), ...liked(r, open), at: r.endedAt ?? 0 };
}
