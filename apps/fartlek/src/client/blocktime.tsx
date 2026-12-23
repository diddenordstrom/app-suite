import { useState } from "react";
import { ApiError, api, useAction, useApi } from "./http";
import { useFmt, useSettings } from "./prefs";
import { BusyButton, Button, Dialog, DialogActions, ErrorText, Field, FieldGroup, Input, SegmentedControl, Select, cn } from "./ui";
import { BLOCK_COLOR, blockName, fmtDay } from "./bits";
import { locale, t, tn } from "./i18n";
import type { BlocksData, BlockWithSummary } from "./types";
import { MoreMenu } from "./moremenu";
import { MarkIcon, ProgressStat, VerdictCard, markOf } from "./progress";
import { sportColor, sportName } from "./sport";
import { addDays, weekNumber, weekStartOf, type ISODate } from "@/shared/dates";
import { blockEnd, type Push } from "@/shared/blocks";
import { draftMinutes, goalBody, goalDraft, goalMinutes, GOAL_SPORTS, hourCost, typedNum, type BlockTime, type GoalDraft, type GoalKind } from "@/shared/blocktime";
import { fmtNum } from "@/shared/format";
import type { SportKey } from "@/shared/sportweek";
import { BLOCK_KINDS, type Block, type BlockKind } from "@/shared/types";

/*
 * A block in time (docs/decisions/fartlek-triathlon.md): shown in place of the run block once another sport is part of it or its goal
 * is in hours, the dialog for its goal, and a block the runner plans by hand.
 */

/** Hours without a needless decimal, for goals and the weeks' numbers: `34,6`, `36`. */
const hrs = (sec: number) => fmtNum(Math.round(sec / 360) / 10, 0, 1, locale);
const H = "\u00a0h";
/** The decimal mark a number is typed with. */
const decimal = fmtNum(0.5, 1, 1, locale)[1];
const short = (d: string) => fmtDay(d, { day: "numeric", month: "short" });

type TimeBlock = { block: BlockWithSummary; time: BlockTime; today: ISODate };

export function TimeBlockView({ block, time, today, onOpenWeek, onGoal, onSettings }: TimeBlock & { onOpenWeek: (ws: string) => void; onGoal: () => void; onSettings: () => void }) {
  const s = block.summary, color = BLOCK_COLOR[block.kind];
  const finished = s.end < today;
  // The week to plan is the one after this; a block that hasn't started, or is in its last week, has only its first or this one.
  const next = s.weeks.find((w) => w.weekStart > today) ?? s.weeks.find((w) => w.current);
  const kicker = [t(`block.kind.${block.kind}`), finished ? t("block.finished").toLocaleLowerCase() : s.weekNo && t("block.weekNo", { n: s.weekNo, total: block.weeks })].filter(Boolean).join(" · ");
  return (
    <div className="space-y-3.5">
      <section className="space-y-3.5" aria-labelledby="block-title">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[13px] text-muted-foreground tabular-nums"><span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />{kicker}</p>
            <h2 id="block-title" className="mt-1 font-display text-[26px] leading-[30px] font-medium">{blockName(block)}</h2>
            <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
              {short(s.start)} – {short(s.end)}{time.goalMin != null ? ` · ${t("tri.blocks.goal", { h: hrs(time.goalMin * 60) })}` : ` · ${tn("block.weeks", block.weeks)}`}{block.note && ` · ${block.note}`}
            </p>
          </div>
          <MoreMenu className="h-10 w-10 shrink-0" items={[{ label: t("block.settings"), onClick: onSettings }]} />
        </div>
        <div role="img" aria-label={t("block.stripLabel", { done: s.finishedWeeks, total: block.weeks })} className="flex gap-1">
          {s.weeks.map((w) => (
            <span key={w.weekStart} className={cn("h-2 flex-1 rounded-full", w.current && "ring-[1.5px] ring-signature")}
              style={{ background: w.finished ? color : w.current ? `color-mix(in oklab, ${color} 45%, var(--card))` : "var(--muted)" }} />
          ))}
        </div>
      </section>
      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,447fr)_minmax(0,513fr)] lg:items-start lg:gap-4">
        <div className="space-y-3.5 lg:space-y-3">
          <TimeVerdict block={block} time={time} finished={finished} />
          <dl className="grid grid-cols-2 gap-2">
            {time.soFarS != null && time.goalMin != null
              ? <ProgressStat label={t("tri.blocks.time")} done={time.doneS} soFar={time.soFarS} total={time.goalMin * 60} unit="h" fmt={hrs}
                  finished={finished} color={color} totalText={t("block.ofBlock", { n: `${hrs(time.goalMin * 60)}${H}` })} />
              : <div className="rounded-xl bg-card px-3.5 py-3">
                  <dt className="text-xs text-muted-foreground">{t("tri.blocks.time")}</dt>
                  <dd className="mt-0.5 tabular-nums"><span className="text-xl font-bold">{hrs(time.doneS)}</span><span className="text-sm font-medium text-muted-foreground">{H}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{t("tri.blocks.inBlock")}</span></dd>
                </div>}
            <ProgressStat label={t("block.key")} done={s.key.doneSoFar} soFar={s.key.soFar} total={s.key.total}
              finished={finished} color={color} totalText={t("block.ofBlock", { n: s.key.total })} />
          </dl>
          <Split time={time} />
          <div className="flex gap-2">
            {!finished && next && <Button className="h-11 min-w-0 flex-1 rounded-full" onClick={() => onOpenWeek(next.weekStart)}>{t("tri.blocks.planWeek", { n: weekNumber(next.weekStart) })}</Button>}
            <Button variant="outline" className="h-11 min-w-0 flex-1 rounded-full" onClick={onGoal}>{t("block.change")}</Button>
          </div>
        </div>
        <TimeWeeks block={block} time={time} onOpenWeek={onOpenWeek} />
      </div>
    </div>
  );
}

