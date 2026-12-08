import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { authTables } from "@homelab/server-kit";

/** Signed-in users: only the admins who create and manage groups. Playing needs no account. */
export const { users, sessions } = authTables();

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
    /** Bumped on every change of the events, so phones sharing a live match can tell a stale write (PUT `baseRev`). */
    rev: integer("rev").notNull().default(0),
  },
  (t) => [index("matches_gang_updated").on(t.gangId, t.updatedAt)],
);

/**
 * A training session (Runt klockan, Bob's 27, Utgångsträning) of one saved player. Client-made id like matches;
 * the id is also the seed of the checkout targets. `score` and `finishedAt` are derived by replay on the server.
 */
export const trainings = sqliteTable(
  "trainings",
  {
    id: text("id").primaryKey(),
    gangId: text("gang_id").notNull().references(() => gangs.id, { onDelete: "cascade" }),
    playerId: text("player_id").notNull().references(() => players.id),
    mode: text("mode", { enum: ["clock", "bobs27", "checkout"] }).notNull(),
    /** JSON: `{ ring }`, `{}` or `{ range, dartsPerAttempt }`. */
    options: text("options").notNull(),
    /** JSON: the MatchEvent[] list. */
    events: text("events").notNull(),
    startedAt: integer("started_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    finishedAt: integer("finished_at"),
    score: integer("score"),
  },
  (t) => [index("trainings_gang_updated").on(t.gangId, t.updatedAt)],
);
