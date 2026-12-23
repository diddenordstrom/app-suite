import { Badge } from "./ui";
import { courseTotals } from "@/shared/swimrun";
import { swimrunEffort } from "@/shared/sports";
import type { MonthStatus, SessionOutcome, WeekStatus } from "@/shared/compliance";
import { countsAsEasy } from "@/shared/zones";
import { isTriSport, type Block, type Effort, type TriSport, type Workout } from "@/shared/types";
import { effortOf } from "@/shared/sports";
import { fmtDuration, fmtMetres, fmtPlanMin } from "@/shared/format";
import { toDate } from "@/shared/dates";
import type { Countdown } from "@/shared/recovery";
import { locale, t, tn, type MsgKey } from "./i18n";

/* Small presentational pieces shared by pages. Status always has a label, never colour alone. */

export function StatusBadge({ status }: { status: WeekStatus | MonthStatus }) {
  const tone = status === "on_track" ? "success" : status === "behind" || status === "overreaching" ? "warning" : "neutral";
  return <Badge tone={tone}>{t(`status.${status}`)}</Badge>;
}

const OUTCOME_TONE: Record<SessionOutcome, "success" | "warning" | "neutral"> = {
  done: "success", short: "neutral", to_do: "neutral", missed: "neutral", skipped: "neutral", dropped: "neutral", upcoming: "neutral", rest: "neutral",
};

export function OutcomeBadge({ outcome }: { outcome: SessionOutcome }) {
  return <Badge tone={OUTCOME_TONE[outcome]}>{t(`outcome.${outcome}`)}</Badge>;
}

export function EasyBadge({ score }: { score: number | null }) {
  if (score == null) return null;
  const easy = countsAsEasy(score);
  return <Badge tone={easy ? "success" : "neutral"} title={t("easy.title")}>{t(easy ? "easy.badge" : "easy.badgeNot", { pct: Math.round(score * 100) })}</Badge>;
}

export const TYPE_COLOR: Record<Workout["type"], string> = {
  easy: "var(--type-easy)", long: "var(--type-long)", threshold: "var(--type-threshold)", intervals: "var(--type-intervals)",
  race: "var(--type-race)", fartlek: "var(--type-steady)", cross: "var(--type-other)", strength: "var(--type-other)", rest: "var(--border)",
};

/** Block phases on their own ramp (tokens.css, chart roles); the name or kind label is always shown too, never colour alone. */
export const BLOCK_COLOR: Record<Block["kind"], string> = {
  base: "var(--phase-base)", build: "var(--phase-build)", specific: "var(--phase-specific)", taper: "var(--phase-taper)", recovery: "var(--phase-recovery)",
};

export const blockName = (b: Pick<Block, "name" | "kind">) => b.name || t(`block.kind.${b.kind}`);

/** A session's name: its sport for cross-training with one named ("Simning"), else its type. */
/** A base-rotation session (tempo, fartlek, hills) is stored as a threshold workout with a focus; it is named and explained as itself. */
const rotated = (w: Partial<Pick<Workout, "type" | "focus">>) => w.type === "threshold" && (w.focus === "tempo" || w.focus === "fartlek" || w.focus === "hills") ? w.focus : null;

/** A planned ride or swim that says what it is ("Cykel tröskel"); null for everything else, which looks as it always did. */
export function sportSession(w: Pick<Workout, "type" | "sport" | "effort">): { sport: TriSport; effort: Effort } | null {
  const effort = effortOf(w);
  return effort && isTriSport(w.sport) ? { sport: w.sport, effort } : null;
}

export function workoutName(w: Pick<Workout, "type" | "zone2" | "sport" | "effort"> & Partial<Pick<Workout, "focus">>): string {
  const ride = sportSession(w);
  if (ride) return t(`tri.session.${ride.sport}.${ride.effort}`);
  const swimrun = swimrunEffort(w);
  if (swimrun) return t(`swimrun.session.${swimrun}`);
  if (w.type === "cross" && w.sport && w.sport !== "other") return t(`sport.${w.sport}`);
  const focus = rotated(w);
  if (focus) return t(`workout.${focus}`);
  return w.type === "long" && w.zone2 ? t("workout.longEasy") : t(`workout.${w.type}`);
}

/** Why the session is there: the focus's own reason for a rotated session, else its type's. */
export function workoutWhy(w: Pick<Workout, "type"> & Partial<Pick<Workout, "focus">>): string {
  return t(`session.why.${rotated(w) ?? w.type}`);
}

/** A swimrun's course in a line: "10 km + 2 000 m". */
export const courseAmount = (c: Workout["course"], dist: (km: number) => string): string => {
  const sums = courseTotals(c);
  return [sums.runM ? dist(sums.runM / 1000) : null, sums.swimM ? fmtMetres(sums.swimM, locale) : null].filter(Boolean).join(" + ");
};

export function workoutText(w: Workout, dist: (km: number) => string): string {
  const parts = [workoutName(w)];
  const ride = sportSession(w);
  if (ride) {
    // One amount, the sport's own: a swim in metres, a ride in time. The other only when it is all there is.
    const time = w.durationMin != null ? fmtPlanMin(w.durationMin) : null, km = w.distanceKm;
    const far = km == null ? null : ride.sport === "swim" ? fmtMetres(km * 1000, locale) : dist(km);
    const amount = ride.sport === "swim" ? far ?? time : time ?? far;
    return amount ? `${parts[0]} · ${amount}` : parts[0];
  }
  const course = w.type === "cross" && w.sport === "swimrun" ? courseAmount(w.course, dist) : "";
  if (course) parts.push(course);
  if (w.distanceKm != null) parts.push(dist(w.distanceKm));
  if (w.durationMin != null) parts.push(fmtDuration(w.durationMin * 60));
  return parts.join(" · ");
}

export function fmtDay(d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  return toDate(d).toLocaleDateString(locale, { ...opts, timeZone: "UTC" });
}

export function fmtAgo(ms: number | null | undefined): string {
  if (!ms) return t("ago.never");
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return t("ago.now");
  if (min < 60) return t("ago.min", { count: min });
  const h = Math.round(min / 60);
  if (h < 48) return t("ago.hours", { count: h });
  return tn("ago.days", Math.round(h / 24));
}

/** "in 1 week, 4 days" / "today". */
export function fmtCountdown(c: Countdown): string {
  if (c.days === 0) return t("countdown.today");
  if (c.days < 0) return t("countdown.done");
  const parts = [c.weeks ? tn("countdown.weeks", c.weeks) : "", c.restDays ? tn("countdown.days", c.restDays) : ""].filter(Boolean);
  return t("countdown.in", { time: parts.join(", ") });
}

/** A stored value (pain area, skip reason) in the user's language; unknown values show as-is. */
function label(prefix: string, v: string): string {
  const k = `${prefix}.${v}` as MsgKey;
  const s = t(k);
  return s === k ? v : s;
}
export const painArea = (a: string) => label("painArea", a);
export const skipReason = (r: string) => label("skip", r);
/** A Garmin activity type key ("trail_running") in the user's language; unknown types show with spaces. */
export function activityTypeName(typeKey: string): string {
  const k = `acttype.${typeKey}` as MsgKey;
  const s = t(k);
  return s === k ? typeKey.replace(/_/g, " ") : s;
}

/** The two-arrow sync mark for "Synka" buttons. */
export function GearIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

export function SyncIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 11a8 8 0 0 0-14.5-4.5M4 4v3h3M4 13a8 8 0 0 0 14.5 4.5M20 20v-3h-3" />
    </svg>
  );
}
