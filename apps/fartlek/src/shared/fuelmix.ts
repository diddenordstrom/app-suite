/*
 * The homemade mix (docs/decisions/fartlek-calculators.md): how much salt and which sugars to stir into what the
 * runner carries in the fuel plan. Pure and client-side. The sweat and sodium numbers are rules of thumb, not
 * measurements: sweat sodium varies roughly four times between people.
 */

/** What the numbers fall back on when the runner has given nothing. */
export const MIX_DEFAULT_KG = 70;
export const MIX_DEFAULT_TEMP_C = 15;
/** Glucose : fructose is 1 : r. 0.8 is the default (Rowlands et al. 2015, O'Brien and Rowlands 2011). */
export const RATIO_DEFAULT = 0.8;
export const RATIO_MIN = 0.5;
export const RATIO_MAX = 1;

/** Sweat per kg of body weight per hour (ml), by air temperature: a rule of thumb for running. */
export function sweatMlPerKgH(tempC: number): number {
  return tempC < 10 ? 10 : tempC < 15 ? 12 : tempC < 20 ? 13 : tempC < 25 ? 16 : 19;
}

/** Sodium in sweat (mg per litre) by how salty the runner says they sweat: a rule of thumb. */
export const SODIUM_LEVELS = { none: 0, less: 500, normal: 900, more: 1400 } as const;
export type SodiumLevel = keyof typeof SODIUM_LEVELS;
export const SODIUM_ORDER: SodiumLevel[] = ["none", "less", "normal", "more"];

/** A cup of sports drink at a station holds about this much sodium (mg): a rule of thumb. */
export const CUP_SODIUM_MG = 50;
/** Replace about half of what is lost: the rest is made up afterwards. */
export const REPLACE_SHARE = 0.5;
/** Salt (sodium chloride) is 39.3 % sodium by weight. */
export const SODIUM_PER_G_SALT = 393;
/** Water for a gel (ml per gram of carbohydrate) and the volume of a drink flask. */
export const GEL_ML_PER_G = 1;
export const DRINK_ML = 500;
/** Grams per level tablespoon (msk) and teaspoon (tsk), roughly. */
export const G_PER_MSK = { maltodextrin: 7, fructose: 12, sugar: 13 } as const;
export const G_PER_TSK_SALT = 6;

const round = (v: number, step: number) => Math.round(v / step) * step;

export interface SodiumInput {
  kg: number;
  tempC: number;
  level: SodiumLevel;
  /** Race time in hours. */
  hours: number;
  /** Stations on the course (0 when the course is off); each gives a cup of sports drink. */
  cups: number;
}

export interface SodiumPlan {
  mlPerKgH: number;
  /** Sweat in litres per hour, one decimal. */
  sweatL: number;
  concMgL: number;
  /** Sodium lost per hour (mg), to the nearest 10. */
  lossH: number;
  /** The target per hour: about half of the loss, to the nearest 50. */
  targetH: number;
  /** Over the whole race. */
  total: number;
  /** What the stations give; 0 with "Utan". */
  courseMg: number;
  /** What goes into the mix, never negative. */
  mixMg: number;
  saltG: number;
}

/** weight × sweat per kg → sweat; × sodium per litre → loss; about half replaced; minus the stations; the rest in the mix. */
export function sodiumPlan(i: SodiumInput): SodiumPlan {
  const mlPerKgH = sweatMlPerKgH(i.tempC);
  const sweatL = Math.round((i.kg * mlPerKgH) / 100) / 10;
  const concMgL = SODIUM_LEVELS[i.level];
  const lossH = round(sweatL * concMgL, 10);
  const targetH = round(lossH * REPLACE_SHARE, 50);
  const total = round(targetH * i.hours, 10);
  const courseMg = i.level === "none" ? 0 : Math.max(0, i.cups) * CUP_SODIUM_MG;
  const mixMg = Math.max(0, total - courseMg);
  return { mlPerKgH, sweatL, concMgL, lossH, targetH, total, courseMg, mixMg, saltG: Math.round((mixMg / SODIUM_PER_G_SALT) * 10) / 10 };
}

export type SugarKind = "mf" | "sugar";
export type Vessel = "gel" | "drink";

export interface Ingredient { id: "maltodextrin" | "fructose" | "sugar"; g: number; /** Level tablespoons, to the nearest half. */ msk: number }

/** Grams to level tablespoons, to the nearest half, at least a half for anything there. */
export function msk(g: number, perMsk: number): number {
  return g <= 0 ? 0 : Math.max(0.5, Math.round((g / perMsk) * 2) / 2);
}

/** The sugars for `carbsG` grams: maltodextrin (glucose) and fructose at 1 : `ratio`, or table sugar (already 1 : 1). */
export function sugars(carbsG: number, kind: SugarKind, ratio: number): Ingredient[] {
  const c = Math.max(0, Math.round(carbsG));
  if (kind === "sugar") return [{ id: "sugar", g: c, msk: msk(c, G_PER_MSK.sugar) }];
  const r = Math.min(RATIO_MAX, Math.max(RATIO_MIN, ratio));
  const malto = Math.round(c / (1 + r));
  const fruct = c - malto;
  return [{ id: "maltodextrin", g: malto, msk: msk(malto, G_PER_MSK.maltodextrin) }, { id: "fructose", g: fruct, msk: msk(fruct, G_PER_MSK.fructose) }];
}

/** Salt in teaspoons to the nearest of ¼, ⅓, ½, ¾, 1, 1½, 2; null for none. */
export function saltTsk(g: number): number | null {
  if (g <= 0) return null;
  const steps = [0.25, 1 / 3, 0.5, 0.75, 1, 1.5, 2];
  const tsk = g / G_PER_TSK_SALT;
  return steps.reduce((best, s) => (Math.abs(s - tsk) < Math.abs(best - tsk) ? s : best), steps[0]);
}

/** Water in millilitres: a gel takes 1 ml per gram of carbohydrate, a drink a 500 ml flask. */
export function waterMl(carbsG: number, vessel: Vessel): number {
  return vessel === "drink" ? DRINK_ML : Math.round(Math.max(0, carbsG) * GEL_ML_PER_G);
}
