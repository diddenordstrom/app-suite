import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, useApi } from "../http";
import { useSettings } from "../prefs";
import { Badge, BusyButton, Button, Card, Dialog, ErrorText, Field, IconButton, Input, SegmentedControl, Select, Spinner } from "../ui";
import { fmtDay } from "../bits";
import { t, tm, type MsgKey } from "../i18n";
import { exName, fmtKg, markGymUsed, patternName, useActiveDraft } from "../gymlog";
import { GymHeader, RoutineDialog } from "../gymroutine";
import { customId, customName, isCustom, LOADS, PATTERNS, setOwnExercises, TEMPLATE_IDS, GYM_TEMPLATES, type Load, type OwnExercise, type Pattern } from "@/shared/gym";
import { legsTag, startEntries, type GymDay, type GymRoutine, type RoutineTag } from "@/shared/gymplan";
import { todayIn } from "@/shared/dates";
import { activityPath } from "../transitions";

/*
 * The gym tab's first view (docs/decisions/fartlek-gym-module.md, "Gym tab"): today's suggestion, Fartlek's
 * templates with the runner's version of each, the runner's own routines (tagged, so one for the legs is
 * flagged the day before a key session) and their own exercises.
 */

const TAG_TONE: Record<RoutineTag, "signature" | "neutral" | "success" | "warning"> = { legs: "signature", upper: "neutral", full: "success", other: "neutral" };
const short = (d: string) => fmtDay(d, { day: "numeric", month: "short" });
const whyText = (m: GymDay["suggested"]["why"]) => tm({ key: m.key, params: m.params?.type ? { ...m.params, type: t(`workout.${m.params.type}` as MsgKey) } : m.params });

/** What a logged session is called: its routine, its template, an imported name, or a free session. */
const sessionName = (s: GymDay["logged"][number]) => s.routineName ?? (s.template ? `${t(`gym.template.${s.template}`)} · ${t(`gym.templateAbout.${s.template}`)}` : s.name ?? t("gym.free"));

/** Why a routine for the legs is a bad idea today: a key session tomorrow, or a race's taper. */
function legsWarning(day: GymDay): string | undefined {
  if (day.keyTomorrow) return t("gym.hub.legsWarn", { type: t(`workout.${day.keyTomorrow}` as MsgKey) });
  if (day.taper) return day.taper.name.trim() ? t("gym.hub.legsWarnTaper", { race: day.taper.name.trim() }) : t("gym.hub.legsWarnTaperGeneric");
  return undefined;
}

/** "Vad, Bål": the missed patterns by name. */
const gapList = (gaps: GymDay["gaps"]) => gaps.map((g) => t(`gym.pattern.${g.pattern}` as MsgKey)).join(", ");

