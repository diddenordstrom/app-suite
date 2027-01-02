import crypto from "node:crypto";
import { and, eq, gt, gte, inArray, lt, ne } from "drizzle-orm";
import type { AuthUser } from "@homelab/server-kit";
import { traded } from "../shared/planning";
import { canEdit, canRemove } from "../shared/recipes";
import { sharedIn, steersIn, storedTags } from "../shared/tags";
import { withDefaults } from "../shared/staples";
import { addDays } from "../shared/week";
import type { Course, DayNote, Meal, Member, NoteKind, Prefs, Recipe, RecipeInput, Rights, Swapped } from "../shared/api";
import { unfitFor } from "../shared/diet";
import type { Db } from "./db";
import { dayNotes, excludedRecipes, favouriteRecipes, households, householdTags, meals, members, periods, pictures, recipes, reviews, users } from "./db/schema";
import { ApiError } from "./http";
import type { Picture } from "./link";

const MAX_GUESTS = 30;
const newCode = () => crypto.randomBytes(12).toString("base64url");
const gone = (what: string) => new ApiError(404, `there is no such ${what}`);

/** Which parts of a meal go on a list: what keeps, and what doesn't. */
export interface Claim { id: number; keeps: boolean; fresh: boolean }

/** Someone who changes a recipe: their household, and what they may do. */
export interface Who extends Rights { hid: number }
const refused = () => new ApiError(403, "not your household's recipe");
const sameTags = (a: string[], b: string[]) => a.length === b.length && a.every((t) => b.includes(t));

/**
 * Everything stored. Recipes are everyone's; the rest is always asked for by household, and what belongs to another one
 * (weeks, remarks, what it leaves out and likes best, notes, prefs, its own tags) is simply not there.
 */
