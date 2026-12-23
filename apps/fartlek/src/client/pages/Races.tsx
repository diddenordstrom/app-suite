import { BackArrow } from "../pagetitle";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, useAction, useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { Badge, BusyButton, Button, Card, CardTitle, ErrorText, Field, InfoTip, Input, Select } from "../ui";
import { PredictionBody } from "../perf";
import { MoreMenu } from "../moremenu";
import { AnswerKey, PastRaces } from "../raceresults";
import { fmtCountdown, fmtDay } from "../bits";
import { locale, t, tm } from "../i18n";
import type { PlanData, RacePredictionData, RaceHintsData } from "../types";
import type { Race } from "@/shared/types";
import type { RaceHints } from "@/shared/blocks";
import { fmtClock, parseGoalTime } from "@/shared/format";
import { goalPace, neededThreshold, countdown } from "@/shared/recovery";
import { todayIn } from "@/shared/dates";
import { RacePicker } from "../racepicker";
import { TriFields, useTriDraft } from "../triform";
import { TriLegs } from "../trirace";
import { SegmentedControl } from "../ui";
import { isRunRace } from "@/shared/sports";
import { courseLegs, legDistance } from "@/shared/swimrun";
import { CourseFields, courseDraft, courseOf, courseSumText, emptyCourse } from "../courseform";

const PRESETS = [{ label: () => "5 km", km: 5 }, { label: () => "10 km", km: 10 }, { label: () => t("races.half"), km: 21.0975 }, { label: () => t("races.marathon"), km: 42.195 }];

