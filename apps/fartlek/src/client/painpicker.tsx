import { useId } from "react";
import { t } from "./i18n";
import { painArea } from "./bits";
import { painWord } from "@/shared/pause";
import { CHECKIN_PAIN_LEVELS, PAIN_AREAS, nearestLevel } from "@/shared/types";

export interface PainValue { hurts: boolean | null; area?: string | null; level?: number | null }

/** The word of a logged 0–10 level on the app's one pain scale ("Inget ont" … "Kan inte springa"). */
export function painWordText(level: number): string {
  switch (painWord(level)) {
    case "none": return t("painScale.0");
    case "barely": return t("painScale.2");
    case "running": return t("painScale.4");
    case "changes": return t("painScale.6");
    case "cantRun": return t("painScale.8");
  }
}

/** A stored level as the picker shows it: Nej for 0, else Ja with the nearest of the four levels. */
export const painValueOf = (level: number | null | undefined, area?: string | null): PainValue =>
  level == null ? { hurts: null, area } : level <= 0 ? { hurts: false, area } : { hurts: true, area, level: nearestLevel(CHECKIN_PAIN_LEVELS, level) };

const pill = (on: boolean, off = "bg-muted") => `press min-h-11 rounded-inset px-3.5 text-sm font-semibold whitespace-nowrap ${on ? "bg-primary text-primary-foreground" : `${off} text-muted-foreground hover:bg-accent`}`;
const chip = (on: boolean) => `press min-h-11 rounded-inset border px-3.5 text-sm font-semibold ${on ? "border-primary bg-accent" : "border-border hover:bg-accent/60"}`;

/**
 * The one pain question of the app: "Ont …?" Nej / Ja, then (after Ja) where, optionally, and how much as four words with their
 * stored level (2, 4, 6, 8) on the right. Nej means level 0. Used in the check-in, injury mode and on a run.
 */
export function PainPicker({ title, hint, value, onChange, showAreas = false, disabled = false }: {
  title: string; hint?: string; value: PainValue; onChange: (v: PainValue) => void; showAreas?: boolean; disabled?: boolean;
}) {
  const id = useId();
  return (
    <section className="space-y-3 rounded-inset bg-muted px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${id}-q`} className="text-sm font-semibold">{title}</h3>
        <div role="radiogroup" aria-labelledby={`${id}-q`} className="flex gap-1.5">
          {([false, true] as const).map((yes) => (
            <button key={String(yes)} type="button" role="radio" aria-checked={value.hurts === yes} disabled={disabled} onClick={() => onChange(yes ? { ...value, hurts: true } : { ...value, hurts: false })}
              className={`${pill(value.hurts === yes, "bg-card")} min-w-14`}>{t(yes ? "painScale.yes" : "painScale.no")}</button>
          ))}
        </div>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {value.hurts && (
        <>
          {showAreas && (
            <div className="space-y-1.5">
              <h4 id={`${id}-where`} className="text-[13px] font-semibold text-muted-foreground">{t("painScale.where")}</h4>
              <div role="radiogroup" aria-labelledby={`${id}-where`} className="flex flex-wrap gap-1.5">
                {PAIN_AREAS.map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={value.area === a} disabled={disabled} onClick={() => onChange({ ...value, area: a })} className={chip(value.area === a)}>{painArea(a)}</button>
                ))}
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <h4 id={`${id}-how`} className="text-[13px] font-semibold text-muted-foreground">{t("painScale.how")}</h4>
            <div role="radiogroup" aria-labelledby={`${id}-how`} className="space-y-2">
              {CHECKIN_PAIN_LEVELS.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={value.level === n} disabled={disabled} onClick={() => onChange({ ...value, hurts: true, level: n })}
                  className={`press flex min-h-11 w-full items-center justify-between gap-3 rounded-inset border px-4 py-2.5 text-left ${value.level === n ? "border-primary bg-accent" : "border-border hover:bg-accent/60"}`}>
                  <span>
                    <span className="block font-semibold">{t(`painScale.${n}`)}</span>
                    <span className="block text-[13px] text-muted-foreground">{t(`painScale.${n}.sub`)}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("painScale.of", { level: n })}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
