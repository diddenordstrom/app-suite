/**
 * What a reader may read. The rule of the app: text from further on in the book than the reader has come never leaves
 * the server, only the fact that it is there. Every route that sends a slip or a one-liner goes through here.
 */
import type { readings, slips } from "./db/schema";

type Slip = Pick<typeof slips.$inferSelect, "readerId" | "pos" | "folded">;
type Reading = Pick<typeof readings.$inferSelect, "status" | "pos">;

/** Where the reader is. "Want to read" and nothing at all are both the start. */
export function reached(r: Reading | undefined): { pos: number; finished: boolean } {
  if (!r || r.status === "want") return { pos: 0, finished: false };
  return { pos: r.pos, finished: r.status === "finished" };
}

export function maySeeSlip(slip: Slip, viewerId: number, at: { pos: number; finished: boolean }): boolean {
  if (at.finished) return true;
  // Folded until the end, for its writer too.
  if (slip.folded) return false;
  return slip.readerId === viewerId || slip.pos <= at.pos;
}

/** A one-liner is for everybody, unless its writer says it gives the end away. */
export const maySeeLine = (r: { readerId: number; lineSpoils: boolean }, viewerId: number, at: { finished: boolean }) =>
  !r.lineSpoils || r.readerId === viewerId || at.finished;