export function GymRoutines() {
  const { settings } = useSettings();
  const { data, error, reload } = useApi<GymDay>(`/gym?date=${todayIn(settings.timezone)}`);
  const draft = useActiveDraft();
  const [editing, setEditing] = useState<GymRoutine | null>(null);
  useEffect(() => { if (data) setOwnExercises(data.own ?? []); }, [data]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <GymHeader />
      <ErrorText>{error}</ErrorText>
      {!data ? <div className="grid place-items-center py-10"><Spinner /></div> : <>
        <Card className="space-y-2">
          {draft ? <>
            <div className="text-xs font-semibold text-muted-foreground">{t("gym.hub.inProgress")}</div>
            <div className="text-lg font-semibold text-foreground">{draft.routineName ?? (draft.template ? t(`gym.template.${draft.template}`) : t("gym.free"))}</div>
            <Link to="/gym/session" className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">{t("gym.hub.continue")}</Link>
          </> : data.logged.length || data.garmin.length ? <>
            <div className="text-xs font-semibold text-success">✓ {t("gym.hub.doneToday")}</div>
            {data.logged.map((s) => (
              <div key={s.id}>
                <div className="text-lg font-semibold text-foreground">{sessionName(s)}</div>
                <p className="text-sm">{t("gym.hub.doneMeta", { sets: s.sets, kg: fmtKg(s.volume) })}</p>
              </div>
            ))}
            {/* Known only from Garmin: what was trained is unknown, so its length instead of sets and kg. */}
            {data.garmin.map((a) => (
              <div key={a.id}>
                <div className="text-lg font-semibold text-foreground">{t("gym.hub.garmin")}</div>
                <p className="text-sm">{t("gym.hub.garminMeta", { min: Math.round(a.durationS / 60) })}</p>
              </div>
            ))}
            {data.logged.length
              ? <Link to={`/gym/history?open=${data.logged[data.logged.length - 1].id}`} className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">{t("gym.hub.doneOpen")}</Link>
              : <Link to={activityPath(data.garmin[data.garmin.length - 1].id)} className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">{t("gym.hub.garminOpen")}</Link>}
            <Link to={`/gym/session?template=${data.suggested.id}`} className="block text-center text-sm font-semibold underline">{t("gym.hub.another")}</Link>
          </> : <>
            <div className="text-xs font-semibold text-muted-foreground">{t("gym.hub.today")}</div>
            <div className="text-lg font-semibold text-foreground">{t(`gym.template.${data.suggested.id}`)} · {t(`gym.templateAbout.${data.suggested.id}`)}</div>
            <p className="text-sm">{whyText(data.suggested.why)}</p>
            {data.gaps.length > 0 && <p className="text-sm font-medium">{t("gym.hub.gaps", { list: gapList(data.gaps) })}</p>}
            <Link to={`/gym/session?template=${data.suggested.id}`} className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">{t("gym.start")}</Link>
            {data.gaps.length > 0 && (
              <Link to={`/gym/session?template=${data.suggested.id}&extra=${data.gaps.map((g) => encodeURIComponent(g.exercise)).join(",")}`}
                className="block text-center text-sm font-semibold underline">{t("gym.hub.withGaps", { list: gapList(data.gaps).toLowerCase() })}</Link>
            )}
          </>}
        </Card>

        <Section title={t("gym.hub.templates")}>
          <Card className="p-0"><ul>
            {TEMPLATE_IDS.map((id) => {
              const { own, entries } = startEntries(id, data.layouts);
              return <Row key={id} to={`/gym/session?template=${id}`} title={`${t(`gym.template.${id}`)} · ${t(`gym.templateAbout.${id}`)}`}
                sub={own ? t("gym.hub.ownVersion", { n: entries.length, date: short(own.date) }) : t("gym.hub.suggestion", { n: entries.length })}
                right={`~${GYM_TEMPLATES[id].minutes} min`} />;
            })}
          </ul></Card>
        </Section>

        <Section title={`${t("gym.hub.routines")}${data.routines.length ? ` (${data.routines.length})` : ""}`}
          action={<Link to="/gym/session?routine=new" className="text-sm font-semibold text-primary">+ {t("gym.hub.newRoutine")}</Link>}>
          {data.routines.length ? (
            <Card className="p-0"><ul>
              {data.routines.map((r) => (
                <Row key={r.id} to={`/gym/session?routine=${r.id}`} title={r.name}
                  badge={<Badge tone={TAG_TONE[r.tag]}>{t(`gym.tag.${r.tag}`)}</Badge>}
                  sub={t("gym.hub.routineMeta", { n: r.entries.length, date: short(new Date(r.updatedAt).toISOString().slice(0, 10)) })}
                  warn={legsTag(r.tag) ? legsWarning(data) : undefined}
                  onEdit={() => setEditing(r)} />
              ))}
            </ul></Card>
          ) : <p className="text-sm text-muted-foreground">{t("gym.hub.routinesEmpty")}</p>}
        </Section>

        <OwnExercises day={data} onChange={reload} />
      </>}

      <RoutineDialog open={!!editing} title={editing?.name ?? ""} initial={editing ?? undefined} onClose={() => setEditing(null)}
        onSave={async (name, tag) => { await api(`/gym/routines/${editing!.id}`, { method: "PUT", body: { name, tag } }); setEditing(null); await reload(); }}
        onDelete={async () => { await api(`/gym/routines/${editing!.id}`, { method: "DELETE" }); setEditing(null); await reload(); }} />
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ to, title, sub, right, badge, warn, onEdit }: { to: string; title: string; sub: string; right?: string; badge?: ReactNode; warn?: string; onEdit?: () => void }) {
  return (
    <li className="flex items-center gap-1 border-b border-border last:border-b-0">
      <Link to={to} className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-2 pl-4">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-medium"><span className="truncate">{title}</span>{badge}</span>
          <span className="block text-xs text-muted-foreground">{sub}</span>
          {warn && <span className="block text-xs font-medium text-warning">{warn}</span>}
        </span>
        {right && <span className="shrink-0 text-xs text-muted-foreground">{right}</span>}
        <span aria-hidden className="text-muted-foreground">›</span>
      </Link>
      {onEdit && <IconButton className="mr-1 size-11" label={t("gym.hub.edit", { name: title })} onClick={onEdit}>
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </IconButton>}
    </li>
  );
}

/** The runner's own exercises: the ones described, then names typed in sessions that are not described yet. */
function OwnExercises({ day, onChange }: { day: GymDay; onChange: () => Promise<void> | void }) {
  const described = day.own ?? [];
  const known = new Set(described.map((o) => o.name));
  const undescribed = Object.keys(day.last).filter((id) => isCustom(id) && !known.has(customName(id))).map(customName);
  const [open, setOpen] = useState<{ o: OwnExercise | null; name?: string } | null>(null);
  return (
    <Section title={t("gym.own.title")} action={<button type="button" className="text-sm font-semibold text-primary" onClick={() => setOpen({ o: null })}>+ {t("gym.own.add")}</button>}>
      <p className="text-sm text-muted-foreground">{t("gym.own.hint")}</p>
      {described.length + undescribed.length ? (
        <Card className="p-0"><ul>
          {described.map((o) => (
            <li key={o.name} className="border-b border-border last:border-b-0">
              <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setOpen({ o })}>
                <span className="min-w-0 flex-1"><span className="block font-medium">{o.name}</span>
                  <span className="block text-xs text-muted-foreground">{patternName(customId(o.name), o.pattern)} · {t(`gym.load.${o.load}`)}</span></span>
                <span aria-hidden className="text-muted-foreground">›</span>
              </button>
            </li>
          ))}
          {undescribed.map((name) => (
            <li key={name} className="border-b border-border last:border-b-0">
              <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setOpen({ o: null, name })}>
                <span className="min-w-0 flex-1"><span className="block font-medium">{exName(customId(name))}</span>
                  <span className="block text-xs text-warning">{t("gym.own.undescribed")}</span></span>
                <span aria-hidden className="text-muted-foreground">›</span>
              </button>
            </li>
          ))}
        </ul></Card>
      ) : <p className="text-sm text-muted-foreground">{t("gym.own.empty")}</p>}
      <ExerciseDialog open={!!open} own={open?.o ?? null} name={open?.name} onClose={() => setOpen(null)} onDone={async () => { setOpen(null); await onChange(); }} />
    </Section>
  );
}

