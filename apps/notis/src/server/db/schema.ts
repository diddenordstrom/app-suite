import { blob, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { authTables, oauthTables, pushTables } from "@homelab/server-kit";

export const { users, sessions } = authTables();
export const { pushSubscriptions, pushKeys } = pushTables(users);
export const { oauthClients, oauthCodes, oauthTokens } = oauthTables(users);

/** One heap per user, no folders. The id is made by the client, so a note saved offline can be sent again safely. */
export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    /** "YYYY-MM-DD", when it is about another day than the one it was written. */
    happenedOn: text("happened_on"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    /** Taken away but possible to bring back; removed for good after a while (cleanup.ts). */
    deletedAt: integer("deleted_at"),
    remindAt: integer("remind_at"),
    /** When the push for `remindAt` went out, so it goes once. */
    remindedAt: integer("reminded_at"),
  },
  (t) => [index("notes_remind").on(t.remindAt), index("notes_user_created").on(t.userId, t.createdAt)],
);

/** Which notes a tag shows. `key` is the folded spelling (shared/tags.ts), `label` what is shown. */
export const noteTags = sqliteTable(
  "note_tags",
  {
    noteId: text("note_id").notNull().references(() => notes.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.key] })],
);

/** Two notes that belong together. One row per pair, the smaller id first; a link goes both ways. */
export const noteLinks = sqliteTable(
  "note_links",
  {
    a: text("a").notNull().references(() => notes.id, { onDelete: "cascade" }),
    b: text("b").notNull().references(() => notes.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.a, t.b] }), index("note_links_b").on(t.b)],
);

/** What was said into a note. In the database, so the nightly backup has it too; removed a while after its text is written. */
export const recordings = sqliteTable(
  "recordings",
  {
    id: text("id").primaryKey(),
    noteId: text("note_id").notNull().references(() => notes.id, { onDelete: "cascade" }),
    mime: text("mime").notNull(),
    data: blob("data", { mode: "buffer" }).notNull(),
    status: text("status", { enum: ["ready", "waiting", "failed"] }).notNull().default("waiting"),
    attempts: integer("attempts").notNull().default(0),
    /** Not before this time: the next try after a failed one. */
    nextTryAt: integer("next_try_at").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    transcribedAt: integer("transcribed_at"),
  },
  (t) => [index("recordings_note").on(t.noteId), index("recordings_status").on(t.status)],
);

/**
 * Pictures in a note, already made small by the phone (and without the place they were taken). In the database like the
 * recordings, so one file is the whole heap and its backup. The small one is what the heap shows.
 */
export const pictures = sqliteTable(
  "pictures",
  {
    id: text("id").primaryKey(),
    noteId: text("note_id").notNull().references(() => notes.id, { onDelete: "cascade" }),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    data: blob("data", { mode: "buffer" }).notNull(),
    small: blob("small", { mode: "buffer" }).notNull(),
    createdAt: integer("created_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (t) => [index("pictures_note").on(t.noteId)],
);

/** Details about someone with an "@" tag. A person without a row is only a tag so far. */
export const people = sqliteTable(
  "people",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    tag: text("tag").notNull(),
    every: integer("every"),
    birthday: text("birthday"),
    /** JSON: Day[]. */
    days: text("days").notNull().default("[]"),
    outside: integer("outside", { mode: "boolean" }).notNull().default(false),
    town: text("town").notNull().default(""),
    phone: text("phone").notNull().default(""),
    /** JSON: string[]. */
    also: text("also").notNull().default("[]"),
    contactAt: integer("contact_at"),
    snoozedUntil: integer("snoozed_until"),
    addedAt: integer("added_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/** One row per user once they change something; the defaults are in prefs.ts. */
export const prefs = sqliteTable("prefs", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  nudgeDay: integer("nudge_day"),
  nudgeTime: text("nudge_time").notNull(),
  timeZone: text("time_zone").notNull(),
  sharePeople: integer("share_people", { mode: "boolean" }).notNull(),
  /** JSON: Rules; null = the defaults (shared/rules.ts). */
  rules: text("rules"),
  /** The local date the nudge was last looked at, so it goes out once a day at most. */
  nudgedOn: text("nudged_on"),
  /** When to be asked for today's diary note; null = never. */
  diaryTime: text("diary_time"),
  /** The local date that was last looked at. */
  diaryOn: text("diary_on"),
});
