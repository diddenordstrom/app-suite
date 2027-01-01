import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { authTables, pushTables } from "@homelab/server-kit";

export const { users, sessions } = authTables();
export const { pushSubscriptions, pushKeys } = pushTables(users);

/** One row for each thing found. `itemId` is from shared/items.ts. */
export const finds = sqliteTable(
  "finds",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    date: text("date").notNull(),
    place: text("place").notNull().default(""),
    note: text("note").notNull().default(""),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

/** Places to go to for a darker sky. The id is made by the phone, so one saved without network can be sent twice. */
export const spots = sqliteTable(
  "spots",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    lat: real("lat").notNull(),
    lon: real("lon").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("spots_user").on(t.userId)],
);

/** One row per user once they change something; the defaults are in shared/api.ts. */
export const prefs = sqliteTable("prefs", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  place: text("place").notNull(),
  latest: text("latest").notNull(),
  /** The kinds wanted in the calendar, with commas between; null is all of them. */
  events: text("events"),
  /** The night (the date it began) that was last told about, so it is told once; with a "!" after it when that was of something rare. */
  toldOn: text("told_on"),
});

/** The secret link a calendar subscribes to, one for each who has asked for it: looked up by its hash, kept encrypted so that it can be shown again. */
export const calendarFeeds = sqliteTable("calendar_feeds", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  tokenEnc: text("token_enc").notNull(),
  lang: text("lang", { enum: ["sv", "en"] }).notNull(),
  fetchedAt: integer("fetched_at"),
});
