/** What the server sends and takes. */
export const MAX_NAME = 40;
export const MAX_PRICE = 30;
export const MAX_WISHES = 20;
export const MAX_WISH = 300;
export const MAX_OWES = 100_000;

/** A new draw. `rules` point at places in `names`, and `tomte` at the one who sets it up, if they take part. */
export interface NewDraw { names: string[]; tomte: number | null; rules: number[][]; date: string | null; price: string | null }

export interface TomtePerson { id: string; name: string; token: string; opened: boolean; tomte: boolean }
export interface TomteView { people: TomtePerson[] }

/** `gone` is the one they had, when a new slip is because that person left. */
export type Slip = {
  name: string;
  wishes: string[];
  date: string | null;
  price: string | null;
} & (
  | { sealed: true; again: boolean; gone: string | null }
  | {
    sealed: false;
    to: { name: string; wishes: string[] };
    bought: boolean;
    /** Who bought for them, and what they owe. */
    helper: { name: string; owes: number | null; paid: boolean } | null;
    /** Those who owe them for something they bought. */
    owed: { name: string; owes: number }[];
    /** The others who could have bought for them: everyone but themselves and the one who gets the gift. */
    helpers: { id: string; name: string }[];
  }
);

/** Why a request was turned down. */
export type ErrorCode = "invalid" | "gone" | "duplicate" | "impossible" | "few" | "many" | "changed" | "limited" | "server";
