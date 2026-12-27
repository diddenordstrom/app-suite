import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Those who asked for the newsletter. Leaving it deletes the row. */
export const subscribers = sqliteTable("subscribers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  lang: text("lang", { enum: ["sv", "en"] }).notNull(),
  /** Goes in the link that ends it: /avsluta/<token>. */
  token: text("token").notNull().unique(),
  /** When they said yes. */
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});
