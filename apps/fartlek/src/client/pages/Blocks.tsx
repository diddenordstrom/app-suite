import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ApiError, api, useAction, useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { BlocksSkeleton } from "../skeletons";
import { BusyButton, Button, Card, ErrorText, Field, Input, Dialog, Select, Spinner, cn } from "../ui";
import { BLOCK_COLOR, blockName, fmtDay } from "../bits";
import { t, tn } from "../i18n";
import type { BlocksData, BlockWithSummary } from "../types";
import { ReplanDialog } from "../suggestblock";
import { InjuryOffer } from "../racepace";
import { GoalDialog, TimeBlockView } from "../blocktime";
import { MoreMenu } from "../moremenu";
import { MarkIcon, PlainStat, ProgressStat, VerdictCard, markOf } from "../progress";
import { labelRight, raceLabels } from "../seasonlabels";
import { addDays, addMonths, daysBetween, weekNumber, weekStartOf } from "@/shared/dates";
import { blockEnd, type Push } from "@/shared/blocks";
import { EASY_SHARE_FLAG } from "@/shared/compliance";
import { BLOCK_KINDS, type Block, type BlockKind, type Race } from "@/shared/types";

/*
 * The plan's Block view (decision: sketch A). Blocks are made and changed in Skapa block (suggestblock.tsx).
 * Blocks are judged on volume and key sessions only; easy-session intensity is shown beside, never in the status.
 */

