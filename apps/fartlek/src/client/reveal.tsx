import { useEffect, type ReactNode } from "react";
import { fmtClock } from "../shared/format";
import type { Longest, Pb } from "../shared/runchanges";
import { t } from "./i18n";
import { useSync } from "./garminSync";

/** What a button-pressed sync changed (docs/decisions/fartlek-race-bid-reveal.md). Mirrors server/reveal.ts. */
export interface Reveal {
  bid: { raceId: number; name: string; distanceKm: number; seconds: number; before: number; deltaS: number } | null;
  pbs: Pb[]; longest: Longest | null; fitness: { before: number; after: number } | null;
}

/** Seconds as `23 s` under a minute, `1:05 min` above. */
const span = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${fmtClock(s)} min`);
const distLabel = (m: number) => (m === 21097.5 ? t("reveal.half") : m === 42195 ? t("reveal.marathon") : `${m / 1000} km`);

function Row({ mark, tone, title, sub }: { mark: string; tone: "good" | "warn" | "signature" | "muted"; title: string; sub?: ReactNode }) {
  const color = { good: "text-success bg-success/15", warn: "text-warning bg-warning/15", signature: "text-signature bg-signature/15", muted: "text-muted-foreground bg-muted" }[tone];
  return (
    <li className="flex items-center gap-3 rounded-[18px] bg-card px-4 py-3.5 shadow-sm">
      <span className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold ${color}`} aria-hidden="true">{mark}</span>
      <span className="min-w-0"><b className="block text-[15px] font-semibold">{title}</b>{sub && <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{sub}</span>}</span>
    </li>
  );
}

/** Personal bests, the long-run badge and fitness: the rows the sheet and the run's own page share. */
export function ChangeRows({ pbs, longest, fitness }: { pbs: Pb[]; longest: Longest | null; fitness?: { before: number; after: number } | null }) {
  return (
    <>
      {pbs.map((p) => (
        <Row key={p.distanceM} mark="PB" tone="good" title={t("reveal.pb", { dist: distLabel(p.distanceM) })}
          sub={t("reveal.pbSub", { time: fmtClock(p.timeS), gain: span(p.prevS - p.timeS), prev: fmtClock(p.prevS) })} />
      ))}
      {longest && <Row mark="★" tone="signature" title={longest.weeks == null ? t("reveal.longestEver") : t("reveal.longest", { weeks: longest.weeks })} />}
      {fitness && <Row mark={fitness.after > fitness.before ? "↑" : "↓"} tone={fitness.after > fitness.before ? "good" : "muted"}
        title={t(fitness.after > fitness.before ? "reveal.fitnessUp" : "reveal.fitnessDown")} sub={`${fitness.before} → ${fitness.after}`} />}
    </>
  );
}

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
  const bid = reveal.bid;
  const faster = bid ? bid.deltaS < 0 : false, same = bid ? bid.deltaS === 0 : false;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay md:items-center" onClick={dismissReveal}>
      <div role="dialog" aria-modal="true" aria-labelledby="reveal-title" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92%] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-3xl bg-background p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-lg md:rounded-3xl">
        <div className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-border md:hidden" aria-hidden="true" />
        <h2 id="reveal-title" className="sr-only">{t("reveal.heading")}</h2>
        {bid && (
          <div>
            <p className="text-sm text-muted-foreground">{t("reveal.title")} · {bid.name}</p>
            <p className="mt-1 text-5xl font-bold tabular-nums tracking-tight">{fmtClock(bid.seconds)}</p>
            <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold tabular-nums ${same ? "bg-muted text-muted-foreground" : faster ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
              {same ? t("reveal.same") : `${faster ? "▼" : "▲"} ${t(faster ? "reveal.faster" : "reveal.slower", { time: span(Math.abs(bid.deltaS)) })}`}
            </p>
            <p className="mt-2 text-sm text-muted-foreground tabular-nums">{t("reveal.was", { time: fmtClock(bid.before) })}</p>
          </div>
        )}
        <ul className="flex list-none flex-col gap-2.5 p-0"><ChangeRows pbs={reveal.pbs} longest={reveal.longest} fitness={reveal.fitness} /></ul>
        <button type="button" autoFocus onClick={dismissReveal} className="h-[52px] shrink-0 rounded-full bg-primary font-semibold text-primary-foreground">{t("reveal.done")}</button>
      </div>
    </div>
  );
}

/** The run's own page: what it changed, kept after the sheet is closed. Nothing when it changed nothing. */
export function RunChanges({ changes }: { changes: { pbs: Pb[]; longest: Longest | null } | null }) {
  if (!changes || (!changes.pbs.length && !changes.longest)) return null;
  return (
    <section aria-labelledby="run-changes" className="flex flex-col gap-2.5">
      <h2 id="run-changes" className="text-sm font-semibold text-muted-foreground">{t("reveal.runChanged")}</h2>
      <ul className="flex list-none flex-col gap-2.5 p-0"><ChangeRows pbs={changes.pbs} longest={changes.longest} /></ul>
    </section>
  );
}
