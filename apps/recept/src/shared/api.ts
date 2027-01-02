/** What the server and the app say to each other. */

export const MAX_TITLE = 120;
export const MAX_INGREDIENTS = 80;
export const MAX_STEPS = 60;
export const MAX_STEP = 2000;
export const MAX_NAME = 120;
export const MAX_NOTE = 500;
export const MAX_TAGS = 12;
export const MAX_COMMENT = 1000;
export const MAX_SERVINGS = 50;
export const MAX_PICTURE_BYTES = 3 * 1024 * 1024;

/** Something else that goes as well as an ingredient, for the same number of servings. */
export interface Or {
  amount: number | null;
  unit: string;
  name: string;
  /** What is done in another way with it; "" when nothing is. */
  note: string;
}
export interface Ingredient {
  /** null: "salt", "olja till stekning". */
  amount: number | null;
  /** "" for things that are counted: 2 gul lök. */
  unit: string;
  name: string;
  /** Which step uses it, from 0; null = not said. */
  step: number | null;
  or?: Or;
}

/** A scale and not tags, as recipe sites have it. */
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface RecipeInput {
  title: string;
  minutes: number | null;
  /** null = not said. */
  difficulty: Difficulty | null;
  servings: number;
  /** Without the sign; "snabb" comes by itself (shared/tags.ts). */
  tags: string[];
  ingredients: Ingredient[];
  steps: string[];
  /** A cookbook and page, or a site's name. */
  source: string;
  sourceUrl: string | null;
}

/** A guest came by the household's link; an admin is in the sign-in's admin group. */
export interface Rights { guest: boolean; admin: boolean }

/** What somebody wants to remember about a dish. */
export interface Remark { userId: number; comment: string }

export interface Recipe extends RecipeInput {
  id: number;
  /** Added by the user's own household. */
  mine: boolean;
  /** Changes with the picture, so it can be cached for good; null = no picture. */
  picture: number | null;
  /** The household doesn't want it among its suggestions. */
  excluded: boolean;
  /** What is in it that the household doesn't eat; null = nothing that is known. */
  unfit: string | null;
  /** The household's heart: one a week is planned. Never together with `excluded`. */
  favourite: boolean;
  remarks: Remark[];
  createdAt: number;
}

/** What a dish is on a day with several, in the order they are eaten. */
export const COURSES = ["breakfast", "lunch", "starter", "main", "dessert"] as const;
export type Course = (typeof COURSES)[number];

/** An ingredient that something else is used for, by the name it has in the recipe. `home`: the other thing is at home, so it isn't bought either. */
export interface Swapped { name: string; home: boolean }

/** A dish on a day. What was planned and what was cooked are the same thing: a day that has passed was cooked. */
export interface Meal {
  id: number;
  recipeId: number;
  /** YYYY-MM-DD. */
  date: string;
  servings: number;
  /** null = by its category (courseOf in shared/planning.ts). */
  course: Course | null;
  /** What keeps (frozen things, tins, pasta) is on a shopping list, or it needs no shopping. */
  sent: boolean;
  /** What doesn't keep is. Bought for a week at a time (shared/trips.ts). */
  freshSent: boolean;
  /** What it needs has been taken out of the freezer. */
  thawed: boolean;
  /** Only this time: the next time the dish is planned it is as in the recipe. */
  swapped: Swapped[];
}

/** A day that needs no dish: it is planned all the same. */
export const NOTES = ["leftovers", "out"] as const;
export type NoteKind = (typeof NOTES)[number];

/** What can be bought chilled or frozen. */
export const COLD_GROUPS = ["chicken", "mince", "meat", "cured", "fish", "seafood"] as const;
export type ColdGroup = (typeof COLD_GROUPS)[number];

/** What a home has without thinking of it. `easy`: for the evenings nothing is planned, and bought only when it is out. */
export interface Staple { name: string; easy: boolean; out: boolean }
export const MAX_STAPLES = 60;
export interface Prefs { people: number; /** Dinner from Sunday to Thursday is made for lunch the day after too. */ lunches: boolean; staples: Staple[]; /** Bought frozen when the recipe doesn't say. */ frozen: Record<ColdGroup, boolean>; /** How many were planned at once the last time: 1 to 4. */ weeks: number; /** Suggest dishes that use up what others open. */ lessWaste: boolean; /** Somebody has closed the note on how the app works. */ introDone?: boolean; /** What they don't eat: groups from shared/diet.ts, and words of their own. */ avoid: string[]; /** Milk, cream and the like are bought without lactose. */ lactoseFree: boolean; /** When they usually shop; null = not said. */ shopping: Shopping | null }
/** A day they shop, and for how many weeks at a time; the other days follow from it. */
export interface Shopping { from: string; every: number }
export const MAX_PEOPLE = 12;

/** Days to shop for, both ends with. */
export interface Span { from: string; to: string; /** Fresh things for all of it, not only the nearest week. */ allFresh?: boolean; /** Fresh things up to and with this day, when they shop later than `from`; else for the nearest week. */ freshTo?: string }

export interface DayNote { date: string; kind: NoteKind }

/** A guest came in by the household's link and has no account. */
export interface Member { id: number; name: string; guest: boolean }
export const MAX_GUEST_NAME = 40;
export interface LinkInfo { members: Member[]; /** This phone is already in. */ inside: boolean }

export interface State {
  me: number;
  /** What the user may do with recipes (shared/recipes.ts). */
  rights: Rights;
  members: Member[];
  recipes: Recipe[];
  meals: Meal[];
  notes: DayNote[];
  /** The Mondays of the weeks that are planned. */
  periods: string[];
  prefs: Prefs;
  /** This user can send to Kvitt: it is set up, and they have an account. */
  kvitt: boolean;
  /** Sending to a list at ICA: not set up here (or a guest), possible to connect, or connected. */
  ica: "off" | "possible" | "connected";
}

/** What a link gave; nothing is saved until the user says so. */
export interface Draft extends RecipeInput { imageUrl: string | null }

export interface KvittHousehold { id: number; name: string }
/** `mealIds`: the meals the list was made of, so that a list that has changed since isn't sent. */
export interface SendRequest extends Span { mealIds: number[]; skip: string[]; title: string }
