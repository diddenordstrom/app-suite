import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, useAction } from "./http";
import { BusyButton, Card, CardTitle, ErrorText, cn } from "./ui";
import { workoutText } from "./bits";
import { useFmt } from "./prefs";
import { t, tm } from "./i18n";
import { PlannedCard } from "./stepresults";
import { ActivityLink } from "./transitions";
import type { ActivityDetail } from "./types";
import { fmtDuration, fmtPlanMin } from "@/shared/format";
import { SPORT_FACTORS } from "@/shared/load";
import { workoutDiscipline } from "@/shared/sports";
import type { BrickLink, SportDetail } from "@/shared/sportpage";
import type { TriSport } from "@/shared/types";

/* What a ride's and a swim's page share (docs/decisions/fartlek-triathlon.md). */

/** Where each sport's threshold is set. */
export const sportSettingsPath = (sport: TriSport) => `/settings/${sport}`;

/** The numbers at the top, and under them where the load comes from and how it feeds running. */
export function HeadCard({ data, detail, children, offer }: { data: ActivityDetail; detail: SportDetail; children: ReactNode; /** A calm line about what the load couldn't be judged on. */ offer?: ReactNode }) {
  const l = data.metrics.load, fmt = useFmt();
  const why = detail.why.map((m) => ({ key: m.key, text: tm(typeof m.params?.metres === "number" ? { ...m, params: { ...m.params, metres: fmt.metres(m.params.metres).replace(/\sm$/, "") } } : m) }));
  return (
    <Card className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{children}</div>
      <div className="space-y-1 border-t border-border pt-3 text-sm">
        {why.length ? why.map((m) => <p key={m.key}>{m.text}{/[.]$/.test(m.text) ? "" : "."}</p>) : <p>{t("tri.activities.loadBy", { method: t(`load.method.${l.method}`), load: l.load })}</p>}
        <p className="text-muted-foreground">{t(`tri.activities.feeds.${detail.sport}`, { pct: Math.round(SPORT_FACTORS[detail.sport].fitness * 100), n: l.fitness })}</p>
        {offer && <p className="text-muted-foreground">{offer}</p>}
      </div>
    </Card>
  );
}

/** "Lägg in FTP": an offer, not something missing. */
export const ThresholdOffer = ({ sport }: { sport: TriSport }) => (
  <>{t(`tri.activities.offer.${sport}`)}{" "}<Link to={sportSettingsPath(sport)} className="inline-block py-2 text-primary hover:underline">{t(`tri.activities.offerLink.${sport}`)}</Link></>
);

/** The file that hasn't come, or couldn't be fetched, in one quiet line; a session logged by hand has none and says nothing. */
export function DetailNote({ data, onChange }: { data: ActivityDetail; onChange: () => void }) {
  const id = data.activity.id;
  const retry = useAction(() => api(`/activities/${encodeURIComponent(id)}/detail`, { method: "POST" }), onChange);
  if (data.detailStatus !== "failed" && data.detailStatus !== "none") return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
      <span>{t(data.detailStatus === "failed" ? "tri.activities.failed" : "tri.activities.pending")}</span>
      {data.detailStatus === "failed" && id.startsWith("garmin:") && <BusyButton variant="ghost" className="h-11" busy={retry.busy} onClick={() => retry.run()}>{t("common.tryAgain")}</BusyButton>}
      <ErrorText>{retry.error}</ErrorText>
    </div>
  );
}

/** The session it was planned as: step by step when it has steps, else what was planned beside what was done. */
export function PlannedPart({ data, onChange }: { data: ActivityDetail; onChange: () => void }) {
  const fmt = useFmt(), p = data.planned, a = data.activity;
  if (!p) return null;
  if (p.match) return <PlannedCard activityId={a.id} planned={p} lapStarts={data.laps.map((l) => l.startS ?? null)} onChange={onChange} />;
  // Done in what it was planned in: a swim's metres, a ride's time.
  const byDistance = p.workout.distanceKm != null && (workoutDiscipline(p.workout) === "swim" || p.workout.durationMin == null);
  const done = byDistance ? (data.sport?.sport === "swim" ? (data.sport.swim?.open ? t("tri.activities.about", { v: fmt.metres(a.distanceM) }) : fmt.metres(a.distanceM)) : fmt.dist(a.distanceM / 1000)) : fmtPlanMin(a.durationS / 60);
  return (
    <Card className="space-y-2">
      <CardTitle className="mb-0">{t("pva.title")}</CardTitle>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t("tri.activities.planned")}</dt><dd><Link to="/plan" className="text-primary hover:underline">{workoutText(p.workout, (km) => fmt.dist(km))}</Link></dd>
        <dt className="text-muted-foreground">{t("tri.activities.done")}</dt><dd className="tabular-nums">{done}</dd>
      </dl>
      {p.workout.notes && <p className="text-sm text-muted-foreground">{p.workout.notes}</p>}
    </Card>
  );
}

/** A brick's other half, from either side: the page of what was done, or the plan while it isn't. */
export function BrickRow({ brick }: { brick: BrickLink }) {
  const fmt = useFmt(), other = workoutDiscipline(brick.workout) ?? "run";
  const link = "text-primary hover:underline";
  return (
    <Card className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-3 text-sm">
      <span className="font-medium">{t(brick.second ? `tri.activities.brick.after.${other}` : `tri.activities.brick.before.${other}`)}</span>
      {brick.activity
        ? <ActivityLink id={brick.activity.id} morph={false} className={link}>{brick.activity.name}</ActivityLink>
        : <Link to="/plan" className={link}>{workoutText(brick.workout, (km) => fmt.dist(km))}</Link>}
      {brick.gapMin != null && <span className="text-muted-foreground">{t("tri.activities.brick.gap", { n: brick.gapMin })}</span>}
    </Card>
  );
}

/** Time in five zones with their bounds: `label` writes zone i's (0–4). */
export function ZoneBars({ title, secs, label, note }: { title: string; secs: readonly number[]; label: ((i: number) => string) | null; note?: ReactNode }) {
  const total = secs.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      <ul className="space-y-1.5">
        {secs.map((s, i) => (
          <li key={i} className="flex items-center gap-2 text-xs tabular-nums">
            <span className={cn("shrink-0 whitespace-nowrap", label ? "w-24" : "w-6")}><span className="text-muted-foreground">Z{i + 1}</span>{label && <span className="ml-1.5">{label(i)}</span>}</span>
            <div aria-hidden className="h-3 min-w-0 flex-1 rounded bg-muted"><div className="h-3 rounded" style={{ width: `${(s / total) * 100}%`, background: `var(--zone-${i + 1})` }} /></div>
            <span className="w-24 shrink-0 whitespace-nowrap text-right text-muted-foreground">{Math.round((s / total) * 100)} % · {fmtDuration(s)}</span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
    </Card>
  );
}

/** Bounds of zones 1–4 that go up (watts, beats) as text: "≤ 135", "136–184", "> 257". */
export const risingLabel = (b: readonly number[] | null) => (b ? (i: number) => (i === 0 ? `≤ ${b[0]}` : i === 4 ? `> ${b[3]}` : `${b[i - 1] + 1}–${b[i]}`) : null);

export function HrZones({ detail }: { detail: SportDetail }) {
  const z = detail.hr;
  if (!z) return null;
  return <ZoneBars title={t("tri.activities.zones.hr")} secs={z.secs} label={risingLabel(z.bounds)} note={t(`tri.activities.hrFrom.${z.from ?? "watch"}`, { hr: detail.threshold?.hr ?? "" })} />;
}