const pct = (x: number) => Math.round(x * 100);
const signedForm = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))}`;
const short = (d: string) => fmtDay(d, { day: "numeric", month: "short" });

export function BlockView({ onOpenWeek, initialSelected = null }: { onOpenWeek: (weekStart: string) => void; initialSelected?: number | null }) {
  const { data, error, reload, loading } = useApi<BlocksData>("/blocks");
  const [selected, setSelected] = useState<number | null>(initialSelected);
  const [replanning, setReplanning] = useState<{ block: BlockWithSummary; startWith: "plan" | "engine"; light?: boolean } | null>(null);
  const [changing, setChanging] = useState<BlockWithSummary | null>(null);
  const [goalOf, setGoalOf] = useState<BlockWithSummary | null>(null);
  const { settings } = useSettings();

  const current = useMemo(() => {
    if (!data?.blocks.length) return null;
    const bs = data.blocks;
    return bs.find((b) => b.id === selected)
      ?? bs.find((b) => b.summary.start <= data.today && b.summary.end >= data.today)
      ?? bs.find((b) => b.summary.start > data.today) ?? bs.at(-1)!;
  }, [data, selected]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <BlocksSkeleton />;

  return (
    <div className="space-y-4">
      {loading && <Spinner className="text-muted-foreground" />}
      {data.injury && (
        <InjuryOffer injury={data.injury}
          onReplan={(() => { const run = data.blocks.find((b) => b.summary.start <= data.today && b.summary.end >= data.today); return run ? () => setReplanning({ block: run, startWith: "engine", light: true }) : null; })()} />
      )}
      {data.blocks.length > 0 && <SeasonStrip data={data} selected={current?.id ?? null} onSelect={setSelected} />}

      {current?.summary.time ? (
        <TimeBlockView key={current.id} block={current} time={current.summary.time} today={data.today} onOpenWeek={onOpenWeek} onGoal={() => setGoalOf(current)} onSettings={() => setChanging(current)} />
      ) : current ? (
        <>
          <BlockCard block={current} today={data.today} onChange={() => setChanging(current)} onGoal={settings.sports.length ? () => setGoalOf(current) : undefined}
            onReplan={() => setReplanning({ block: current, startWith: "engine" })} onWeeks={() => setReplanning({ block: current, startWith: "plan" })} />
          <WeekRows block={current} onOpenWeek={onOpenWeek} />
        </>
      ) : (
        <Card><p className="text-sm text-muted-foreground">{t("block.none")}</p></Card>
      )}

      {replanning && <ReplanDialog block={replanning.block} startWith={replanning.startWith} options={{ thisWeek: true, light: replanning.light }} onClose={() => setReplanning(null)} onSaved={() => { setReplanning(null); void reload(); }} />}
      {goalOf && <GoalDialog block={goalOf} recentMin={data.recentMin} onClose={() => setGoalOf(null)} onSaved={() => { setGoalOf(null); void reload(); }} />}
      {changing && <ChangeDialog block={changing} onClose={() => setChanging(null)} onSaved={() => { setChanging(null); void reload(); }} />}
    </div>
  );
}

/* ---------- Season strip: blocks to scale, races, today, gaps ---------- */

export function SeasonStrip({ data, selected, onSelect }: { data: BlocksData; selected: number | null; onSelect: (id: number) => void }) {
  const { settings } = useSettings();
  const blocks = data.blocks;
  const thisWeek = weekStartOf(data.today, settings.weekStart);
  const lastEnd = blocks.map((b) => b.summary.end).sort().at(-1)!;
  const from = blocks[0].startWeek < thisWeek ? blocks[0].startWeek : thisWeek;
  const races: Race[] = data.races.filter((r) => r.date >= from && r.date <= addDays(lastEnd > data.today ? lastEnd : data.today, 120));
  const to = [lastEnd, data.today, ...races.map((r) => r.date)].sort().at(-1)!;
  const span = daysBetween(from, to) + 1;
  const pos = (d: string) => (daysBetween(from, d) / span) * 100;

  // Race names only where they have room (either way they point); otherwise just ⚑ (the name is in its title).
  const strip = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!strip.current) return;
    setWidth(strip.current.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(strip.current);
    return () => ro.disconnect();
  }, []);
  const shown = raceLabels(races.map((r) => ({ pos: pos(r.date), name: r.name })), width);
  const flagged = races.map((race, i) => ({ race, label: shown[i] }));

  const months: string[] = [];
  for (let m = addMonths(from, from.slice(8) === "01" ? 0 : 1); m <= to; m = addMonths(m, 1)) months.push(m);
  const every = Math.max(1, Math.ceil(months.length / 12));
  const gaps: { from: string; to: string }[] = [];
  blocks.forEach((b, i) => {
    const next = blocks[i + 1]?.startWeek ?? addDays(to, 1);
    const end = addDays(blockEnd(b), 1);
    if (daysBetween(end, next) >= 7) gaps.push({ from: end, to: next });
  });

  return (
    <Card className="px-4 pb-3 pt-4">
      <div className="mb-2 flex justify-between text-xs text-muted-foreground">
        <span>{fmtDay(from, { month: "short", year: "numeric" })} – {fmtDay(to, { month: "short", year: "numeric" })}</span>
      </div>
      <div ref={strip} className="relative h-24">
        <div className="absolute inset-x-0 top-7 h-9 rounded-md bg-muted" />
        {gaps.map((g) => pos(g.to) - pos(g.from) > 7 && (
          <span key={g.from} className="absolute top-9 truncate text-center text-xs text-muted-foreground" style={{ left: `${pos(g.from)}%`, width: `${pos(g.to) - pos(g.from)}%` }}>{t("block.gap")}</span>
        ))}
        {blocks.map((b) => (
          <button key={b.id} type="button" onClick={() => onSelect(b.id)} title={`${blockName(b)} · ${short(b.summary.start)} – ${short(b.summary.end)}`}
            aria-pressed={b.id === selected}
            className={cn("absolute top-7 flex h-9 items-center overflow-hidden whitespace-nowrap rounded-md border-l-4 px-1.5 text-left text-xs font-semibold text-foreground", b.id === selected && "outline-2 outline-offset-2 outline-foreground")}
            style={{ left: `${pos(b.startWeek)}%`, width: `calc(${(b.weeks * 7 / span) * 100}% - 2px)`, borderLeftColor: BLOCK_COLOR[b.kind], background: `color-mix(in oklab, ${BLOCK_COLOR[b.kind]} 28%, var(--card))` }}>
            {/* The name gives way (cut with "…", whole in the title); the weeks always show. */}
            <span className="min-w-0 truncate">{blockName(b)}</span><span className="shrink-0">&nbsp;· {b.weeks}</span>
          </button>
        ))}
        {flagged.map(({ race: r, label }) => (
          <div key={r.id} className="pointer-events-none absolute inset-y-0" style={{ left: `${pos(r.date)}%` }} title={`${r.name} · ${short(r.date)}`}>
            {/* The line stops at the blocks' edges and goes on under them, so it never cuts a block's name. */}
            <div className="absolute top-4 h-3 w-0.5 bg-foreground" />
            <div className="absolute bottom-5 top-16 w-0.5 bg-foreground" />
            <div className={cn("absolute top-0 max-w-40 truncate whitespace-nowrap text-xs font-semibold", labelRight(pos(r.date)) ? "left-1" : "right-1")}>⚑{label && ` ${r.name}`}</div>
          </div>
        ))}
        {data.today >= from && data.today <= to && (
          <div className="pointer-events-none absolute bottom-5 top-6 w-0.5 bg-signature" style={{ left: `${pos(data.today)}%` }} title={t("plan.today")} />
        )}
        <div className="absolute inset-x-0 bottom-0 h-4 text-xs text-muted-foreground">
          {months.map((m, i) => i % every === 0 && <span key={m} className="absolute" style={{ left: `${pos(m)}%` }}>{fmtDay(m, { month: "short" })}</span>)}
        </div>
      </div>
    </Card>
  );
}

/* ---------- The selected block ---------- */

function BlockCard({ block, today, onChange, onGoal, onReplan, onWeeks }: { block: BlockWithSummary; today: string; onChange: () => void; /** Give it a goal in time instead; only when another sport is on. */ onGoal?: () => void; onReplan: () => void; onWeeks: () => void }) {
  const fmt = useFmt();
  const s = block.summary;
  // Weeks not started can be re-planned toward the goal; offered more loudly once a finished week is off its target.
  const canReplan = block.startWeek <= today && s.weeks.some((w) => w.weekStart > today) && (block.goalKm != null || s.volume.totalKm > 0);
  const offTarget = s.weeks.some((w) => w.finished && w.targetKm != null && w.targetKm > 0 && Math.abs(w.actualKm / w.targetKm - 1) > 0.1);
  const easyLow = s.easy.share != null && s.easy.share < EASY_SHARE_FLAG;
  const longWarn = s.longest?.pct != null && s.longest.pct > 0.1 && s.longest.date >= today;
  const finished = s.end < today;
  const color = BLOCK_COLOR[block.kind];
  const kicker = [t(`block.kind.${block.kind}`), finished ? t("block.finished").toLocaleLowerCase() : s.weekNo && t("block.weekNo", { n: s.weekNo, total: block.weeks })].filter(Boolean).join(" · ");
  // A running block is judged on what was due so far, the same rule as its tiles and the month (decision "Numbers");
  // a finished one keeps its status. Upcoming and unplanned blocks keep theirs.
  const lowKm = markOf(s.volume.doneKm, s.volume.soFarKm, false) === "low";
  const lowKey = markOf(s.key.doneSoFar, s.key.soFar, false) === "low";
  const status = finished || s.status === "overreaching" || s.status === "upcoming" || s.status === "no_plan" ? s.status : lowKm || lowKey ? "behind" : "on_track";
  const tone = status === "on_track" ? "success" : status === "behind" || status === "overreaching" ? "warning" : "muted";
  const form = block.form?.start && block.form.end
    ? t(finished ? "block.sum.form" : "block.formNow", { from: signedForm(block.form.start.value), to: signedForm(block.form.end.value) }) : null;
  return (
    <section className="space-y-3.5" aria-labelledby="block-title">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground tabular-nums">
            <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />{kicker}
          </p>
          <h2 id="block-title" className="mt-1 font-display text-[26px] leading-[30px] font-medium">{blockName(block)}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
            {short(s.start)} – {short(s.end)}{block.goalKm != null ? ` · ${t("block.goal", { dist: fmt.dist(block.goalKm, 0) }).toLocaleLowerCase()}` : ` · ${tn("block.weeks", block.weeks)}`}
            {block.note && ` · ${block.note}`}
          </p>
        </div>
        <MoreMenu className="h-10 w-10 shrink-0" items={[...(onGoal ? [{ label: t("tri.blocks.menuGoal"), onClick: onGoal }] : []), { label: t("block.settings"), onClick: onChange }]} />
      </div>

      <div role="img" aria-label={t("block.stripLabel", { done: s.finishedWeeks, total: block.weeks })} className="flex gap-1">
        {s.weeks.map((w) => (
          <span key={w.weekStart} className={cn("h-2 flex-1 rounded-full", w.current && "ring-[1.5px] ring-signature")}
            style={{ background: w.finished ? color : w.current ? `color-mix(in oklab, ${color} 45%, var(--card))` : "var(--muted)" }} />
        ))}
      </div>

      <VerdictCard head={finished ? `${t("block.finished")}, ${t(`status.${status}`).toLocaleLowerCase()}` : t(`status.${status}`)} tone={tone}>
        {finished ? <FinishedSummary block={block} /> : status === "behind" && (
          <p>{[lowKm && t("plan.behindBy", { dist: fmt.dist(s.volume.soFarKm - s.volume.doneKm) }), canReplan && offTarget && t("block.goalOff")].filter(Boolean).join(" ")}</p>
        )}
        {form && <p className="mt-2.5 border-t border-border pt-2.5 text-[13px] text-muted-foreground tabular-nums">{form}</p>}
      </VerdictCard>

      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <ProgressStat label={t("block.volumeTile")} done={s.volume.doneKm} soFar={s.volume.soFarKm} total={s.volume.totalKm} unit={fmt.unit} fmt={(n) => fmt.num(n)}
          finished={finished} color={color} totalText={t("block.ofBlock", { n: fmt.num(s.volume.totalKm) })} />
        <ProgressStat label={t("block.key")} done={s.key.doneSoFar} soFar={s.key.soFar} total={s.key.total}
          finished={finished} color={color} totalText={t("block.ofBlock", { n: s.key.total })} />
        <PlainStat label={t("block.easy")} value={s.easy.share != null ? t("block.easyPct", { pct: pct(s.easy.share) }) : "–"}
          sub={s.easy.share == null ? t("block.easyNone") : easyLow ? t("block.easyHigh") : t("block.easyOk")} mark={s.easy.share == null ? null : easyLow ? "high" : "ok"} />
        <PlainStat label={t("block.longest")} value={s.longest ? fmt.dist(s.longest.km) : "–"} mark={longWarn ? "high" : null}
          sub={s.longest && <>{s.longest.planned && `${t("block.planned")} · `}{s.longest.pct != null && s.longest.pct > 0 && t("block.step", { sign: s.longest.pct >= 0 ? "+" : "", pct: pct(s.longest.pct) })}</>} />
      </dl>
      {s.distribution.total > 0 && (
        <p className="text-xs text-muted-foreground">{t("block.split", { low: pct(s.distribution.low), mid: pct(s.distribution.mid), high: pct(s.distribution.high) })}</p>
      )}

      {(canReplan || !finished) && (
        <div className="flex flex-wrap gap-2">
          {canReplan && <Button variant={offTarget ? "primary" : "outline"} className="h-11 flex-1 rounded-full sm:flex-none" onClick={onReplan}>{t("rp.button")}</Button>}
          {!finished && <Button variant={offTarget && canReplan ? "outline" : "primary"} className="h-11 flex-1 rounded-full sm:flex-none" onClick={onWeeks}>{t("block.change")}</Button>}
        </div>
      )}
    </section>
  );
}

/** What a finished block came to, in one or two sentences from its own numbers. */
function FinishedSummary({ block }: { block: BlockWithSummary }) {
  const s = block.summary;
  const parts = [
    s.volume.pct != null && t("block.sum.volume", { pct: s.volume.pct }),
    s.key.planned > 0 && t("block.sum.key", { done: s.key.done, planned: s.key.planned }),
    s.easy.share != null && t(s.easy.share < EASY_SHARE_FLAG ? "block.sum.easyLow" : "block.sum.easy", { pct: pct(s.easy.share) }),
  ].filter(Boolean) as string[];
  return parts.length ? <p>{parts.join(" ")}</p> : null;
}

/** One row a week: the bar (fill run, tick the week's target), km and key sessions, a check or an arrow once the week is over. */
function WeekRows({ block, onOpenWeek }: { block: BlockWithSummary; onOpenWeek: (ws: string) => void }) {
  const fmt = useFmt();
  const weeks = block.summary.weeks;
  const max = Math.max(1, ...weeks.map((w) => Math.max(w.targetKm ?? 0, w.actualKm)));
  const cols = "grid-cols-[4.25rem_minmax(0,1fr)_auto_2.25rem_1rem]";
  return (
    <section aria-labelledby="block-weeks">
      <div className="flex items-baseline justify-between px-1 pb-1.5">
        <h2 id="block-weeks" className="text-[15px] font-semibold">{t("block.weeksTitle")}</h2>
        <span aria-hidden className="text-xs text-muted-foreground">{fmt.unit} · {t("block.colKey").toLocaleLowerCase()}</span>
      </div>
      <div className="overflow-hidden rounded-xl bg-card">
        {weeks.map((w, i) => {
          const shown = w.finished || w.current;
          const mark = w.finished && w.targetKm ? markOf(w.actualKm, w.targetKm, true) : null;
          const lowEasy = w.easyShare != null && w.easyShare < EASY_SHARE_FLAG;
          return (
            <button key={w.weekStart} type="button" onClick={() => onOpenWeek(w.weekStart)}
              className={cn("grid w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-accent", cols, i > 0 && "border-t border-border", w.current && "bg-signature-soft/40")}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold tabular-nums">{t("block.weekShort", { n: weekNumber(w.weekStart) })}</span>
                <span className={cn("block truncate text-xs", w.current ? "text-signature" : "text-muted-foreground")}>
                  {w.current ? t("block.now") : w.backoff ? t("plan.backoff") : short(w.weekStart)}{lowEasy && <span className="text-warning"> · {t("block.colEasy").toLocaleLowerCase()} {pct(w.easyShare!)} %</span>}
                </span>
              </span>
              <span aria-hidden className="relative h-2 rounded-full bg-muted">
                {w.actualKm > 0 && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(w.actualKm / max) * 100}%`, background: BLOCK_COLOR[block.kind] }} />}
                {w.targetKm != null && <span className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground" style={{ left: `${(w.targetKm / max) * 100}%` }} />}
              </span>
              <span className={cn("whitespace-nowrap text-right text-sm font-semibold tabular-nums", !shown && "text-muted-foreground")}>{shown ? Math.round(fmt.distNum(w.actualKm)) : "–"} / {w.targetKm != null ? Math.round(fmt.distNum(w.targetKm)) : "–"}</span>
              <span className="text-right text-sm text-muted-foreground tabular-nums">{shown ? w.keyDone : "–"}/{w.keyPlanned}</span>
              <span className="text-center text-xs"><MarkIcon mark={mark} /></span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-xs text-muted-foreground">{t("block.clickWeek")}</p>
    </section>
  );
}