/** Where the block stands, and what its phase is for. A week below is a fact, not a debt, so it is said in grey. */
function TimeVerdict({ block, time, finished }: { block: BlockWithSummary; time: BlockTime; finished: boolean }) {
  const upcoming = block.summary.status === "upcoming";
  const due = time.soFarS ?? 0, ratio = due ? time.doneS / due : 1;
  const low = ratio < 0.9, high = ratio > 1.1;
  const head = upcoming ? t("status.upcoming") : time.soFarS == null ? t("tri.blocks.noGoal")
    : low ? t("tri.blocks.under") : high ? t("tri.blocks.over") : t("status.on_track");
  const done = `${hrs(time.doneS)}`;
  return (
    <VerdictCard head={finished ? `${t("block.finished")}${time.soFarS == null ? "" : `, ${head.toLocaleLowerCase()}`}` : head} tone={!upcoming && time.soFarS != null && !low && !high ? "success" : "muted"}>
      {!upcoming && (
        <p>
          {time.soFarS == null ? t(finished ? "tri.blocks.doneAll" : "tri.blocks.done", { done }) : t(finished ? "tri.blocks.ofAll" : "tri.blocks.ofSoFar", { done, due: hrs(due) })}
          {low && !finished && ` ${t("tri.blocks.underHint")}`}
        </p>
      )}
      <p className={cn("text-[13px] leading-[18px] text-muted-foreground", !upcoming && "mt-2.5 border-t border-border pt-2.5")}>{t(`tri.blocks.phase.${block.kind}`)}{!finished && ` ${t("tri.blocks.byHand")}`}</p>
    </VerdictCard>
  );
}

function SplitBar({ parts, label }: { parts: { sport: SportKey; v: number }[]; label: string }) {
  const sum = parts.reduce((s, p) => s + p.v, 0);
  return (
    <div role="img" aria-label={`${label}: ${parts.map((p) => `${sportName(p.sport)} ${Math.round((p.v / sum) * 100)} %`).join(", ")}`} className="flex h-3.5 gap-0.5 overflow-hidden rounded-full">
      {parts.map((p) => <span key={p.sport} style={{ flex: `${p.v} 1 0`, background: sportColor(p.sport) }} />)}
    </div>
  );
}

