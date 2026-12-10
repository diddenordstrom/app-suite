import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./http";
import { locale, t, type MsgKey } from "./i18n";
import { customName, describedOwn, exercise, isCustom, schemeFor, type Pattern, type Scheme, type TemplateId } from "@/shared/gym";
import { en as gymEn, sv as gymSv } from "./i18n/gym";
import { suggestSets, workSets, type GymSet, type SetAmount, type SetKind, type GymSessionInput, type JointFeel, type LastTime, type LayoutEntry } from "@/shared/gymplan";
import type { ISODate } from "@/shared/dates";

/*
 * The phone side of the gym module (docs/decisions/fartlek-gym-module.md): a session in progress lives in
 * the browser's storage so a reload or a lost signal keeps it, and a finished session that couldn't be
 * sent waits in an outbox until there is a connection. The server saves a session once per client id,
 * so sending it twice is harmless.
 */

export interface DraftSet extends GymSet { done: boolean }
/** `uid` keeps a row the same element while the list is reordered (drafts saved before it existed have none). */
/** `extra`: added for a gap in the week (shared/gymplan.ts `gymGaps`); left out of the layout, so a routine never keeps it. */
export interface DraftEntry { uid?: string; exercise: string; slot: Pattern | null; scheme: Scheme; note?: string; sets: DraftSet[]; extra?: boolean }
export interface Draft {
  clientId: string;
  date: ISODate;
  template: TemplateId | null;
  feel: JointFeel | null;
  workoutId: number | null;
  startedAt: number | null;
  /** The date of the runner's own version this session started from, or null when it started from the suggestion. */
  ownFrom?: ISODate | null;
  /** The date of the session from the history this one repeats ("Run again"). */
  repeatFrom?: ISODate | null;
  /** The runner's own routine it was started from (finishing it updates the routine), and its name. */
  routineId?: number | null;
  routineName?: string | null;
  /** When the last set was ticked, for the rest clock. */
  lastSetAt: number | null;
  /** The rest after the last set ticked: its exercise and the target in seconds; null once skipped. */
  rest?: { exercise: string; target: number } | null;
  entries: DraftEntry[];
}

const DRAFT_KEY = "fartlek.gym.draft";
const USED_KEY = "fartlek.gym.used";
const OUTBOX_KEY = "fartlek.gym.outbox";
const REST_KEY = "fartlek.gym.rest";

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) as T : null;
  } catch { return null; }
}
function write(key: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v));
  } catch { /* private mode or full storage: the session then lives only in memory */ }
}

const DRAFT_EVENT = "fartlek:gymdraft";
export const loadDraft = () => read<Draft>(DRAFT_KEY);
export const saveDraft = (d: Draft | null) => { write(DRAFT_KEY, d); window.dispatchEvent(new Event(DRAFT_EVENT)); };

/** The session in progress (started, not finished), kept up to date as it changes in this tab or another. */
export function useActiveDraft(): Draft | null {
  const [d, setD] = useState(() => loadDraft());
  useEffect(() => {
    const on = () => setD(loadDraft());
    window.addEventListener(DRAFT_EVENT, on);
    window.addEventListener("storage", on);
    return () => { window.removeEventListener(DRAFT_EVENT, on); window.removeEventListener("storage", on); };
  }, []);
  return d?.startedAt ? d : null;
}

/**
 * The rest to aim for after a set: what the runner set for the exercise last, else two minutes for heavy
 * work (a range starting under six reps) and one minute for everything else, warm-ups included.
 */
export function restTarget(e: Pick<DraftEntry, "exercise" | "scheme">, kind: SetKind): number {
  const own = read<Record<string, number>>(REST_KEY)?.[e.exercise];
  if (own) return own;
  return kind === "work" && e.scheme.low < 6 ? 120 : 60;
}
/** Remembers the runner's rest for an exercise (the −15/+15 buttons). */
export function saveRest(exercise: string, seconds: number) {
  write(REST_KEY, { ...read<Record<string, number>>(REST_KEY), [exercise]: seconds });
}

/** Remembers on this phone that the runner uses the gym, so the gym tab shows without asking the server again. */
export const markGymUsed = () => write(USED_KEY, true);

/**
 * Whether the gym tab shows: for a runner with gym days, a session in progress, or any logged session (asked
 * once per app start until one is found, then remembered). A runner who never lifts keeps four tabs.
 */
