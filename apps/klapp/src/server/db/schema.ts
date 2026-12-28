import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** One draw. Whoever has the token is its tomte. */
export const draws = sqliteTable("draws", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  /** Sets of person ids who don't give to each other. */
  rules: text("rules", { mode: "json" }).$type<string[][]>().notNull(),
  /** The day gifts are exchanged (YYYY-MM-DD), and the highest price as it was written. */
  date: text("date"),
  price: text("price"),
  createdAt: integer("created_at").notNull(),
  /** When all of it is deleted. */
  expiresAt: integer("expires_at").notNull(),
});

export const people = sqliteTable("people", {
  id: text("id").primaryKey(),
  drawId: text("draw_id").notNull().references(() => draws.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  name: text("name").notNull(),
  position: integer("position").notNull(),
  /** The one who set the draw up. */
  isTomte: integer("is_tomte", { mode: "boolean" }).notNull().default(false),
  recipientId: text("recipient_id").notNull(),
  /** The first time any slip of theirs was opened. The tomte sees this, and it stays when the slip changes. */
  openedAt: integer("opened_at"),
  /** Whether the slip they have now is closed. */
  sealed: integer("sealed", { mode: "boolean" }).notNull().default(true),
  /** The one they had, when that person left. */
  gone: text("gone"),
  bought: integer("bought", { mode: "boolean" }).notNull().default(false),
  /** Who bought for them, when it wasn't themselves: one of the others (helperId) or a name of their own. */
  helperId: text("helper_id"),
  helperName: text("helper_name"),
  /** What it cost, in whole kronor, and whether the helper has been paid. */
  owes: integer("owes"),
  paid: integer("paid", { mode: "boolean" }).notNull().default(false),
  wishes: text("wishes", { mode: "json" }).$type<string[]>().notNull(),
}, (t) => [index("people_draw").on(t.drawId)]);
