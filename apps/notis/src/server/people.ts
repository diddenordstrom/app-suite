import { and, eq } from "drizzle-orm";
import type { Day, Person, PersonPatch, Prefs, Rules } from "../shared/api";
import { renamePerson } from "../shared/people";
import { tagKey } from "../shared/tags";
import type { Db } from "./db";
import { people, prefs } from "./db/schema";

/** Sunday at five: the week is over and there is time to call. */
export const DEFAULT_PREFS: Prefs = { nudgeDay: 0, nudgeTime: "17:00", diaryTime: null, timeZone: "Europe/Stockholm", sharePeople: false };

/** Details about people, and the user's settings. */
export function createPeople(db: Db) {
  const mine = (userId: number, tag: string) => and(eq(people.userId, userId), eq(people.key, tagKey(tag)));

  function list(userId: number): Person[] {
    const { tag, every, birthday, days, outside, town, phone, also, contactAt, snoozedUntil, addedAt } = people;
    return db.select({ tag, every, birthday, days, outside, town, phone, also, contactAt, snoozedUntil, addedAt }).from(people).where(eq(people.userId, userId)).all().map((p) => ({ ...p, also: JSON.parse(p.also) as string[], days: JSON.parse(p.days) as Day[] }));
  }
  /** Only what is in the patch changes; the person is added when new. */
  function save(userId: number, tag: string, { also, days, ...patch }: PersonPatch, now: number) {
    const set = { ...patch, ...(also && { also: JSON.stringify(also) }), ...(days && { days: JSON.stringify(days) }) };
    db.insert(people).values({ userId, key: tagKey(tag), tag, addedAt: now, ...set }).onConflictDoNothing().run();
    if (Object.keys(set).length) db.update(people).set(set).where(mine(userId, tag)).run();
  }
  const remove = (userId: number, tag: string) => { db.delete(people).where(mine(userId, tag)).run(); };

  /** The details follow a person to a new name (shared/people.ts). */
  function rename(userId: number, from: string, to: string) {
    const next = renamePerson(list(userId), from, to);
    if (!next) return;
    const { tag, addedAt, ...details } = next;
    db.transaction(() => { remove(userId, from); remove(userId, to); save(userId, tag, details, addedAt); });
  }

  const row = (userId: number) => db.select().from(prefs).where(eq(prefs.userId, userId)).get();
  function prefsOf(userId: number): Prefs {
    const p = row(userId);
    return p ? { nudgeDay: p.nudgeDay, nudgeTime: p.nudgeTime, diaryTime: p.diaryTime, timeZone: p.timeZone, sharePeople: p.sharePeople } : DEFAULT_PREFS;
  }
  function savePrefs(userId: number, patch: Partial<Prefs>) {
    const v = { ...prefsOf(userId), ...patch };
    db.insert(prefs).values({ userId, ...v }).onConflictDoUpdate({ target: prefs.userId, set: v }).run();
  }
  function saveRules(userId: number, rules: Rules) {
    const set = { rules: JSON.stringify(rules) };
    db.insert(prefs).values({ userId, ...prefsOf(userId), ...set }).onConflictDoUpdate({ target: prefs.userId, set }).run();
  }
  const nudgedOn = (userId: number) => row(userId)?.nudgedOn ?? null;
  function setNudged(userId: number, day: string) {
    db.insert(prefs).values({ userId, ...prefsOf(userId), nudgedOn: day }).onConflictDoUpdate({ target: prefs.userId, set: { nudgedOn: day } }).run();
  }
  const diaryOn = (userId: number) => row(userId)?.diaryOn ?? null;
  function setDiaryOn(userId: number, day: string | null) {
    db.insert(prefs).values({ userId, ...prefsOf(userId), diaryOn: day }).onConflictDoUpdate({ target: prefs.userId, set: { diaryOn: day } }).run();
  }

  return { diaryOn, setDiaryOn, list, save, remove, rename, prefs: prefsOf, savePrefs, saveRules, nudgedOn, setNudged };
}
export type People = ReturnType<typeof createPeople>;