export function useGymUser(gymDays: number[], settingsLoaded: boolean): boolean {
  const draft = useActiveDraft();
  const [used, setUsed] = useState(() => read<boolean>(USED_KEY) === true);
  const known = used || gymDays.length > 0 || !!draft;
  useEffect(() => {
    if (known || !settingsLoaded) return;
    let live = true;
    api<unknown[]>("/gym/sessions?limit=1").then((xs) => { if (live && xs.length) { markGymUsed(); setUsed(true); } }).catch(() => {});
    return () => { live = false; };
  }, [known, settingsLoaded]);
  return known;
}

export const newClientId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** A new entry for an exercise, its work sets filled in from last time, between the planned warm-up and cool-down sets. */
export function entryFor(id: string, slot: Pattern | null, scheme: Scheme | null, last: LastTime | undefined, extra: Pick<LayoutEntry, "warmup" | "cooldown"> = {}): DraftEntry {
  const sch = scheme ?? schemeFor(id);
  const work = sch.sets > 0 ? suggestSets(id, sch, last).sets : [];
  const as = (kind: SetKind) => (x: SetAmount): GymSet => ({ kind, kg: x.kg, reps: x.reps, seconds: x.seconds });
  const sets = [...(extra.warmup ?? []).map(as("warmup")), ...work, ...(extra.cooldown ?? []).map(as("cooldown"))];
  return { uid: Math.random().toString(36).slice(2, 10), exercise: id, slot, scheme: sch, note: last?.note ?? "", sets: sets.map((s) => ({ ...s, done: false })) };
}

/** A new work set for an exercise: like its last work set, put after the work sets and before any cool-down. */
export function addWorkSet(e: DraftEntry): { sets: DraftSet[]; at: number } {
  const lastWork = [...e.sets].reverse().find((s) => s.kind === "work");
  const set: DraftSet = { ...(lastWork ?? e.sets[e.sets.length - 1] ?? { kg: null, reps: e.scheme.low, seconds: null }), kind: "work", done: false };
  let at = e.sets.length;
  while (at > 0 && e.sets[at - 1].kind === "cooldown") at--;
  return { sets: [...e.sets.slice(0, at), set, ...e.sets.slice(at)], at };
}

/** Set number among the work sets (1, 2, 3), or null for a warm-up, cool-down or drop set. */
export function workNumber(sets: GymSet[], j: number): number | null {
  return sets[j]?.kind === "work" ? sets.slice(0, j + 1).filter((s) => s.kind === "work").length : null;
}

/**
 * The session as it stands, for the next session on the same template: every exercise still in it, skipped
 * ones included, with the number of sets planned. An exercise whose sets were all removed is left out.
 */
export function layoutOf(d: Draft): LayoutEntry[] {
  return d.entries.flatMap((e) => {
    if (e.extra) return [];
    const sets = workSets(e.sets).length;
    const of = (kind: SetKind) => e.sets.filter((s) => s.kind === kind).map((s) => ({ kg: s.kg, reps: s.reps, seconds: s.seconds }));
    const warmup = of("warmup"), cooldown = of("cooldown");
    if (!sets) return [];
    return [{ exercise: e.exercise, slot: e.slot, scheme: { ...e.scheme, sets }, ...(warmup.length ? { warmup } : {}), ...(cooldown.length ? { cooldown } : {}) }];
  });
}

export function toInput(d: Draft): GymSessionInput {
  return {
    clientId: d.clientId, date: d.date, startedAt: d.startedAt, finishedAt: Date.now(), template: d.template, feel: d.feel, workoutId: d.workoutId,
    layout: layoutOf(d), routineId: d.routineId ?? null,
    entries: d.entries.map((e) => ({ exercise: e.exercise, slot: e.slot, note: e.note?.trim() || null, sets: e.sets.filter((s) => s.done).map((s) => ({ kind: s.kind, kg: s.kg, reps: s.reps, seconds: s.seconds })) })).filter((e) => e.sets.length),
  };
}

/**
 * Changes set `j` of an exercise. A new weight also goes to the sets below of the same kind that are not done
 * and still had the old weight, so 10 kg typed on the first set is suggested on the rest (one a runner set by
 * hand stays, and a warm-up weight never spills into the work sets).
 */
