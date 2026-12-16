import { useEffect } from "react";
import { fmtClock } from "../shared/format";
import { t } from "./i18n";
import { useSync } from "./garminSync";

/** What a button-pressed sync did to the bid for the next race (docs/decisions/fartlek-race-bid-reveal.md). Mirrors server/reveal.ts. */
export interface Reveal { bid: { raceId: number; name: string; distanceKm: number; seconds: number; before: number; deltaS: number } }

/** Seconds as `23 s` under a minute, `1:05 min` above. */
const span = (s: number) => (s < 60 ? `${s} s` : `${fmtClock(s)} min`);

/** A bottom sheet on phones and a dialog on wide screens, shown right after a sync you started. Closes on Escape or a tap outside. */
export function RevealSheet() {
  const { reveal, dismissReveal } = useSync();
  useEffect(() => {
    if (!reveal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") dismissReveal(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [reveal, dismissReveal]);
  if (!reveal) return null;
  const { name, seconds, before, deltaS } = reveal.bid;
  const faster = deltaS < 0, same = deltaS === 0;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center" onClick={dismissReveal}>
      <div role="dialog" aria-modal="true" aria-labelledby="reveal-title" onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col gap-4 rounded-t-3xl bg-background p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-lg md:rounded-3xl">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-border md:hidden" aria-hidden="true" />
        <div>
          <p className="text-sm text-muted-foreground">{t("reveal.title")} · {name}</p>
          <h2 id="reveal-title" className="mt-1 text-5xl font-bold tabular-nums tracking-tight">{fmtClock(seconds)}</h2>
          <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold tabular-nums ${same ? "bg-muted text-muted-foreground" : faster ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
            {same ? t("reveal.same") : `${faster ? "▼" : "▲"} ${t(faster ? "reveal.faster" : "reveal.slower", { time: span(Math.abs(deltaS)) })}`}
          </p>
          <p className="mt-2 text-sm text-muted-foreground tabular-nums">{t("reveal.was", { time: fmtClock(before) })}</p>
        </div>
        <button type="button" autoFocus onClick={dismissReveal} className="h-[52px] rounded-full bg-primary font-semibold text-primary-foreground">{t("reveal.done")}</button>
      </div>
    </div>
  );
}
