import { describe, expect, it } from "vitest";
import { isNewUser, newsSeenId, whatsNewFor, type NewsEntry } from "./ui";
import { NEWS } from "./news";

/**
 * The "what's new" popup (WhatsNew in packages/ui) as visits: `seen` is the user's stored list
 * (tours and `news-<id>`), `wasNew` whether they were new earlier in the same visit.
 */
const entry = (id: string): NewsEntry => ({ id, date: "", title: id, items: [] });
const later = entry("2027-01-later");

/** One visit: what WhatsNew shows, and the list after it has marked what it marks. */
function visit(seen: string[], entries: NewsEntry[], wasNew = isNewUser(seen, "onboarding")) {
  const r = whatsNewFor(seen, entries, "onboarding", wasNew);
  return { show: r.show?.id ?? null, seen: [...seen, ...r.markSeen] };
}

describe("what's new", () => {
  it("a new user who finishes or skips the first-login tour gets no popup, and later notes as usual", () => {
    // First visit: nothing seen, so the first-login tour runs and the popup waits.
    expect(isNewUser([], "onboarding")).toBe(true);
    expect(whatsNewFor([], NEWS, "onboarding", true)).toEqual({ show: null, markSeen: [] });
    // Finishing the tour and closing it (skip) both store "onboarding"; the same visit then marks every note there is.
    const done = visit(["onboarding"], NEWS, true);
    expect(done.show).toBeNull();
    expect(done.seen).toEqual(["onboarding", ...NEWS.map(newsSeenId)]);
    // Next visit, on this or another device: still nothing, even if the newest note were taken out again.
    expect(isNewUser(done.seen, "onboarding")).toBe(false);
    expect(visit(done.seen, NEWS).show).toBeNull();
    expect(visit(done.seen, NEWS.slice(1)).show).toBeNull();
    // A later release's note shows once.
    const next = visit(done.seen, [later, ...NEWS]);
    expect(next.show).toBe(later.id);
    expect(next.seen).toEqual(done.seen);
  });

  it("a fresh demo visitor is new too: no popup after the tour", () => {
    expect(isNewUser([], "onboarding")).toBe(true);
    expect(visit(["onboarding"], NEWS, true).show).toBeNull();
  });

  it("an existing user still gets an unseen note once", () => {
    const seen = ["onboarding", "trends", newsSeenId(NEWS[1])];
    expect(isNewUser(seen, "onboarding")).toBe(false);
    const r = whatsNewFor(seen, NEWS, "onboarding", false);
    expect(r).toEqual({ show: NEWS[0], markSeen: [] });
    // Read already: nothing.
    expect(visit([...seen, newsSeenId(NEWS[0])], NEWS).show).toBeNull();
  });

  it("replaying the tour from Settings keeps an existing user's unseen note", () => {
    // "Show the tour again" drops the tours but keeps read notes: not a new user.
    const reset = [newsSeenId(NEWS[1])];
    expect(isNewUser(reset, "onboarding")).toBe(false);
    expect(visit([...reset, "onboarding"], NEWS).show).toBe(NEWS[0].id);
  });
});
