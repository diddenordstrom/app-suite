import { blob, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { authTables } from "@homelab/server-kit";

export const { users, sessions } = authTables();

/** One heap per user, no folders. The id is made by the client, so a note saved offline can be sent again safely. */
export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    voice: integer("voice", { mode: "boolean" }).notNull().default(false),
    status: text("status", { enum: ["ready", "waiting", "failed"] }).notNull().default("ready"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    /** Taken away but possible to bring back; removed for good after a while (cleanup.ts). */
    deletedAt: integer("deleted_at"),
  },
  (t) => [index("notes_user_created").on(t.userId, t.createdAt), index("notes_status").on(t.status)],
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

/** The sound of a voice note. In the database, so the nightly backup has it too; removed a while after the text is written. */
export const recordings = sqliteTable("recordings", {
  noteId: text("note_id").primaryKey().references(() => notes.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  /** Not before this time: the next try after a failed one. */
  nextTryAt: integer("next_try_at").notNull().default(0),
  transcribedAt: integer("transcribed_at"),
});