export function patchSet(sets: DraftSet[], j: number, patch: Partial<DraftSet>): DraftSet[] {
  const old = sets[j]?.kg ?? null;
  const kind = sets[j]?.kind;
  return sets.map((s, m) => {
    if (m === j) return { ...s, ...patch };
    if ("kg" in patch && m > j && !s.done && s.kind === kind && (s.kg ?? null) === old) return { ...s, kg: patch.kg ?? null };
    return s;
  });
}

/** The list with the item at `from` moved to `to`. */
export function moveItem<T>(xs: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= xs.length || to >= xs.length) return xs;
  const out = [...xs];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

export const outbox = () => read<GymSessionInput[]>(OUTBOX_KEY) ?? [];
export function queue(s: GymSessionInput) {
  write(OUTBOX_KEY, [...outbox().filter((x) => x.clientId !== s.clientId), s]);
}

/** Sends what waits in the outbox; a session the server refuses as invalid is dropped rather than retried forever. */
export async function flushOutbox(): Promise<number> {
  let sent = 0;
  for (const s of outbox()) {
    try {
      await api("/gym/sessions", { body: s });
      sent++;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 400)) continue;
    }
    write(OUTBOX_KEY, outbox().filter((x) => x.clientId !== s.clientId));
  }
  return sent;
}

/** Sessions waiting for a connection; tries to send them on mount and when the phone comes online. */
export function useOutbox(onSent?: () => void) {
  const [waiting, setWaiting] = useState(() => outbox().length);
  const flush = useCallback(async () => {
    if (!outbox().length) return;
    const n = await flushOutbox();
    setWaiting(outbox().length);
    if (n) onSent?.();
  }, [onSent]);
  useEffect(() => {
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [flush]);
  return waiting;
}

export const exName = (id: string) => isCustom(id) ? customName(id) : t(`ex.${id}` as MsgKey);
/** Lower case with spaces, hyphens and the like gone, so "Pull up", "pull-ups" and "Pullup" meet. */
export const normalize = (x: string) => x.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Whether an exercise matches a search: its name in both languages, the names other apps export it as
 * (Bolt), and its movement pattern, so "pull up" finds Chins whatever the UI language.
 */
export function matchesSearch(id: string, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  const key = `ex.${id}` as keyof typeof gymEn;
  const terms = isCustom(id) ? [customName(id)] : [gymEn[key], gymSv[key], ...(exercise(id).aliases ?? [])];
  terms.push(patternName(id, null));
  return terms.some((x) => x && normalize(x).includes(q));
}

export const patternName = (id: string, slot: Pattern | null) => isCustom(id) && !slot && !describedOwn(id) ? t("gym.pattern.custom") : t(`gym.pattern.${slot ?? exercise(id).pattern}` as MsgKey);

export const fmtKg = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 });

/** "60 × 8, 8, 6", "8, 6, 5" (body weight), "40 s, 45 s", or "60 × 8, 62,5 × 6" when the weight changed. */
export function setsText(sets: GymSet[]): string {
  const work = workSets(sets);
  if (!work.length) return "";
  if (work.every((s) => s.seconds != null && s.reps == null)) return work.map((s) => `${s.seconds} ${t("gym.sec")}`).join(", ");
  const kgs = new Set(work.map((s) => s.kg ?? 0));
  if (kgs.size === 1) {
    const kg = work[0].kg;
    const reps = work.map((s) => s.reps ?? "–").join(", ");
    return kg ? `${fmtKg(kg)} × ${reps}` : reps;
  }
  return work.map((s) => (s.kg ? `${fmtKg(s.kg)} × ${s.reps ?? "–"}` : `${s.reps ?? "–"}`)).join(", ");
}

/** "3 × 8–10 · 62,5 kg" for the session page. */
export function planText(e: DraftEntry): string {
  const ex = exercise(e.exercise);
  const range = e.scheme.low === e.scheme.high ? `${e.scheme.low}` : `${e.scheme.low}–${e.scheme.high}`;
  const work = workSets(e.sets);
  const kg = work.find((s) => s.kg)?.kg;
  const amount = ex.load === "time" ? `${work.length} × ${range} ${t("gym.sec")}` : `${work.length} × ${range}`;
  return kg ? `${amount} · ${fmtKg(kg)} ${t("gym.kg")}` : ex.load === "bw" ? `${amount} · ${t("gym.bodyweight")}` : amount;
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
