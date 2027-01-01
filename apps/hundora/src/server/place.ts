/**
 * Where in the book somebody who listens has come. An audio file has tracks, the book has chapters, and they needn't be
 * the same: there is an intro, or the whole book in one track. The rule is the app's own: rather too late than too
 * early, since a chapter too many opens what the others wrote there. Pure.
 */
export interface Track { title: string; end: number }
export interface Heard { tracks: Track[]; /** Seconds. */ time: number; /** 0 to 1. */ progress: number; finished: boolean }

const LEAD = /^(intro(duktion|duction)?|opening( credits)?|credits|inledning|titel|title|om boken|ljudbok.*|start)\b/i;
const TAIL = /^(outro|end(ing)? credits|closing( credits)?|credits|eftertext(er)?|slut(ord)?|om författaren|about the author|the end)\b/i;
/** More tracks than this beside the chapters, and they are something else than chapters. */
const EXTRA = 5;

const leading = (tracks: Track[]) => { const i = tracks.findIndex((t) => !LEAD.test(t.title.trim())); return i < 0 ? 0 : i; };
const trailing = (tracks: Track[]) => { const i = [...tracks].reverse().findIndex((t) => !TAIL.test(t.title.trim())); return i < 0 ? 0 : i; };

/** How many tracks come before chapter 1, when nobody has said. What can't be told apart is put first: then it opens later. */
export function guessSkip(tracks: Track[], chapters: number | null): number {
  const lead = leading(tracks);
  const extra = chapters === null ? 0 : tracks.length - lead - trailing(tracks) - chapters;
  return extra > 0 && lead + extra <= EXTRA ? lead + extra : lead;
}

/** The number of chapters the audio book seems to have, to ask the reader about. */
export const guessChapters = (tracks: Track[]) => { const n = tracks.length - leading(tracks) - trailing(tracks); return n >= 3 ? n : null; };

/** Tracks heard to their end. */
export const tracksDone = (h: Pick<Heard, "tracks" | "time">) => h.tracks.filter((t) => t.end <= h.time + 1).length;

/** `exact`: track by track. Otherwise it is worked out from the time, with room for chapters of different length. */
export function placeIn(h: Heard, chapters: number | null, skip: number): { pos: number; exact: boolean } {
  const full = chapters ?? 100;
  const rest = chapters === null ? -1 : h.tracks.length - skip - chapters;
  const exact = rest >= 0 && rest <= EXTRA;
  if (h.finished) return { pos: full, exact };
  if (exact) return { pos: Math.max(0, Math.min(full, tracksDone(h) - skip)), exact };
  const part = Math.floor(Math.min(1, Math.max(0, h.progress)) * full);
  return { pos: Math.max(0, chapters === null ? Math.min(99, part) : part - Math.max(1, Math.ceil(chapters / 20))), exact };
}
