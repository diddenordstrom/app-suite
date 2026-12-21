import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { weekNumber, type ISODate } from "@/shared/dates";
import { MUSCLES, muscleLevel, sessionMuscles, WEEK_LEVEL_FROM, weekLevel, type Muscle, type MuscleLevel, type MuscleWeeks, type SessionMuscles } from "@/shared/gymmuscles";
import { customId, ownToExercise, type OwnExercise } from "@/shared/gym";
import type { GymEntry } from "@/shared/gymplan";
import type { Body, View } from "./body3d/body";
import { BODY } from "./bodyart";
import { exName } from "./gymlog";
import { locale, t } from "./i18n";
import { reducedMotion } from "./transitions";
import { BarChart, SegmentedControl } from "./ui";

/*
 * What a session trained (docs/decisions/fartlek-muscle-map.md): the body, the muscles in order, and for a chosen
 * muscle the exercises behind it. Rested muscles are neutral; nothing here says a muscle was missed. The body is
 * in 2D; with `solid` it becomes the 3D one as soon as that has loaded, and stays 2D if it can't (offline, no WebGL).
 */

const LEVELS: MuscleLevel[] = [3, 2, 1, 0];
const color = (l: MuscleLevel) => `var(--muscle-${l})`;
const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
/** Rows shown before "show all". */
const TOP = 5;
/** The weighted sets that fill a bar. */
const FULL = 8;

/** The 3D body, mounted in `host` once it has loaded. Null until then, and for good if it fails. */
function useBody(wanted: boolean, onPick: (m: Muscle) => void) {
  const host = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState<Body | null>(null);
  const [view, setView] = useState<View>("front");
  const pick = useRef(onPick);
  useEffect(() => { pick.current = onPick; });
  useEffect(() => {
    if (!wanted) return;
    let gone = false, mine: Body | null = null;
    void (async () => {
      try {
        const { mountBody } = await import("./body3d/body");
        if (gone || !host.current) return;
        mine = await mountBody(host.current, { onPick: (m) => pick.current(m), onView: setView, onLost: () => setBody(null) });
        if (gone) mine.dispose(); else setBody(mine);
      } catch (e) { console.warn("3D body", e); }
    })();
    return () => { gone = true; mine?.dispose(); };
  }, [wanted]);
  return { host, body, view, show: (v: View) => { setView(v); body?.setView(v); } };
}

/** `own` is how the runner described their own exercises; one that isn't in it is named as not counted. */
export function MuscleMap({ entries, own, solid }: { entries: GymEntry[]; own: OwnExercise[] | undefined; solid?: boolean }) {
  const data = useMemo(() => {
    const described = new Map((own ?? []).map((o) => [customId(o.name), ownToExercise(o)]));
    return sessionMuscles(entries, (id) => described.get(id) ?? null);
  }, [entries, own]);
  return (
    <Muscles data={data} levelOf={muscleLevel} solid={solid} hint={t("gym.muscles.hint")} rest={t("gym.muscles.rest")} how={t("gym.muscles.how")}
      legend={(l) => t(`gym.muscles.level.${l}`)} total={(n) => t("gym.muscles.sets", { n: num(n) })}
      bar={(_, weighted, l) => <span className="block h-2 rounded-full" style={{ width: `${Math.min(100, (weighted / FULL) * 100)}%`, background: color(l) }} />} />
  );
}

/** Sets per muscle in an average week, with the weeks as small bars (docs/decisions/fartlek-muscle-map.md#the-week). */
export function MuscleWeek({ data, starts }: { data: MuscleWeeks; starts: ISODate[] }) {
  // One scale for every muscle, so their rows can be compared.
  const top = Math.max(WEEK_LEVEL_FROM.much, ...data.weeks.flatMap((w) => Object.values(w)));
  const sets = (m: Muscle, i: number) => data.weeks[i][m] ?? 0;
  const now = starts.length - 1;
  return (
    <Muscles data={data} levelOf={weekLevel} hint={t("gym.muscles.weekHint")} rest={t("gym.muscles.weekRest")} how={t("gym.muscles.weekHow")}
      legend={(l) => t(`gym.muscles.weekLevel.${l}`)} total={(n) => t("gym.muscles.perWeek", { n: num(n) })} heading={t("gym.muscles.exercises", { n: data.averaged })}
      bar={(m) => (
        <span className="flex h-7 items-end gap-0.5">
          {starts.map((s, i) => <span key={s} className="max-w-3 min-w-px flex-1 rounded-t-[2px]" style={{ height: sets(m, i) ? `${Math.max(8, (sets(m, i) / top) * 100)}%` : 1, background: color(weekLevel(sets(m, i))) }} />)}
        </span>
      )}
      detail={(m) => (
        <BarChart height={120} color="var(--muscle-2)" yFormat={num} valueLabel={t("gym.muscles.chart", { muscle: t(`gym.muscle.${m}`) })}
          bars={starts.map((s, i) => ({ key: s, label: `v${weekNumber(s)}`, value: sets(m, i), tip: t(i === now ? "gym.muscles.weekNow" : "gym.muscles.week", { week: weekNumber(s), n: num(sets(m, i)) }) }))} />
      )} />
  );
}

