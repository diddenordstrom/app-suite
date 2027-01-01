import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Game } from "../game";

/** One game each. Kept so that a restart of the server doesn't end an evening, and deleted a day after the last press. */
export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  game: text("game", { mode: "json" }).$type<Game>().notNull(),
  expiresAt: integer("expires_at").notNull(),
});
