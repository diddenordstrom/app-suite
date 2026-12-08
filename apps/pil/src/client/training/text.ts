import { dartLabel, type Dart } from "@/shared/dart";
import {
  CHECKOUT_ATTEMPTS, checkoutRangeBounds, type CheckoutOptions, type ClockOptions, type ClockRing, type TrainingMode, type TrainingOptions,
} from "@/shared/training";
import { t } from "../i18n";

/** "41–100" or the fixed number. */
export const rangeText = (o: CheckoutOptions): string => {
  const [lo, hi] = checkoutRangeBounds(o.range);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
};

export const modeName = (mode: TrainingMode): string => t(`training.mode.${mode}`);

/** The part after the mode: "Dubbel", "41–100 · 3 pilar" or nothing. */
export function optionText(mode: TrainingMode, options: TrainingOptions): string {
  if (mode === "clock") return t(`training.ring.${(options as ClockOptions).ring}`);
  if (mode === "bobs27") return "";
  const o = options as CheckoutOptions;
  return `${rangeText(o)} · ${t(`training.darts${o.dartsPerAttempt}`)}`;
}

/** A score as shown in lists and on the best line: "58 pilar", "186 p", "7 av 10". */
export function scoreText(mode: TrainingMode, score: number | null): string {
  if (score === null) return "–";
  if (mode === "clock") return t("training.score.clock", { n: score });
  if (mode === "bobs27") return t("training.score.bobs27", { n: score });
  return t("training.score.checkout", { n: score, total: CHECKOUT_ATTEMPTS });
}

/** The bare number for the table cells: "58", "186", "7 av 10". */
export const cellText = (mode: TrainingMode, score: number): string =>
  mode === "checkout" ? t("training.score.checkoutShort", { n: score, total: CHECKOUT_ATTEMPTS }) : String(score);

/** A clock target: index 0-19 is the number, 20 the bull. */
export function clockTarget(ring: ClockRing, index: number): string {
  if (index >= 20) return t("match.bull");
  return `${ring === "double" ? "D" : ring === "treble" ? "T" : ""}${index + 1}`;
}

export const dartsLine = (darts: readonly Dart[]): string => darts.map(dartLabel).join(", ");