export function Races() {
  const { settings } = useSettings();
  const today = todayIn(settings.timezone);
  const { data, error, reload } = useApi<PlanData>(`/plan?from=${today}&to=${today}`);
  const [editing, setEditing] = useState<Race | null>(null);
  const fmt = useFmt();
  const del = useAction((id: number) => api(`/races/${id}`, { method: "DELETE" }), () => { setEditing(null); reloadAll(); });
  const remove = (r: Race) => { if (window.confirm(t("races.confirmRemove", { name: r.name }))) void del.run(r.id); };
  const formRef = useRef<HTMLDivElement>(null);
  const edit = (r: Race) => { setEditing(r); formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  // From the plan calendar: /plan/races?edit=<id> opens that race in the form.
  const [params, setParams] = useSearchParams();
  const editParam = Number(params.get("edit"));
  useEffect(() => {
    const r = editParam ? data?.races.find((x) => x.id === editParam) : undefined;
    if (!r) return;
    setEditing(r);
    setParams({}, { replace: true });
  }, [editParam, data, setParams]);
  const hints = useApi<RaceHintsData>("/races/hints");
  const preds = useApi<{ predictions: RacePredictionData[] }>("/races/predictions");
  const reloadAll = () => { void reload(); void hints.reload(); void preds.reload(); };
  const pred = (id: number) => preds.data?.predictions.find((p) => p.raceId === id) ?? null;
  const upcoming = data?.races.filter((r) => r.date >= today) ?? [];
  const past = data?.races.filter((r) => r.date < today).reverse() ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header className="-ml-2.5 flex items-center gap-1">
        <BackArrow to="/plan" label={t("nav.plan")} />
        <h1 className="text-2xl font-semibold">{t("races.title")}</h1>
      </header>
      <ErrorText>{error ?? del.error}</ErrorText>

      <div ref={formRef} className="scroll-mt-4"><Card>
        <CardTitle>{editing ? t("races.edit", { name: editing.name }) : t("races.add")}</CardTitle>
        <RaceForm key={editing?.id ?? "new"} race={editing} today={today} onDone={() => { setEditing(null); reloadAll(); }} onCancel={editing ? () => setEditing(null) : undefined} />
      </Card></div>

      <Card>
        <CardTitle>{t("races.upcoming")}</CardTitle>
        {upcoming.length ? (
          <ul className="divide-y divide-border">
            {upcoming.map((r) => {
              const gp = r.goalSeconds && isRunRace(r) ? goalPace(r.goalSeconds, r.distanceKm) : null;
              return (
                <li key={r.id} className="space-y-2 py-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">{r.name} <Badge>{r.priority}</Badge> <Badge className="uppercase">{fmtCountdown(countdown(today, r.date))}</Badge></div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDay(r.date)} · {isRunRace(r) ? fmt.dist(r.distanceKm, 2) : r.kind === "swimrun" ? `${t("sport.swimrun")} · ${courseSumText(r.course, fmt)}` : t("tri.races.tri")}
                        {!isRunRace(r) && r.goalSeconds != null && ` · ${t("races.goal", { time: fmtClock(r.goalSeconds) })}`}
                        {gp && <> · {t("races.goal", { time: fmtClock(r.goalSeconds!) })} = {fmt.pace(gp)} · {t("races.needsThreshold", { pace: fmt.pace(neededThreshold(gp, r.distanceKm)) })}</>}
                      </div>
                    </div>
                    <MoreMenu label={t("races.more", { name: r.name })} items={[{ label: t("common.edit"), onClick: () => edit(r) }, { label: t("common.remove"), onClick: () => remove(r), danger: true }]} />
                  </div>
                  {r.legs && <TriLegs legs={r.legs} />}
                  {hints.data?.hints[r.id] && <Hints h={hints.data.hints[r.id]} />}
                  {pred(r.id) && (
                    <div className="w-full" data-tour={r.id === upcoming[0]?.id ? "race-prediction" : undefined}>
                      <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">{t("pred.title")}<InfoTip label={t("pred.title")}>{t("chartInfo.pred")}</InfoTip></div>
                      <PredictionBody pred={pred(r.id)!} goalSeconds={r.goalSeconds} distanceKm={r.distanceKm} />
                      {r.id === upcoming[0]?.id && <div className="mt-3"><AnswerKey races={data?.races ?? []} /></div>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{t("races.noneUpcoming")}</p>}
      </Card>

      <PastRaces races={past} today={today} showKey={!upcoming.some((r) => pred(r.id))} onChange={reloadAll} onEdit={edit} onRemove={remove} />

    </div>
  );
}

function RaceForm({ race, today, onDone, onCancel }: { race: Race | null; today: string; onDone: () => void; onCancel?: () => void }) {
  const fmt = useFmt();
  const { settings } = useSettings();
  // A kind is offered when it is picked; one already on the list opens as what it is either way.
  const others = (["swimrun", "tri"] as const).filter((k) => settings.sports.includes(k) || race?.kind === k);
  const offered = others.length > 0;
  const [kind, setKind] = useState<NonNullable<Race["kind"]>>(race?.kind ?? "run");
  const tri = kind === "tri", swimrun = kind === "swimrun";
  const [course, setCourse] = useState(() => courseDraft(race?.course, fmt));
  const [splits, setSplits] = useState<string[]>(() => (race?.course?.results ?? []).map((s) => (s ? fmtClock(s) : "")));
  const read = courseOf(course, fmt), legs_ = read.course ? courseLegs(read.course) : [];
  const triApi = useTriDraft(race);
  const [draft, setDraft] = useState(triApi.initial);
  const [name, setName] = useState(race?.name ?? "");
  const [date, setDate] = useState(race?.date ?? "");
  const [dist, setDist] = useState(race ? String(Math.round(fmt.distNum(race.distanceKm) * 100) / 100) : String(fmt.distNum(42.195)));
  const [goal, setGoal] = useState(race?.goalSeconds ? fmtClock(race.goalSeconds) : "");
  const [priority, setPriority] = useState<Race["priority"]>(race?.priority ?? "A");
  const [result, setResult] = useState(race?.resultSeconds ? fmtClock(race.resultSeconds) : "");
  const [cap, setCap] = useState(race?.peakKm != null ? String(fmt.distNum(race.peakKm)) : "");
  // A new key clears the race search after a race is added.
  const [pickKey, setPickKey] = useState(0);
  // A race that has been run (or is run today) can have its official time corrected or cleared here.
  const hasResult = !!date && date <= today;
  const goalSum = tri ? triApi.total(draft, "goal") : null;
  const resultSum = tri && hasResult ? triApi.total(draft, "result") : null;
  const save = useAction(async () => {
    const goalSeconds = goalSum ?? (goal ? parseGoalTime(goal) : null);
    if (goalSum == null && goal && goalSeconds == null) throw new Error(t("races.goalFormat"));
    const resultSeconds = resultSum ?? (hasResult && result ? parseGoalTime(result) : null);
    if (hasResult && result && resultSeconds == null) throw new Error(t("rr.timeFormat"));
    const raw = Number(dist.replace(",", "."));
    const distanceKm = PRESETS.find((p) => Math.abs(fmt.distNum(p.km) - raw) < 0.01)?.km ?? fmt.fromUser(raw);
    const capRaw = cap && !tri && !swimrun ? Number(cap.replace(",", ".")) : null;
    if (capRaw != null && !(capRaw > 0)) throw new Error(t("races.peakCapFormat"));
    const peakKm = capRaw != null ? Math.round(fmt.fromUser(capRaw) * 10) / 10 : null;
    const legs = tri ? triApi.read(draft, hasResult) : null;
    let swim = {};
    if (swimrun) {
      if (!read.course) throw new Error(read.errors.length ? read.errors.map(tm).join(" ") : t("swimrun.race.legs"));
      const results = legs_.map((_, i) => (splits[i]?.trim() ? parseGoalTime(splits[i]) : null));
      if (hasResult && results.some((s, i) => s == null && splits[i]?.trim())) throw new Error(t("rr.timeFormat"));
      swim = { course: { ...read.course, ...(hasResult && results.some((s) => s != null) ? { results } : {}) } };
    }
    const body = { name, date, ...(offered ? { kind, ...(legs ? { legs } : {}), ...swim } : {}), distanceKm, goalSeconds, priority, peakKm: priority === "A" ? peakKm : null, ...(hasResult || race?.resultSeconds != null ? { resultSeconds } : {}) };
    if (race) await api(`/races/${race.id}`, { method: "PUT", body });
    else await api("/races", { body });
    if (!race) { setName(""); setDate(""); setGoal(""); setResult(""); setCap(""); setCourse(emptyCourse); setSplits([]); setDraft(triApi.initial); setPickKey((k) => k + 1); }
  }, onDone);
  return (
    <div className="space-y-3">
      {offered && (
        <SegmentedControl<NonNullable<Race["kind"]>> aria-label={t("tri.races.type")} value={kind} onChange={setKind} className="[&>button]:min-h-11"
          options={[{ value: "run", label: t("tri.races.run") }, ...others.map((k) => ({ value: k, label: k === "tri" ? t("tri.races.tri") : t("sport.swimrun") }))]} />
      )}
      {!race && !tri && !swimrun && <RacePicker key={pickKey} today={today} onPick={(r) => { setName(r.name); setDate(r.date ?? ""); setDist(String(Math.round(fmt.distNum(r.distanceKm) * 100) / 100)); }} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("settings.name")}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <Field label={t("common.date")}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {!tri && !swimrun && <Field label={t("session.distance", { unit: fmt.unit })}>
          <div className="flex gap-1">
            <Input inputMode="decimal" value={dist} onChange={(e) => setDist(e.target.value)} />
            {PRESETS.map((p) => <Button key={p.km} variant="outline" className="h-10 px-2 text-xs" onClick={() => setDist(String(Math.round(fmt.distNum(p.km) * 100) / 100))}>{p.label()}</Button>)}
          </div>
        </Field>}
        {tri && <div className="sm:col-span-2"><TriFields draft={draft} set={setDraft} api={triApi} hasResult={hasResult} /></div>}
        {swimrun && (
          <div className="space-y-2 sm:col-span-2">
            <CourseFields draft={course} onChange={setCourse} />
            {hasResult && legs_.length > 1 && !read.course?.totals && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t("swimrun.race.results")}</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {legs_.map((l, i) => (
                    <Field key={i} label={t("swimrun.race.legResult", { n: i + 1, leg: `${legDistance(l, fmt.units, locale)} ${t(l.sport === "run" ? "swimrun.act.run" : "swimrun.act.swim").toLocaleLowerCase(locale)}` })}>
                      <Input value={splits[i] ?? ""} onChange={(e) => setSplits(Array.from({ length: legs_.length }, (_, j) => (j === i ? e.target.value : splits[j] ?? "")))} placeholder={t("common.optional").toLowerCase()} className="tabular-nums" />
                    </Field>
                  ))}
                </div>
              </fieldset>
            )}
            <p className="text-xs text-muted-foreground">{t("swimrun.race.noPrediction")}</p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {goalSum != null ? (
            <Field label={t("tri.races.total")} hint={t(draft.t1.trim() || draft.t2.trim() ? "tri.races.sum" : "tri.races.sumWithout")}><Input readOnly value={fmtClock(goalSum)} className="tabular-nums" /></Field>
          ) : (
            <Field label={t(tri || swimrun ? "tri.races.total" : "races.goalTime")} hint="3:30 / 1:35:00"><Input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={t("common.optional").toLowerCase()} /></Field>
          )}
          <Field label={t("races.priority")}>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Race["priority"])}>
              <option value="A">A · {t("races.goalRace")}</option><option value="B">B</option><option value="C">C</option>
            </Select>
          </Field>
        </div>
        {priority === "A" && !tri && !swimrun && (
          <Field label={t("races.peakCap", { unit: fmt.unit })} hint={t("races.peakCapHint")}>
            <Input inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} placeholder={t("common.optional").toLowerCase()} />
          </Field>
        )}
        {resultSum != null && <Field label={t("tri.races.totalResult")} hint={t(draft.r1.trim() || draft.r2.trim() ? "tri.races.sum" : "tri.races.sumWithout")}><Input readOnly value={fmtClock(resultSum)} className="tabular-nums" /></Field>}
        {hasResult && resultSum == null && (
          <Field label={t(tri || swimrun ? "tri.races.totalResult" : "rr.time")} hint="1:38:12"><Input value={result} onChange={(e) => setResult(e.target.value)} placeholder={t("common.optional").toLowerCase()} className="tabular-nums" /></Field>
        )}
      </div>
      <div className="flex gap-2">
        <BusyButton busy={save.busy} disabled={!name || !date} onClick={() => save.run()}>{race ? t("common.save") : t("races.addButton")}</BusyButton>
        {onCancel && <Button variant="ghost" onClick={onCancel}>{t("common.cancel")}</Button>}
      </div>
      <ErrorText>{save.error}</ErrorText>
    </div>
  );
}

/** Taper suggestion (A races) and where 6–2 weeks out stands against the study bands. Hints, never pass/fail. */
function Hints({ h }: { h: RaceHints }) {
  const fmt = useFmt();
  if (!h.taper && !h.build) return null;
  const short = (d: string) => fmtDay(d, { day: "numeric", month: "short" });
  return (
    <div className="space-y-1 rounded-md bg-muted px-3 py-2 text-xs">
      <div className="font-medium">{t("races.hintsTitle")}</div>
      {h.taper && (
        <p>{h.taper.lowKm != null
          ? t("races.taperKm", { from: short(h.taper.from), low: fmt.num(h.taper.lowKm), high: fmt.num(h.taper.highKm!), unit: fmt.unit })
          : t("races.taper", { from: short(h.taper.from) })}</p>
      )}
      {h.build && h.build.weeklyKm != null && (
        <p>
          {t("races.build", { km: fmt.num(h.build.weeklyKm), unit: fmt.unit, long: h.build.longestKm != null ? fmt.dist(h.build.longestKm) : "–" })}{" "}
          <span className="text-muted-foreground">
            {h.build.volume && t(`races.${h.build.kind}.volume.${h.build.volume}` as Parameters<typeof t>[0])}{" "}
            {h.build.long && t(`races.${h.build.kind}.long.${h.build.long}` as Parameters<typeof t>[0])}
          </span>
        </p>
      )}
      <p className="text-muted-foreground">{t("races.hintsNote")}</p>
    </div>
  );
}