interface MusclesProps {
  data: SessionMuscles; levelOf: (weighted: number) => MuscleLevel; solid?: boolean;
  hint: string; rest: string; how: string; legend: (l: MuscleLevel) => string; total: (weighted: number) => string;
  /** The graphic of a row in the list. */
  bar: (m: Muscle, weighted: number, l: MuscleLevel) => ReactNode;
  /** Above the exercises of the chosen muscle. */
  detail?: (m: Muscle) => ReactNode; heading?: string;
}

/** The body, the chosen muscle and the list; what the numbers mean comes from the session or the week. */
function Muscles({ data: { load, unknown }, levelOf, solid = false, hint, rest, how, legend, total, bar, detail, heading }: MusclesProps) {
  const [picked, setPicked] = useState<Muscle | null>(null);
  const [all, setAll] = useState(false);
  const order = MUSCLES.filter((m) => load[m]).sort((a, b) => load[b]!.weighted - load[a]!.weighted);
  const any = order.length > 0;
  const level = (m: Muscle) => levelOf(load[m]?.weighted ?? 0);
  const toggle = (m: Muscle) => setPicked(picked === m ? null : m);
  const { host, body, view, show } = useBody(solid && any, toggle);
  useEffect(() => { body?.setLevels((m) => levelOf(load[m]?.weighted ?? 0)); }, [body, load, levelOf]);
  useEffect(() => { body?.pick(picked, false); }, [body, picked]);
  if (!any) return null;
  /** From the list: the body turns to the muscle, and scrolls into view if it isn't. */
  const find = (m: Muscle) => {
    toggle(m);
    if (!body || picked === m) return;
    body.pick(m, true);
    host.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  };
  const chosen = picked && load[picked];

  const flat = (
    <svg viewBox="0 0 232 176" role="img" aria-label={t("gym.muscles.map")} className="mx-auto block w-full max-w-md">
      {(["front", "back"] as const).map((side, i) => [1, -1].map((dir) => (
        <g key={`${side}${dir}`} transform={`translate(${58 + i * 116} -5) scale(${dir} 1)`}>
          <path d={BODY[side].outline} fill="var(--muscle-body)" />
          {(Object.entries(BODY[side].muscles) as [Muscle, string][]).map(([m, d]) => (
            <path key={m} d={d} fill={color(level(m))} onClick={() => toggle(m)}
              className="cursor-pointer transition-opacity motion-reduce:transition-none" opacity={picked && picked !== m ? 0.3 : 1} />
          ))}
        </g>
      )))}
    </svg>
  );

  return (
    <div className="space-y-3">
      {solid ? (
        <>
          <div ref={host} role={body ? "img" : undefined} aria-label={body ? t("gym.muscles.map3d") : undefined} className="relative flex h-104 scroll-mt-20 items-center">
            {!body && flat}
          </div>
          {body && (
            <SegmentedControl<View> className="flex [&>button]:min-h-11" aria-label={t("gym.muscles.view")} value={view} onChange={show}
              options={(["front", "back", "spin"] as const).map((v) => ({ value: v, label: t(`gym.muscles.view.${v}`) }))} />
          )}
        </>
      ) : flat}
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {LEVELS.map((l) => <li key={l} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: color(l) }} />{legend(l)}</li>)}
      </ul>

      <div aria-live="polite" className="rounded-md bg-muted px-3 py-2.5 text-sm">
        {!picked ? <p className="text-muted-foreground">{hint}</p> : (
          <>
            <p className="flex justify-between gap-3"><strong>{t(`gym.muscle.${picked}`)}</strong>{chosen && <span className="tabular-nums text-muted-foreground">{total(chosen.weighted)}</span>}</p>
            {chosen && detail && <div className="mt-2">{detail(picked)}</div>}
            {chosen && heading && <p className="mt-2 text-xs text-muted-foreground">{heading}</p>}
            {chosen ? (
              <ul className="mt-1.5 space-y-1">
                {chosen.from.map((p) => <li key={p.exercise} className="flex justify-between gap-3"><span>{exName(p.exercise)}</span><span className="text-right text-muted-foreground tabular-nums">{t(p.main ? "gym.muscles.main" : "gym.muscles.help", { n: p.sets })}</span></li>)}
              </ul>
            ) : <p className="text-muted-foreground">{rest}</p>}
          </>
        )}
      </div>

      <ul>
        {(all ? order : order.slice(0, TOP)).map((m) => (
          <li key={m}>
            <button type="button" aria-pressed={picked === m} onClick={() => find(m)}
              className={`-mx-2 grid min-h-11 w-[calc(100%+1rem)] grid-cols-[8.5rem_1fr_2rem] items-center gap-2 rounded-md px-2 text-left text-sm ${picked === m ? "bg-accent text-accent-foreground" : ""}`}>
              <span>{t(`gym.muscle.${m}`)}</span>
              <span aria-hidden>{bar(m, load[m]!.weighted, level(m))}</span>
              <span className="text-right text-muted-foreground tabular-nums">{num(load[m]!.weighted)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!all && order.length > TOP && <button type="button" onClick={() => setAll(true)} className="min-h-11 text-sm font-semibold text-primary">{t("gym.muscles.all", { n: order.length })}</button>}
      <p className="text-xs text-muted-foreground">{how}</p>
      {unknown.length > 0 && <p className="text-xs text-muted-foreground">{t("gym.muscles.unknown", { names: new Intl.ListFormat(locale, { type: "conjunction" }).format(unknown.map(exName)) })}</p>}
    </div>
  );
}