export function createKitchen(db: Db) {
  function newHousehold(userId: number, now: number): number {
    const h = db.insert(households).values({ inviteCode: newCode(), createdAt: now }).returning().get();
    db.insert(members).values({ userId, householdId: h.id, joinedAt: now }).onConflictDoUpdate({ target: members.userId, set: { householdId: h.id, joinedAt: now } }).run();
    return h.id;
  }
  /** The user's household; made the first time they are here. */
  const householdOf = (userId: number, now = Date.now()): number =>
    db.select().from(members).where(eq(members.userId, userId)).get()?.householdId ?? db.transaction(() => newHousehold(userId, now));

  const membersOf = (hid: number): Member[] => db.select({ id: users.id, name: users.name, email: users.email, guest: members.guest }).from(members).innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.householdId, hid)).orderBy(members.joinedAt, users.id).all().map((u) => ({ id: u.id, name: u.name ?? u.email ?? "?", guest: u.guest }));
  const inviteCode = (hid: number): string => db.select().from(households).where(eq(households.id, hid)).get()!.inviteCode;
  function rotateInvite(hid: number): string {
    const code = newCode();
    db.update(households).set({ inviteCode: code }).where(eq(households.id, hid)).run();
    return code;
  }
  const byCode = (code: string) => db.select().from(households).where(eq(households.inviteCode, code)).get();
  const invitedBy = (code: string): Member[] => { const h = byCode(code); if (!h) throw gone("invite"); return membersOf(h.id); };
  const accountsOf = (hid: number) => membersOf(hid).filter((m) => !m.guest);
  const dropUsers = (ids: number[]) => { if (ids.length) db.delete(users).where(inArray(users.id, ids)).run(); };

  /** The guest a cookie stands for, as long as the link they came by still works. */
  function guest(userId: number, code: string): AuthUser | null {
    const row = db.select({ u: users }).from(members).innerJoin(users, eq(users.id, members.userId)).innerJoin(households, eq(households.id, members.householdId))
      .where(and(eq(members.userId, userId), eq(members.guest, true), eq(households.inviteCode, code))).get();
    return row ? { id: row.u.id, sub: row.u.sub, email: null, name: row.u.name } : null;
  }
  /** The same name is the same person: on a new phone, or after the link was changed, they get their remarks back. */
  function addGuest(code: string, name: string, now = Date.now()): number {
    return db.transaction(() => {
      const h = byCode(code);
      if (!h) throw gone("invite");
      const guests = membersOf(h.id).filter((m) => m.guest);
      const same = guests.find((m) => m.name.toLocaleLowerCase("sv") === name.toLocaleLowerCase("sv"));
      if (same) return same.id;
      if (guests.length >= MAX_GUESTS) throw new ApiError(409, "too many guests");
      const u = db.insert(users).values({ sub: `guest:${crypto.randomUUID()}`, name, createdAt: now }).returning().get();
      db.insert(members).values({ userId: u.id, householdId: h.id, guest: true, joinedAt: now }).run();
      return u.id;
    });
  }

  /** The only account in a household brings its weeks along, and what it added is the new household's; otherwise those stay with the others. */
  function join(userId: number, code: string, now = Date.now()): void {
    db.transaction(() => {
      const to = byCode(code);
      if (!to) throw gone("invite");
      const from = householdOf(userId, now);
      if (from === to.id) return;
      const alone = accountsOf(from).length === 1;
      if (alone) {
        // The household that is joined has the word about its own tags too.
        const added = db.select().from(recipes).where(eq(recipes.householdId, from)).all(), own = tagsOf(to.id);
        for (const r of added) if (own.has(r.id)) db.update(recipes).set({ tags: [...sharedIn(r.tags), ...own.get(r.id)!] }).where(eq(recipes.id, r.id)).run();
        for (const table of [recipes, meals]) db.update(table).set({ householdId: to.id }).where(eq(table.householdId, from)).run();
        // Where both have said something about a day, the household that is joined has the word.
        for (const start of periodsOf(from)) db.insert(periods).values({ start, householdId: to.id }).onConflictDoNothing().run();
        for (const n of notesOf(from)) db.insert(dayNotes).values({ ...n, householdId: to.id }).onConflictDoNothing().run();
        for (const [recipeId, tags] of tagsOf(from)) db.insert(householdTags).values({ householdId: to.id, recipeId, tags }).onConflictDoNothing().run();
        const out = excludedOf(to.id), liked = favouritesOf(to.id);
        for (const recipeId of excludedOf(from)) if (!liked.has(recipeId)) exclude(to.id, recipeId, true);
        for (const recipeId of favouritesOf(from)) if (!out.has(recipeId)) favour(to.id, recipeId, true);
        // For what it added itself, the recipe's own tags are the household's.
        const its = db.select({ id: recipes.id }).from(recipes).where(eq(recipes.householdId, to.id));
        db.delete(householdTags).where(and(eq(householdTags.householdId, to.id), inArray(householdTags.recipeId, its))).run();
      }
      db.update(members).set({ householdId: to.id, joinedAt: now }).where(eq(members.userId, userId)).run();
      if (alone) {
        dropUsers(membersOf(from).map((m) => m.id));
        db.delete(households).where(eq(households.id, from)).run();
      }
    });
  }
  /** Leaving, or being taken out. The link stays as it is; changing it is a choice of its own. */
  function removeMember(hid: number, userId: number, now = Date.now()): void {
    db.transaction(() => {
      const m = membersOf(hid).find((x) => x.id === userId);
      if (!m) throw gone("member");
      if (m.guest) return dropUsers([userId]);
      if (accountsOf(hid).length === 1) throw new ApiError(409, "the last account can't leave");
      newHousehold(userId, now);
    });
  }

  /** The household's own tags for recipes where they differ from those of the household that added them. */
  const tagsOf = (hid: number) => new Map(db.select().from(householdTags).where(eq(householdTags.householdId, hid)).all().map((x) => [x.recipeId, x.tags]));
  const excludedOf = (hid: number) => new Set(db.select().from(excludedRecipes).where(eq(excludedRecipes.householdId, hid)).all().map((x) => x.recipeId));
  const favouritesOf = (hid: number) => new Set(db.select().from(favouriteRecipes).where(eq(favouriteRecipes.householdId, hid)).all().map((x) => x.recipeId));
  function list(hid: number): Recipe[] {
    const rows = db.select().from(recipes).orderBy(recipes.id).all(), own = tagsOf(hid), excluded = excludedOf(hid), liked = favouritesOf(hid), { avoid } = prefsOf(hid);
    const pics = new Map(db.select({ id: pictures.recipeId, at: pictures.updatedAt }).from(pictures).all().map((p) => [p.id, p.at]));
    const said = new Map<number, Recipe["remarks"]>();
    for (const v of db.select().from(reviews).where(inArray(reviews.userId, membersOf(hid).map((m) => m.id))).orderBy(reviews.userId).all())
      if (v.comment) said.set(v.recipeId, [...(said.get(v.recipeId) ?? []), { userId: v.userId, comment: v.comment }]);
    return rows.map((r) => {
      const steers = own.get(r.id), tags = steers ? [...sharedIn(r.tags), ...steers] : r.tags;
      return {
        id: r.id, mine: r.householdId === hid, title: r.title, minutes: r.minutes, difficulty: r.difficulty, servings: r.servings, tags, ingredients: r.ingredients, steps: r.steps, source: r.source, sourceUrl: r.sourceUrl,
        picture: pics.get(r.id) ?? null, excluded: excluded.has(r.id), unfit: unfitFor({ title: r.title, tags, ingredients: r.ingredients }, avoid), favourite: liked.has(r.id), remarks: said.get(r.id) ?? [], createdAt: r.createdAt,
      };
    });
  }
  function recipe(hid: number, id: number): Recipe {
    const r = list(hid).find((x) => x.id === id);
    if (!r) throw gone("recipe");
    return r;
  }
  function editable(who: Who, id: number): Recipe {
    const r = recipe(who.hid, id);
    if (!canEdit(r, who)) throw refused();
    return r;
  }
  const add = (hid: number, all: RecipeInput[], now = Date.now()): number[] =>
    db.transaction(() => all.map((r) => db.insert(recipes).values({ ...r, householdId: hid, createdAt: now, updatedAt: now }).returning({ id: recipes.id }).get().id));
  function update(who: Who, id: number, { tags, ...r }: RecipeInput, now = Date.now()): void {
    db.transaction(() => {
      const old = editable(who, id);
      db.update(recipes).set({ ...r, updatedAt: now }).where(eq(recipes.id, id)).run();
      setTags(who.hid, old, tags);
    });
  }
  /** Everyone's tags are changed for everyone. Those the plan goes by only here, and from then on they no longer follow the household that added the recipe. */
  function setTags(hid: number, old: Recipe, tags: string[]): void {
    const write = (all: string[]) => db.update(recipes).set({ tags: all }).where(eq(recipes.id, old.id)).run();
    if (old.mine) return void write(tags);
    if (!sameTags(sharedIn(tags), sharedIn(old.tags))) write([...sharedIn(tags), ...steersIn(db.select().from(recipes).where(eq(recipes.id, old.id)).get()!.tags)]);
    const steers = steersIn(tags);
    if (!sameTags(steers, steersIn(old.tags))) db.insert(householdTags).values({ householdId: hid, recipeId: old.id, tags: steers }).onConflictDoUpdate({ target: [householdTags.householdId, householdTags.recipeId], set: { tags: steers } }).run();
  }
  /** Everyone's remarks and days go with it, so not while another household is going to cook it. An admin may all the same. */
  function remove(who: Who, id: number, today: string): void {
    db.transaction(() => {
      if (!canRemove(recipe(who.hid, id), who)) throw refused();
      if (!who.admin && db.select().from(meals).where(and(eq(meals.recipeId, id), ne(meals.householdId, who.hid), gte(meals.date, today))).get()) throw new ApiError(409, "planned by another household");
      db.delete(recipes).where(eq(recipes.id, id)).run();
    });
  }

  /** Another name for a tag in every recipe, or none. A name that is taken makes the two one. */
  function changeTag(hid: number, from: string, to: string | null): number {
    return db.transaction(() => {
      const has = list(hid).filter((r) => r.tags.includes(from));
      for (const r of has) setTags(hid, r, storedTags(r.tags.flatMap((x) => (x !== from ? [x] : to ? [to] : [])), r.minutes));
      return has.length;
    });
  }

  function setPicture(who: Who, id: number, p: Picture | null, now = Date.now()): void {
    editable(who, id);
    if (!p) db.delete(pictures).where(eq(pictures.recipeId, id)).run();
    else db.insert(pictures).values({ recipeId: id, ...p, updatedAt: now }).onConflictDoUpdate({ target: pictures.recipeId, set: { ...p, updatedAt: now } }).run();
  }
  function picture(id: number): Picture {
    const p = db.select({ mime: pictures.mime, data: pictures.data }).from(pictures).where(eq(pictures.recipeId, id)).get();
    if (!p) throw gone("picture");
    return p;
  }

  function remark(hid: number, id: number, userId: number, comment: string, now = Date.now()): void {
    recipe(hid, id);
    if (!comment) db.delete(reviews).where(and(eq(reviews.recipeId, id), eq(reviews.userId, userId))).run();
    else db.insert(reviews).values({ recipeId: id, userId, comment, updatedAt: now }).onConflictDoUpdate({ target: [reviews.recipeId, reviews.userId], set: { comment, updatedAt: now } }).run();
  }

  /** Out of the household's suggestions, and then no favourite either, or in again. What is planned already stays. */
  function exclude(hid: number, recipeId: number, out: boolean): void {
    recipe(hid, recipeId);
    if (out) {
      favour(hid, recipeId, false);
      db.insert(excludedRecipes).values({ householdId: hid, recipeId }).onConflictDoNothing().run();
    }
    else db.delete(excludedRecipes).where(and(eq(excludedRecipes.householdId, hid), eq(excludedRecipes.recipeId, recipeId))).run();
  }

  /** A heart takes a dish in again that was left out. */
  function favour(hid: number, recipeId: number, on: boolean): void {
    recipe(hid, recipeId);
    if (on) {
      exclude(hid, recipeId, false);
      db.insert(favouriteRecipes).values({ householdId: hid, recipeId }).onConflictDoNothing().run();
    }
    else db.delete(favouriteRecipes).where(and(eq(favouriteRecipes.householdId, hid), eq(favouriteRecipes.recipeId, recipeId))).run();
  }

  const mealsOf = (hid: number): Meal[] => db.select().from(meals).where(eq(meals.householdId, hid)).orderBy(meals.date, meals.id).all()
    .map((m) => ({ id: m.id, recipeId: m.recipeId, date: m.date, servings: m.servings, course: m.course, sent: m.sentAt !== null, freshSent: m.freshSentAt !== null, thawed: m.thawedAt !== null, swapped: m.swapped ?? [] }));
  const canSwap = (r: Recipe, name: string) => r.ingredients.some((i) => i.or && i.name === name);
  function plan(hid: number, m: { recipeId: number; date: string; servings: number; sent: boolean; freshSent?: boolean; thawed?: boolean; course?: Course | null; swapped?: Swapped[] }, now = Date.now()): number {
    const r = recipe(hid, m.recipeId), swapped = (m.swapped ?? []).filter((s) => canSwap(r, s.name));
    setNote(hid, m.date, null);
    return db.insert(meals).values({ householdId: hid, recipeId: m.recipeId, date: m.date, servings: m.servings, course: m.course ?? null, swapped: swapped.length ? swapped : null, sentAt: m.sent ? now : null, freshSentAt: m.freshSent ?? m.sent ? now : null, thawedAt: m.thawed ? now : null }).returning({ id: meals.id }).get().id;
  }
  /** Another day, number of servings or course. What was sent to a list is still sent. What it was that day says nothing about another. */
  function change(hid: number, id: number, to: { date?: string; servings?: number; course?: Course }): void {
    if (!db.update(meals).set({ ...(to.date && { course: null }), ...to }).where(and(eq(meals.id, id), eq(meals.householdId, hid))).run().changes) throw gone("meal");
    if (to.date) setNote(hid, to.date, null);
  }
  /** Two meals change days with each other, both or none. */
  function trade(hid: number, id: number, other: number): void {
    db.transaction(() => {
      const own = mealsOf(hid), a = own.find((m) => m.id === id), b = own.find((m) => m.id === other);
      if (!a || !b) throw gone("meal");
      for (const m of traded(a, b)) db.update(meals).set({ date: m.date, servings: m.servings, course: m.course }).where(eq(meals.id, m.id)).run();
    });
  }
  /** Something else is used for one ingredient of a meal, or not after all. One at a time, so that two phones don't undo each other. */
  function swap(hid: number, id: number, { on, ...s }: Swapped & { on: boolean }): void {
    db.transaction(() => {
      const m = mealsOf(hid).find((x) => x.id === id);
      if (!m) throw gone("meal");
      if (on && !canSwap(recipe(hid, m.recipeId), s.name)) throw new ApiError(400, `the recipe has nothing in place of ${s.name}`);
      const swapped = [...m.swapped.filter((x) => x.name !== s.name), ...(on ? [s] : [])];
      db.update(meals).set({ swapped: swapped.length ? swapped : null }).where(eq(meals.id, id)).run();
    });
  }
  function setThawed(hid: number, id: number, done: boolean, now = Date.now()): void {
    if (!db.update(meals).set({ thawedAt: done ? now : null }).where(and(eq(meals.id, id), eq(meals.householdId, hid))).run().changes) throw gone("meal");
  }
  const periodsOf = (hid: number): string[] => db.select({ start: periods.start }).from(periods).where(eq(periods.householdId, hid)).orderBy(periods.start).all().map((p) => p.start);
  /** Some weeks, from their Mondays, and their dishes: all or none. A day that got a dish meanwhile keeps the one it has. */
  function planWeeks(hid: number, mondays: string[], dishes: { recipeId: number; date: string; servings: number }[]): void {
    db.transaction(() => {
      for (const start of mondays) db.insert(periods).values({ householdId: hid, start }).onConflictDoNothing().run();
      const taken = new Set(mealsOf(hid).map((m) => m.date));
      for (const m of dishes) if (!taken.has(m.date)) plan(hid, { ...m, sent: false });
    });
  }
  /** Takes a week off the plan, from its Monday, to plan it anew. The dishes of `today` and before stay: they are cooked, or about to be. */
  function clearWeek(hid: number, monday: string, today: string): void {
    db.transaction(() => {
      db.delete(meals).where(and(eq(meals.householdId, hid), gte(meals.date, monday), lt(meals.date, addDays(monday, 7)), gt(meals.date, today))).run();
      db.delete(periods).where(and(eq(periods.householdId, hid), eq(periods.start, monday))).run();
    });
  }
  const prefsOf = (hid: number): Prefs => withDefaults(db.select({ prefs: households.prefs }).from(households).where(eq(households.id, hid)).get()?.prefs);
  const setPrefs = (hid: number, to: (old: Prefs) => Prefs): void => { db.transaction(() => { db.update(households).set({ prefs: to(prefsOf(hid)) }).where(eq(households.id, hid)).run(); }); };
  const notesOf = (hid: number): DayNote[] => db.select({ date: dayNotes.date, kind: dayNotes.kind }).from(dayNotes).where(eq(dayNotes.householdId, hid)).orderBy(dayNotes.date).all();
  function setNote(hid: number, date: string, kind: NoteKind | null): void {
    if (kind) db.insert(dayNotes).values({ householdId: hid, date, kind }).onConflictDoUpdate({ target: [dayNotes.householdId, dayNotes.date], set: { kind } }).run();
    else db.delete(dayNotes).where(and(eq(dayNotes.householdId, hid), eq(dayNotes.date, date))).run();
  }
  function unplan(hid: number, id: number): void {
    if (!db.delete(meals).where(and(eq(meals.id, id), eq(meals.householdId, hid))).run().changes) throw gone("meal");
  }
  /** Marks what is sent, all or nothing: two phones that send the same list at once put it there one time. Staples that were out are back. */
  function claim(hid: number, parts: Claim[], staples: string[], now = Date.now()): boolean {
    return db.transaction(() => {
      const mine = new Map(mealsOf(hid).map((m) => [m.id, m])), out = prefsOf(hid).staples.filter((s) => s.out).map((s) => s.name);
      if (!parts.length && !staples.length) return false;
      if (!parts.every((p) => { const m = mine.get(p.id); return m && !(p.keeps && m.sent) && !(p.fresh && m.freshSent); }) || !staples.every((s) => out.includes(s))) return false;
      mark(parts, now);
      if (staples.length) setOut(hid, staples, false);
      return true;
    });
  }
  const mark = (parts: Claim[], at: number | null) => { for (const p of parts) db.update(meals).set({ ...(p.keeps && { sentAt: at }), ...(p.fresh && { freshSentAt: at }) }).where(eq(meals.id, p.id)).run(); };
  const setOut = (hid: number, names: string[], out: boolean) => setPrefs(hid, (p) => ({ ...p, staples: p.staples.map((s) => (names.includes(s.name) ? { ...s, out } : s)) }));
  const release = (hid: number, parts: Claim[], staples: string[]): void => { db.transaction(() => { mark(parts, null); if (staples.length) setOut(hid, staples, true); }); };
  /** The list was thrown away: these are to be bought again. */
  const unsend = (parts: Claim[]): void => { db.transaction(() => mark(parts, null)); };

  return { householdOf, membersOf, inviteCode, rotateInvite, invitedBy, guest, addGuest, join, removeMember, list, recipe, add, update, remove, changeTag, setPicture, picture, remark, exclude, favour, mealsOf, plan, change, trade, swap, setThawed, periodsOf, planWeeks, clearWeek, prefsOf, setPrefs, setOut, unplan, notesOf, setNote, claim, release, unsend };
}
export type Kitchen = ReturnType<typeof createKitchen>;
