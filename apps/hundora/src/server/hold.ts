/**
 * What a reader may read. The rule of the app: text from further on in the book than the reader has come never leaves
 * the server, only the fact that it is there. Every route that sends a slip or a one-liner goes through here.
 */
import type { SetStamp } from "../shared/api";
import type { listBooks, readings, reviews, slips } from "./db/schema";

type Slip = Pick<typeof slips.$inferSelect, "readerId" | "pos" | "folded">;
type Reading = Pick<typeof readings.$inferSelect, "status" | "pos" | "nth">;

/** Finished, now or an earlier time. */
export const hasFinished = (r: Pick<Reading, "status" | "nth">) => r.status === "finished" || r.nth > 1;

/** Where the reader is. "Want to read" and nothing at all are both the start. Who reads it again has seen the end. */
export function reached(r: Reading | undefined): { pos: number; finished: boolean } {
  if (!r || r.status === "want") return { pos: 0, finished: false };
  return { pos: r.pos, finished: hasFinished(r) };
}

/** How the rating and the line are to be read: from a closed book, or from the last time while it is read again. */
export const saidStatus = (r: Pick<Reading, "status" | "nth">): "finished" | "given_up" | null =>
  r.status === "finished" || r.status === "given_up" ? r.status : r.status === "reading" && r.nth > 1 ? "finished" : null;

export function maySeeSlip(slip: Slip, viewerId: number, at: { pos: number; finished: boolean }): boolean {
  if (at.finished) return true;
  // Folded until the end, for its writer too.
  if (slip.folded) return false;
  return slip.readerId === viewerId || slip.pos <= at.pos;
}

/** A one-liner is for everybody, unless its writer says it gives the end away. */
export const maySeeLine = (r: { readerId: number; lineSpoils: boolean }, viewerId: number, at: { finished: boolean }) =>
  !r.lineSpoils || r.readerId === viewerId || at.finished;

/** The longer text under the line: the same rule, with a mark of its own. */
export const maySeeLonger = (r: { readerId: number; longerSpoils: boolean }, viewerId: number, at: { finished: boolean }) =>
  maySeeLine({ readerId: r.readerId, lineSpoils: r.longerSpoils }, viewerId, at);

/** A stamp of the app's own words says nothing about the end. One's own is free text, so it has a mark of its own and the same rule. */
export const maySeeStamp = (s: SetStamp, writerId: number, viewerId: number, at: { finished: boolean }) =>
  "key" in s || !s.spoils || writerId === viewerId || at.finished;

/** A quote from a review follows the same rule. It is its adder's to see, like a one-liner is its writer's. */
export const maySeeQuote = (r: Pick<typeof reviews.$inferSelect, "addedBy" | "spoils">, viewerId: number, at: { finished: boolean }) =>
  !r.spoils || r.addedBy === viewerId || at.finished;

/**
 * Why a book is on a list: for its writer, for friends, and for everyone only when everyone saw the list as it was
 * written. One that gives the end away waits for the end, like a one-liner, so that a list isn't a way around it.
 */
type Why = Pick<typeof listBooks.$inferSelect, "readerId" | "whySpoils" | "toAll">;
export const maySeeAdder = (w: Why, viewerId: number, friends: Set<number>) => w.toAll || w.readerId === viewerId || friends.has(w.readerId);
export const maySeeWhy = (w: Why, viewerId: number, friends: Set<number>, at: { finished: boolean }) =>
  maySeeAdder(w, viewerId, friends) && (!w.whySpoils || w.readerId === viewerId || at.finished);

/**
 * The back of a later part gives away the earlier ones, so it is sent along only when those before it are finished. Until
 * then the reader has to ask for that very one. In-between parts don't count, neither as before nor as needed.
 */
export const blurbOpen = (num: number, parts: { num: number; finished: boolean }[]) => parts.every((p) => p.num >= num || p.num < 1 || !Number.isInteger(p.num) || p.finished);
