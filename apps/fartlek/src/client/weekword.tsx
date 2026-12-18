import { t } from "./i18n";
import { cn } from "./ui";
import { weekWord } from "@/shared/coach";

/** "Bygger · form −18 %": a week in one word from its form the day after it (docs/decisions/fartlek-block-planner.md). Only "För tung" is a warning. */
export function WeekWordText({ formPct, className }: { formPct: number; className?: string }) {
  const word = weekWord(formPct);
  const pct = Math.round(formPct);
  return (
    <span className={cn(word === "tooHeavy" && "font-semibold text-warning", className)}>
      {t(`word.${word}`)} · {t("word.form", { pct: pct > 0 ? `+${pct}` : String(pct).replace("-", "−") })}
    </span>
  );
}

/** The warning dot on a too heavy week's tab, so the week is easy to find; the tab's own label says it in words. */
export const tooHeavy = (formPct: number) => weekWord(formPct) === "tooHeavy";
