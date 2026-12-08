import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** A group of friends ("gäng"). The 5-character code is the only key to it. */
export const gangs = sqliteTable("gangs", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  createdAt: integer("created_at").notNull(),
});

/** A saved profile in a gang. Names are unique per gang, ignoring case (archived players keep their name). */
export const players = sqliteTable(
  "players",
  {
    id: text("id").primaryKey(),
    gangId: text("gang_id").notNull().references(() => gangs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: integer("created_at").notNull(),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [uniqueIndex("players_gang_name").on(t.gangId, sql`lower(${t.name})`)],
);

/** The id is made by the client so a phone can save offline and upsert idempotently. */
export const matches = sqliteTable(
  "matches",
  {
    id: text("id").primaryKey(),
    gangId: text("gang_id").notNull().references(() => gangs.id, { onDelete: "cascade" }),
    game: text("game", { enum: ["501", "301", "cricket"] }).notNull(),
    out: text("out", { enum: ["single", "double", "master"] }),
    legsToWin: integer("legs_to_win").notNull(),
    /** JSON: `({ playerId } | { guest })[]` in leg-1 throwing order. */
    players: text("players").notNull(),
    /** JSON: the MatchEvent[] list; stats are derived by replay. */
    events: text("events").notNull(),
    startedAt: integer("started_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    finishedAt: integer("finished_at"),
    winnerIndex: integer("winner_index"),
  },
  (t) => [index("matches_gang_updated").on(t.gangId, t.updatedAt)],
);
