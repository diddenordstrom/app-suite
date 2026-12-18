import { useState } from "react";
import { t, tn, WEEKDAY_LONG } from "./i18n";
import { api } from "./http";
import { cn } from "./ui";
import { blockEnd, blockOn } from "@/shared/blocks";
import { daysBetween, weekNumber, weekday } from "@/shared/dates";
import { fmtDay } from "./bits";
import type { Block, Keep, Workout } from "@/shared/types";

/*
 * "När blocket räknas om" in a session's sheet (docs/decisions/fartlek-block-planner.md): the engine may change it, keeps
 * this one, or keeps this weekday in every week of the block. A keep lasts for the block only. Shown for a planned session,
 * not over, inside a block.
 */

export function canKeep(workout: Workout, blocks: Block[], today: string): boolean {
  return workout.status === "planned" && workout.type !== "race" && workout.type !== "rest" && workout.date >= today && !!blockOn(workout.date, blocks);
}

export function KeepChoice({ workout, blocks, onChanged }: { workout: Workout; blocks: Block[]; onChanged: () => void }) {
  const [value, setValue] = useState<Keep | null>(workout.keep ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const block = blockOn(workout.date, blocks);
  if (!block) return null;
  const end = blockEnd(block);
  const more = Math.floor(daysBetween(workout.date, end) / 7);
  const pick = async (keep: Keep | null) => {
    if (keep === value || busy) return;
    const was = value;
    setValue(keep); setBusy(true); setErr(null);
    try { await api(`/workouts/${workout.id}/keep`, { method: "PUT", body: { keep } }); onChanged(); }
    catch (e) { setValue(was); setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const options: { keep: Keep | null; title: string; sub: string }[] = [
    { keep: null, title: t("keep.free"), sub: t("keep.freeSub") },
    { keep: "one", title: t("keep.one"), sub: t("keep.oneSub", { date: fmtDay(workout.date, { weekday: "long", day: "numeric", month: "long" }) }) },
    { keep: "weekly", title: t("keep.weekly", { day: WEEKDAY_LONG[weekday(workout.date)] }),
      sub: more > 0 ? tn("keep.weeklySub", more, { week: weekNumber(end) }) : t("keep.weeklyLast") },
  ];
  return (
    <fieldset className="mt-4 space-y-2 border-t border-border pt-4" disabled={busy}>
      <legend className="float-left mb-2 w-full text-[15px] font-semibold">{t("keep.title")}</legend>
      {options.map((o) => {
        const on = o.keep === value;
        return (
          <label key={o.keep ?? "free"} className={cn("grid min-h-16 cursor-pointer grid-cols-[1.25rem_minmax(0,1fr)] items-center gap-3 rounded-inset px-3.5 py-2.5",
            on ? "bg-accent ring-[1.5px] ring-inset ring-primary" : "bg-muted")}>
            <input type="radio" name={`keep-${workout.id}`} checked={on} onChange={() => void pick(o.keep)} className="size-5 accent-primary" />
            <span>
              <span className="block text-[15px] font-semibold">{o.title}</span>
              <span className="block text-[13px] text-muted-foreground">{o.sub}</span>
            </span>
          </label>
        );
      })}
      {value && <p className="rounded-inset bg-accent px-3.5 py-3 text-sm text-accent-foreground">{t("keep.note")}</p>}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </fieldset>
  );
}

/** The lock on a kept session (a padlock, as on the canvas): `label` says it for screen readers. */
export function LockIcon({ className, label }: { className?: string; label: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={label}>
      <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