/** How the time and the load fall on the sports, with each sport's own goal beside what is done. */
function Split({ time }: { time: BlockTime }) {
  if (!time.rows.length) return null;
  const done = time.rows.filter((r) => r.doneS > 0), loads = done.filter((r) => r.load > 0);
  const cost = hourCost(time.rows);
  return (
    <section className="space-y-3 rounded-xl bg-card px-4 py-3.5">
      <h3 className="text-sm font-semibold">{t("tri.blocks.split")}</h3>
      {done.length > 0 && (
        <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 text-xs text-muted-foreground">
          <span aria-hidden>{t("tri.blocks.time")}</span><SplitBar label={t("tri.blocks.time")} parts={done.map((r) => ({ sport: r.sport, v: r.doneS }))} />
          {loads.length > 0 && <><span aria-hidden>{t("tri.blocks.load")}</span><SplitBar label={t("tri.blocks.load")} parts={loads.map((r) => ({ sport: r.sport, v: r.load }))} /></>}
        </div>
      )}
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px] leading-[18px]">
        {time.rows.map((r) => (
          <li key={r.sport} className="flex items-baseline gap-x-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: sportColor(r.sport) }} />
            <span className="min-w-0 flex-1 truncate">{sportName(r.sport)}</span>
            <span className="whitespace-nowrap text-muted-foreground tabular-nums">{r.goalMin != null ? t("tri.blocks.ofGoal", { done: fmtNum(r.doneS / 3600, 1, 1, locale), goal: hrs(r.goalMin * 60) }) : `${fmtNum(r.doneS / 3600, 1, 1, locale)}${H}`}</span>
          </li>
        ))}
      </ul>
      {cost && <p className="text-[13px] leading-[18px] text-muted-foreground">{t("tri.blocks.cost", { sport: t(`tri.blocks.the.${cost.sport}`), time: cost.timePct, load: cost.loadPct, a: t(`tri.blocks.of.${cost.sport}`), b: t(`tri.blocks.of.${cost.than}`) })}</p>}
    </section>
  );
}