function ExerciseDialog({ open, own, name: given, onClose, onDone }: { open: boolean; own: OwnExercise | null; name?: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [load, setLoad] = useState<Load>("kg");
  const [pattern, setPattern] = useState<Pattern>("push");
  const [step, setStep] = useState("2.5");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName(own?.name ?? given ?? ""); setLoad(own?.load ?? "kg"); setPattern(own?.pattern ?? "push"); setStep(String(own?.step ?? 2.5)); setError(null);
  }, [open, own, given]);
  const fixedName = !!own || !!given;
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await f(); markGymUsed(); await onDone(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const stepNum = Number(step.replace(",", "."));
  const ok = name.trim() && (load === "time" || (Number.isFinite(stepNum) && stepNum >= 0 && stepNum <= 50));
  return (
    <Dialog open={open} onClose={onClose} title={fixedName ? name : t("gym.own.add")}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) void run(() => api("/gym/exercises", { method: "PUT", body: { name: name.trim(), load, pattern, step: load === "time" ? 0 : stepNum } })); }}>
        {!fixedName && <Field label={t("gym.routine.name")}><Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus /></Field>}
        <Field label={t("gym.own.load")}>
          <SegmentedControl aria-label={t("gym.own.load")} className="w-full [&>button]:flex-1" value={load} options={LOADS.map((v) => ({ value: v, label: t(`gym.load.${v}`) }))} onChange={setLoad} />
        </Field>
        <Field label={t("gym.own.pattern")}>
          <Select value={pattern} onChange={(e) => setPattern(e.target.value as Pattern)}>
            {PATTERNS.map((p) => <option key={p} value={p}>{t(`gym.pattern.${p}`)}</option>)}
          </Select>
        </Field>
        {load !== "time" && <Field label={t("gym.own.step")}><Input inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value)} /></Field>}
        <ErrorText>{error}</ErrorText>
        <BusyButton type="submit" className="h-11 w-full" busy={busy} disabled={!ok}>{t("gym.routine.save")}</BusyButton>
        {own && <Button type="button" variant="ghost" className="w-full text-danger" disabled={busy}
          onClick={() => void run(() => api(`/gym/exercises/${encodeURIComponent(own.name)}`, { method: "DELETE" }))}>{t("gym.own.delete")}</Button>}
      </form>
    </Dialog>
  );
}