/* ---------- Change or delete a block ---------- */

function ChangeDialog({ block, onClose, onSaved }: { block: BlockWithSummary; onClose: () => void; onSaved: () => void }) {
  const { settings } = useSettings();
  const [name, setName] = useState(block.name ?? "");
  const [kind, setKind] = useState<BlockKind>(block.kind);
  const [note, setNote] = useState(block.note ?? "");
  const [start, setStart] = useState(block.startWeek);
  const [weeks, setWeeks] = useState(String(block.weeks));
  const [pushes, setPushes] = useState<Push[] | null>(null);
  const [alsoWorkouts, setAlsoWorkouts] = useState(false);
  const [deleted, setDeleted] = useState<number | null>(null);

  const save = useAction(async (pushNext: boolean) => {
    try {
      await api(`/blocks/${block.id}`, { method: "PATCH", body: { name: name || null, kind, note: note || null, startWeek: start, weeks: Number(weeks), pushNext } });
    } catch (e) {
      const d = e instanceof ApiError ? e.data as { conflict?: string; pushes?: Push[]; block?: Block } | null : null;
      if (d?.conflict === "push" && d.pushes) { setPushes(d.pushes); throw new Error(d.pushes.map((p) => tn("block.push", p.weeks, { name: blockName(p) })).join(" "), { cause: e }); }
      if (d?.block) throw new Error(t(d.conflict === "started" ? "block.started" : "block.overlap", { name: blockName(d.block) }), { cause: e });
      throw e;
    }
  }, onSaved);
  const del = useAction(async () => setDeleted((await api<{ deleted: number }>(`/blocks/${block.id}${alsoWorkouts ? "?workouts=1" : ""}`, { method: "DELETE" })).deleted));

  return (
    <Dialog open onClose={deleted != null ? onSaved : onClose} title={t("block.changeTitle", { name: blockName(block) })}>
      {deleted != null ? (
        <div className="space-y-3">
          <p className="text-sm">{tn("block.deleted", deleted)}.</p>
          <Button onClick={onSaved}>{t("common.done")}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("settings.name")}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t(`block.kind.${kind}`)} /></Field>
            <Field label={t("block.kindLabel")}>
              <Select value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>{BLOCK_KINDS.map((k) => <option key={k} value={k}>{t(`block.kind.${k}`)}</option>)}</Select>
            </Field>
            <Field label={t("block.startWeek")}><Input type="date" value={start} onChange={(e) => e.target.value && setStart(weekStartOf(e.target.value, settings.weekStart))} /></Field>
            <Field label={t("block.weeksLabel")}><Input type="number" min={1} max={52} value={weeks} onChange={(e) => { setWeeks(e.target.value); setPushes(null); }} /></Field>
          </div>
          <Field label={t("target.note")}><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></Field>
          <p className="text-xs text-muted-foreground">{t("block.edgeHint")}</p>
          <div className="flex flex-wrap gap-2">
            {pushes
              ? <BusyButton busy={save.busy} onClick={() => save.run(true)}>{t("block.pushYes")}</BusyButton>
              : <BusyButton busy={save.busy} onClick={() => save.run(false)}>{t("common.save")}</BusyButton>}
            <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          </div>
          <ErrorText>{save.error}</ErrorText>

          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">{t("block.deleteHint")}</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={alsoWorkouts} onChange={(e) => setAlsoWorkouts(e.target.checked)} /> {t("block.deleteWorkouts")}</label>
            <BusyButton variant="danger" className="h-8 text-xs" busy={del.busy} onClick={() => del.run()}>{t("block.delete")}</BusyButton>
            <ErrorText>{del.error}</ErrorText>
          </div>
        </div>
      )}
    </Dialog>
  );
}