/** One row a week: done per sport, a tick at the week's target, the hours, key sessions, and a check or an arrow once it is over. */
function TimeWeeks({ block, time, onOpenWeek }: { block: BlockWithSummary; time: BlockTime; onOpenWeek: (ws: string) => void }) {
  const max = Math.max(1, ...time.weeks.map((w) => Math.max((w.targetMin ?? 0) * 60, w.doneS))) * 1.03;
  return (
    <section aria-labelledby="block-weeks">
      <div className="flex items-baseline justify-between px-1 pb-1.5">
        <h2 id="block-weeks" className="text-[15px] font-semibold">{t("block.weeksTitle")}</h2>
        <span aria-hidden className="text-xs text-muted-foreground">{t("tri.blocks.cols")}</span>
      </div>
      <div className="overflow-hidden rounded-xl bg-card">
        {time.weeks.map((w, i) => {
          const b = block.summary.weeks[i], shown = b.finished || b.current;
          const target = w.targetMin == null ? null : w.targetMin * 60;
          const mark = b.finished && target ? markOf(w.doneS, target, true) : null;
          return (
            <button key={w.weekStart} type="button" onClick={() => onOpenWeek(w.weekStart)}
              className={cn("grid w-full grid-cols-[60px_minmax(0,1fr)_82px_32px_14px] items-center gap-2.5 px-4 py-2.5 text-left hover:bg-accent", i > 0 && "border-t border-border", b.current && "bg-signature-soft/40")}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold tabular-nums">{t("block.weekShort", { n: weekNumber(w.weekStart) })}</span>
                <span className={cn("block truncate text-xs", b.current ? "text-signature-foreground" : "text-muted-foreground")}>{b.current ? t("block.now") : w.lighter ? t("tri.blocks.lighter") : short(w.weekStart)}</span>
              </span>
              <span aria-hidden className="relative h-2.5 rounded-full bg-muted">
                {w.doneS > 0 && (
                  <span className="absolute inset-y-0 left-0 flex gap-0.5 overflow-hidden rounded-full" style={{ width: `${(w.doneS / max) * 100}%` }}>
                    {w.sports.map((x) => <span key={x.sport} style={{ flex: `${x.s} 1 0`, background: sportColor(x.sport) }} />)}
                  </span>
                )}
                {target != null && <span className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground" style={{ left: `${(target / max) * 100}%` }} />}
              </span>
              <span className={cn("whitespace-nowrap text-right text-sm font-semibold tabular-nums", !shown && "text-muted-foreground")}>{shown ? hrs(w.doneS) : "–"}{target != null && ` / ${hrs(target)}`}</span>
              <span className="text-right text-sm text-muted-foreground tabular-nums">{shown ? b.keyDone : "–"}/{b.keyPlanned}</span>
              <span className="text-center text-xs"><MarkIcon mark={mark} /></span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-xs text-muted-foreground">{t("block.clickWeek")}</p>
    </section>
  );
}

/* ---------- The goal ---------- */

const KINDS: GoalKind[] = ["hours", "sports", "km", "none"];

function Amount({ label, unit, value, onChange }: { label: string; unit: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <span className="relative block">
        <Input inputMode="decimal" className="pr-9 tabular-nums" value={value} onChange={(e) => onChange(e.target.value)} />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{unit}</span>
      </span>
    </Field>
  );
}

/** The kind of goal, its amount, and what it comes to a week beside what the last four weeks were. */
function GoalFields({ draft, onChange, weeks, recentMin }: { draft: GoalDraft; onChange: (d: GoalDraft) => void; weeks: number; recentMin: number | undefined }) {
  const fmt = useFmt();
  const { settings } = useSettings();
  // Running, and each sport that is picked or already has a goal.
  const sports = GOAL_SPORTS.filter((s) => s === "run" || settings.sports.includes(s) || !!draft.sports[s]);
  const min = draftMinutes(draft);
  const set = (p: Partial<GoalDraft>) => onChange({ ...draft, ...p });
  const lines = [
    min && weeks > 0 ? t(draft.kind === "sports" ? "tri.blocks.sum" : "tri.blocks.perWeek", { h: hrs(min * 60), week: Math.round(min / 60 / weeks) || hrs((min * 60) / weeks) }) : null,
    recentMin && draft.kind !== "km" ? t("tri.blocks.recent", { h: Math.round(recentMin / 60) || hrs(recentMin * 60) }) : null,
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      <FieldGroup label={t("tri.blocks.goalLabel")} hint={t("tri.blocks.goalHint")}>
        <SegmentedControl value={draft.kind} onChange={(kind) => set({ kind })} aria-label={t("tri.blocks.goalLabel")} className="flex w-full sm:inline-flex sm:w-auto [&_button]:min-h-9 [&_button]:px-1.5 sm:[&_button]:px-3"
          options={KINDS.map((k) => ({ value: k, label: t(`tri.blocks.kind.${k}`, { unit: fmt.unit }) }))} />
      </FieldGroup>
      {draft.kind === "hours" && <div className="w-40"><Amount label={t("tri.blocks.hours")} unit="h" value={draft.hours} onChange={(hours) => set({ hours })} /></div>}
      {draft.kind === "km" && <div className="w-40"><Amount label={t("tri.blocks.runKm", { unit: fmt.unit })} unit={fmt.unit} value={draft.km} onChange={(km) => set({ km })} /></div>}
      {draft.kind === "sports" && (
        <div className="grid grid-cols-3 gap-2.5">
          {sports.map((s) => <Amount key={s} label={sportName(s)} unit="h" value={draft.sports[s]} onChange={(v) => set({ sports: { ...draft.sports, [s]: v } })} />)}
        </div>
      )}
      {lines.length > 0 && <p aria-live="polite" className="rounded-xl bg-muted px-3 py-2.5 text-[13px] leading-[18px] text-muted-foreground tabular-nums">{lines.join(" ")}</p>}
    </div>
  );
}

const unreadable = () => new Error(t("tri.blocks.badNumber"));

/** "Ändra block" for a block in time: its name, its goal, and the runner's own hours for a week. Dates and deleting are in its settings. */
export function GoalDialog({ block, recentMin, onClose, onSaved }: { block: BlockWithSummary; recentMin: number | undefined; onClose: () => void; onSaved: () => void }) {
  const fmt = useFmt();
  const [name, setName] = useState(block.name ?? "");
  const [draft, setDraft] = useState(() => goalDraft(block, fmt.distNum, decimal));
  const weeks = block.summary.time?.weeks ?? [];
  const shown = (w: (typeof weeks)[number]) => (w.set && w.targetMin != null ? hrs(w.targetMin * 60) : "");
  const [own, setOwn] = useState<Record<ISODate, string>>(() => Object.fromEntries(weeks.map((w) => [w.weekStart, shown(w)])));
  // The shares shown are those of the saved goal, so they are left out once another one is typed.
  const same = draftMinutes(draft) === goalMinutes(block);
  const save = useAction(async () => {
    const goal = goalBody(draft, fmt.fromUser);
    const weekMinutes: Record<ISODate, number | null> = {};
    for (const w of weeks) {
      if (own[w.weekStart] === shown(w)) continue; // what is shown is rounded, what is saved is not
      const h = typedNum(own[w.weekStart]);
      if (Number.isNaN(h)) throw unreadable();
      const min = h == null ? null : Math.round(h * 60);
      if (min !== (w.set ? w.targetMin : null)) weekMinutes[w.weekStart] = min;
    }
    if (!goal) throw unreadable();
    // An untouched goal is left out: what is shown is rounded, what is saved is not.
    const touched = JSON.stringify(draft) !== JSON.stringify(goalDraft(block, fmt.distNum, decimal));
    await api(`/blocks/${block.id}`, { method: "PATCH", body: { name: name.trim() || null, ...(touched ? goal : {}), weekMinutes } });
  }, onSaved);
  return (
    <Dialog open onClose={onClose} title={t("block.change")}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save.run(); }}>
        <Field label={t("settings.name")}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t(`block.kind.${block.kind}`)} /></Field>
        <GoalFields draft={draft} onChange={setDraft} weeks={block.weeks} recentMin={recentMin} />
        {weeks.length > 0 && (draft.kind === "hours" || draft.kind === "sports") && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary">{t("tri.blocks.weekHours")}</summary>
            <p className="mb-2 text-xs text-muted-foreground">{t("tri.blocks.weekHoursHint")}</p>
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {weeks.map((w) => (
                <Field key={w.weekStart} label={t("block.weekShort", { n: weekNumber(w.weekStart) })}>
                  <Input inputMode="decimal" className="tabular-nums" value={own[w.weekStart]} onChange={(e) => setOwn({ ...own, [w.weekStart]: e.target.value })}
                    placeholder={same && !w.set && w.targetMin != null ? hrs(w.targetMin * 60) : ""} />
                </Field>
              ))}
            </div>
          </details>
        )}
        <ErrorText>{save.error}</ErrorText>
        <div className="flex gap-2 border-t border-border pt-3.5">
          <BusyButton type="submit" className="h-11" busy={save.busy}>{t("common.save")}</BusyButton>
          <Button type="button" variant="ghost" className="h-11" onClick={onClose}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ---------- A block planned by hand ---------- */

/** What a save that runs into another block says; the ones that can be pushed on are asked about first. */
function edgeError(e: unknown, onPush: () => void): unknown {
  const d = e instanceof ApiError ? e.data as { conflict?: string; pushes?: Push[]; block?: Block } | null : null;
  if (d?.conflict === "push" && d.pushes) { onPush(); return new Error(d.pushes.map((p) => tn("block.push", p.weeks, { name: blockName(p) })).join(" "), { cause: e }); }
  if (d?.block) return new Error(t(d.conflict === "started" ? "block.started" : "block.overlap", { name: blockName(d.block) }), { cause: e });
  return e;
}

/** A frame of weeks with a phase and maybe a goal, and no sessions: the runner fills the weeks. */
export function HandBlockForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const { settings } = useSettings();
  const fmt = useFmt();
  const { data } = useApi<BlocksData>("/blocks");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<BlockKind>("base");
  const [picked, setStart] = useState<ISODate | null>(null);
  const [weeks, setWeeks] = useState("4");
  const [draft, setDraft] = useState<GoalDraft>(() => goalDraft({ goalKm: null }, fmt.distNum));
  const [push, setPush] = useState(false);
  const today = data?.today;
  // From next week, or after the last block when that is later: a start that never runs into anything.
  const free = today && [addDays(weekStartOf(today, settings.weekStart), 7), ...data.blocks.map((b) => addDays(blockEnd(b), 1))].sort().at(-1)!;
  const start = picked ?? free ?? "";
  const n = Number(weeks);
  const save = useAction(async () => {
    const goal = goalBody(draft, fmt.fromUser);
    if (!goal) throw unreadable();
    try {
      onCreated((await api<{ id: number }>("/blocks", { body: { kind, name: name.trim() || null, startWeek: start, weeks: n, ...goal, pushNext: push } })).id);
    } catch (e) { throw edgeError(e, () => setPush(true)); }
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save.run(); }}>
      <p className="text-sm text-muted-foreground">{t("tri.blocks.handIntro")}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("settings.name")} className="col-span-2"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t(`block.kind.${kind}`)} /></Field>
        <Field label={t("tri.blocks.phaseLabel")} className="col-span-2" hint={t(`tri.blocks.phase.${kind}`)}>
          <Select value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>{BLOCK_KINDS.map((k) => <option key={k} value={k}>{t(`block.kind.${k}`)}</option>)}</Select>
        </Field>
        <Field label={t("block.startWeek")}><Input type="date" required value={start} onChange={(e) => { if (e.target.value) setStart(weekStartOf(e.target.value, settings.weekStart)); setPush(false); }} /></Field>
        <Field label={t("block.weeksLabel")}><Input type="number" required min={1} max={52} value={weeks} onChange={(e) => { setWeeks(e.target.value); setPush(false); }} /></Field>
      </div>
      <GoalFields draft={draft} onChange={setDraft} weeks={n} recentMin={data?.recentMin} />
      <ErrorText>{save.error}</ErrorText>
      <DialogActions>
        <Button type="button" variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
        <BusyButton type="submit" busy={save.busy} disabled={!start}>{push ? t("block.pushYes") : t("tri.blocks.create")}</BusyButton>
      </DialogActions>
    </form>
  );
}
