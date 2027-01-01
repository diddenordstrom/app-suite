import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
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

/** One row per user once they change something; the defaults are in shared/api.ts. */
export const prefs = sqliteTable("prefs", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  place: text("place").notNull(),
  latest: text("latest").notNull(),
  /** The night (the date it began) that was last told about, so it is told once; with a "!" after it when that was of something rare. */
  toldOn: text("told_on"),
});
