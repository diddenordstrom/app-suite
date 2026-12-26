import crypto from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { AuthUser } from "@homelab/server-kit";
import type { DayNote, Meal, Member, NoteKind, Recipe, RecipeInput, Verdict } from "../shared/api";
import type { Db } from "./db";
import { dayNotes, households, meals, members, pictures, recipes, reviews, users } from "./db/schema";
import { ApiError } from "./http";
import type { Picture } from "./link";

const MAX_GUESTS = 30;
const newCode = () => crypto.randomBytes(12).toString("base64url");
const gone = (what: string) => new ApiError(404, `there is no such ${what}`);

/** Everything stored, always asked for by household: what belongs to another one is simply not there. */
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
  /** The same name is the same person: on a new phone, or after the link was changed, they get their reviews back. */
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

  /** The only account in a household brings its recipes and weeks along; otherwise those stay with the others. */
  function join(userId: number, code: string, now = Date.now()): void {
    db.transaction(() => {
      const to = byCode(code);
      if (!to) throw gone("invite");
      const from = householdOf(userId, now);
      if (from === to.id) return;
      const alone = accountsOf(from).length === 1;
      if (alone) {
        for (const table of [recipes, meals]) db.update(table).set({ householdId: to.id }).where(eq(table.householdId, from)).run();
        // Where both have said something about a day, the household that is joined has the word.
        for (const n of notesOf(from)) db.insert(dayNotes).values({ ...n, householdId: to.id }).onConflictDoNothing().run();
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

  function list(hid: number): Recipe[] {
    const mine = new Set(membersOf(hid).map((m) => m.id));
    const rows = db.select().from(recipes).where(eq(recipes.householdId, hid)).orderBy(recipes.id).all();
    const pics = new Map(db.select({ id: pictures.recipeId, at: pictures.updatedAt }).from(pictures).innerJoin(recipes, eq(recipes.id, pictures.recipeId)).where(eq(recipes.householdId, hid)).all().map((p) => [p.id, p.at]));
    const said = new Map<number, Recipe["reviews"]>();
    for (const { v } of db.select({ v: reviews }).from(reviews).innerJoin(recipes, eq(recipes.id, reviews.recipeId)).where(eq(recipes.householdId, hid)).all())
      if (mine.has(v.userId)) said.set(v.recipeId, [...(said.get(v.recipeId) ?? []), { userId: v.userId, verdict: v.verdict, comment: v.comment }]);
    return rows.map((r) => ({
      id: r.id, title: r.title, minutes: r.minutes, servings: r.servings, tags: r.tags, ingredients: r.ingredients, steps: r.steps, source: r.source, sourceUrl: r.sourceUrl,
      picture: pics.get(r.id) ?? null, reviews: said.get(r.id) ?? [], createdAt: r.createdAt,
    }));
  }
  function recipe(hid: number, id: number): Recipe {
    const r = list(hid).find((x) => x.id === id);
    if (!r) throw gone("recipe");
    return r;
  }
  const add = (hid: number, all: RecipeInput[], now = Date.now()): number[] =>
    db.transaction(() => all.map((r) => db.insert(recipes).values({ ...r, householdId: hid, createdAt: now, updatedAt: now }).returning({ id: recipes.id }).get().id));
  function update(hid: number, id: number, r: RecipeInput, now = Date.now()): void {
    if (!db.update(recipes).set({ ...r, updatedAt: now }).where(and(eq(recipes.id, id), eq(recipes.householdId, hid))).run().changes) throw gone("recipe");
  }
  function remove(hid: number, id: number): void {
    if (!db.delete(recipes).where(and(eq(recipes.id, id), eq(recipes.householdId, hid))).run().changes) throw gone("recipe");
  }

  function setPicture(hid: number, id: number, p: Picture | null, now = Date.now()): void {
    recipe(hid, id);
    if (!p) db.delete(pictures).where(eq(pictures.recipeId, id)).run();
    else db.insert(pictures).values({ recipeId: id, ...p, updatedAt: now }).onConflictDoUpdate({ target: pictures.recipeId, set: { ...p, updatedAt: now } }).run();
  }
  function picture(hid: number, id: number): Picture {
    const p = db.select({ mime: pictures.mime, data: pictures.data }).from(pictures).innerJoin(recipes, eq(recipes.id, pictures.recipeId)).where(and(eq(recipes.id, id), eq(recipes.householdId, hid))).get();
    if (!p) throw gone("picture");
    return p;
  }

  function review(hid: number, id: number, userId: number, v: { verdict: Verdict | null; comment: string }, now = Date.now()): void {
    recipe(hid, id);
    if (!v.verdict && !v.comment) db.delete(reviews).where(and(eq(reviews.recipeId, id), eq(reviews.userId, userId))).run();
    else db.insert(reviews).values({ recipeId: id, userId, ...v, updatedAt: now }).onConflictDoUpdate({ target: [reviews.recipeId, reviews.userId], set: { ...v, updatedAt: now } }).run();
  }

  const mealsOf = (hid: number): Meal[] => db.select().from(meals).where(eq(meals.householdId, hid)).orderBy(meals.date, meals.id).all()
    .map((m) => ({ id: m.id, recipeId: m.recipeId, date: m.date, servings: m.servings, sent: m.sentAt !== null }));
  function plan(hid: number, m: { recipeId: number; date: string; servings: number; sent: boolean }, now = Date.now()): number {
    recipe(hid, m.recipeId);
    setNote(hid, m.date, null);
    return db.insert(meals).values({ householdId: hid, recipeId: m.recipeId, date: m.date, servings: m.servings, sentAt: m.sent ? now : null }).returning({ id: meals.id }).get().id;
  }
  /** Another day. What was sent to Kvitt is still sent. */
  function move(hid: number, id: number, date: string): void {
    if (!db.update(meals).set({ date }).where(and(eq(meals.id, id), eq(meals.householdId, hid))).run().changes) throw gone("meal");
    setNote(hid, date, null);
  }
  const notesOf = (hid: number): DayNote[] => db.select({ date: dayNotes.date, kind: dayNotes.kind }).from(dayNotes).where(eq(dayNotes.householdId, hid)).orderBy(dayNotes.date).all();
  function setNote(hid: number, date: string, kind: NoteKind | null): void {
    if (kind) db.insert(dayNotes).values({ householdId: hid, date, kind }).onConflictDoUpdate({ target: [dayNotes.householdId, dayNotes.date], set: { kind } }).run();
    else db.delete(dayNotes).where(and(eq(dayNotes.householdId, hid), eq(dayNotes.date, date))).run();
  }
  function unplan(hid: number, id: number): void {
    if (!db.delete(meals).where(and(eq(meals.id, id), eq(meals.householdId, hid))).run().changes) throw gone("meal");
  }
  /** Marks all of them as sent, or none: two phones that send the same week at once put it in Kvitt one time. */
  function claim(hid: number, ids: number[], now = Date.now()): boolean {
    return db.transaction(() => {
      const free = and(inArray(meals.id, ids), eq(meals.householdId, hid), isNull(meals.sentAt));
      if (db.select({ id: meals.id }).from(meals).where(free).all().length !== ids.length) return false;
      db.update(meals).set({ sentAt: now }).where(free).run();
      return true;
    });
  }
  const release = (hid: number, ids: number[]): void => { db.update(meals).set({ sentAt: null }).where(and(inArray(meals.id, ids), eq(meals.householdId, hid))).run(); };

  return { householdOf, membersOf, inviteCode, rotateInvite, invitedBy, guest, addGuest, join, removeMember, list, recipe, add, update, remove, setPicture, picture, review, mealsOf, plan, move, unplan, notesOf, setNote, claim, release };
}
export type Kitchen = ReturnType<typeof createKitchen>;
