import { blob, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { authTables, oauthTables, pushTables } from "@homelab/server-kit";
import type { Course, Difficulty, Ingredient, NoteKind, Prefs, Swapped } from "../../shared/api";

export const { users, sessions } = authTables();
export const { oauthClients, oauthCodes, oauthTokens } = oauthTables(users);
export const { pushSubscriptions, pushKeys } = pushTables(users);

/** Weeks and what is thought of a dish belong to a household, recipes to everyone; every account gets a household of its own and can join another's. */
export const households = sqliteTable("households", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** The secret in the household's link. Whoever has it gets in, with or without an account (guest.ts). */
  inviteCode: text("invite_code").notNull().unique(),
  /** null = as from the start (shared/staples.ts). */
  prefs: text("prefs", { mode: "json" }).$type<Prefs>(),
  createdAt: integer("created_at").notNull(),
});

export const members = sqliteTable("members", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  /** Came in by the link, without an account. */
  guest: integer("guest", { mode: "boolean" }).notNull().default(false),
  joinedAt: integer("joined_at").notNull(),
}, (t) => [index("members_household").on(t.householdId)]);

export const recipes = sqliteTable("recipes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Who added it. Everyone sees it (kitchen.ts). */
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  minutes: integer("minutes"),
  difficulty: text("difficulty").$type<Difficulty>(),
  servings: integer("servings").notNull(),
  /** Everyone's, together with the ones the plan goes by (STEERS) of the household that added it. */
  tags: text("tags", { mode: "json" }).$type<string[]>().notNull(),
  ingredients: text("ingredients", { mode: "json" }).$type<Ingredient[]>().notNull(),
  steps: text("steps", { mode: "json" }).$type<string[]>().notNull(),
  source: text("source").notNull().default(""),
  sourceUrl: text("source_url"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [index("recipes_household").on(t.householdId)]);

/** What the plan goes by (STEERS), for a household that has it otherwise than the one that added the recipe. */
export const householdTags = sqliteTable("household_tags", {
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  recipeId: integer("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  tags: text("tags", { mode: "json" }).$type<string[]>().notNull(),
}, (t) => [primaryKey({ columns: [t.householdId, t.recipeId] })]);

/** Dishes a household doesn't want among its suggestions. The others are in, so nothing has to be said about a recipe. */
export const excludedRecipes = sqliteTable("excluded_recipes", {
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  recipeId: integer("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.householdId, t.recipeId] })]);

/** A household's hearts. Not a tag: it says what they think of a dish, not what it is or when it is made. */
export const favouriteRecipes = sqliteTable("favourite_recipes", {
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  recipeId: integer("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.householdId, t.recipeId] })]);

/** In the database, so one file is everything and the nightly backup has it. */
export const pictures = sqliteTable("pictures", {
  recipeId: integer("recipe_id").primaryKey().references(() => recipes.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** What each person wants to remember about a dish; one row per person, not a history. */
export const reviews = sqliteTable("reviews", {
  recipeId: integer("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** again, ok or no, from before a household had one yes or no (excludedRecipes). Kept, and not read. */
  verdict: text("verdict"),
  comment: text("comment").notNull().default(""),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [primaryKey({ columns: [t.recipeId, t.userId] })]);

/** A dish on a day, both the plan and the memory of what was cooked. */
export const meals = sqliteTable("meals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  recipeId: integer("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  servings: integer("servings").notNull(),
  /** When its things went to Kvitt, or it was put in as already cooked. */
  sentAt: integer("sent_at"),
  /** The same for what doesn't keep. */
  freshSentAt: integer("fresh_sent_at"),
  thawedAt: integer("thawed_at"),
  /** Said by the household; null = by the dish's category. */
  course: text("course").$type<Course>(),
  /** What something else is used for this time; null = nothing. */
  swapped: text("swapped", { mode: "json" }).$type<Swapped[]>(),
}, (t) => [index("meals_household_date").on(t.householdId, t.date)]);

/** Weeks that have been planned, by their Monday. */
export const periods = sqliteTable("periods", {
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  start: text("start").notNull(),
}, (t) => [primaryKey({ columns: [t.householdId, t.start] })]);

/** When each person wants to hear about the freezer, and the day they last did (reminder.ts). */
export const reminders = sqliteTable("reminders", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  time: text("time").notNull(),
  sentOn: text("sent_on"),
});

/** Kitchen timers that are going, so that the phone can be told when the app is closed (timers.ts). The phone has its own. */
export const timers = sqliteTable("timers", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: text("id").notNull(),
  recipeId: integer("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  step: integer("step").notNull(),
  endsAt: integer("ends_at").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

/** Leftovers, or dinner somewhere else. A dish put on the day takes its place. */
export const dayNotes = sqliteTable("day_notes", {
  householdId: integer("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  kind: text("kind").$type<NoteKind>().notNull(),
}, (t) => [primaryKey({ columns: [t.householdId, t.date] })]);

/** A user's way in to their ICA account, encrypted (ica.ts). Their personnummer and PIN are never here. */
export const icaAccounts = sqliteTable("ica_accounts", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  keys: text("keys").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
