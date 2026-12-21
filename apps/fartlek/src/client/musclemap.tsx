import { useMemo, useState } from "react";
import { MUSCLES, muscleLevel, sessionMuscles, type Muscle, type MuscleLevel } from "@/shared/gymmuscles";
import { customId, ownToExercise, type OwnExercise } from "@/shared/gym";
import type { GymEntry } from "@/shared/gymplan";
import { BODY } from "./bodyart";
import { exName } from "./gymlog";
import { locale, t } from "./i18n";

/*
 * What a session trained (docs/decisions/fartlek-muscle-map.md): the body in 2D, the muscles in order, and for
 * a chosen muscle the exercises behind it. Rested muscles are neutral; nothing here says a muscle was missed.
 */

const LEVELS: MuscleLevel[] = [3, 2, 1, 0];
const color = (l: MuscleLevel) => `var(--muscle-${l})`;
const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
/** Rows shown before "show all". */
const TOP = 5;
/** The weighted sets that fill a bar. */
const FULL = 8;

/** `own` is how the runner described their own exercises; one that isn't in it is named as not counted. */
export function MuscleMap({ entries, own }: { entries: GymEntry[]; own: OwnExercise[] | undefined }) {
  const { load, unknown } = useMemo(() => {
    const described = new Map((own ?? []).map((o) => [customId(o.name), ownToExercise(o)]));
    return sessionMuscles(entries, (id) => described.get(id) ?? null);
  }, [entries, own]);
  const [picked, setPicked] = useState<Muscle | null>(null);
  const [all, setAll] = useState(false);
  const order = MUSCLES.filter((m) => load[m]).sort((a, b) => load[b]!.weighted - load[a]!.weighted);
  if (!order.length) return null;
  const level = (m: Muscle) => muscleLevel(load[m]?.weighted ?? 0);
  const toggle = (m: Muscle) => setPicked(picked === m ? null : m);
  const chosen = picked && load[picked];

  return (
    <div className="space-y-3">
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
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {LEVELS.map((l) => <li key={l} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: color(l) }} />{t(`gym.muscles.level.${l}`)}</li>)}
      </ul>

      <div aria-live="polite" className="rounded-md bg-muted px-3 py-2.5 text-sm">
        {!picked ? <p className="text-muted-foreground">{t("gym.muscles.hint")}</p> : (
          <>
            <p className="flex justify-between gap-3"><strong>{t(`gym.muscle.${picked}`)}</strong>{chosen && <span className="tabular-nums text-muted-foreground">{t("gym.muscles.sets", { n: num(chosen.weighted) })}</span>}</p>
            {chosen ? (
              <ul className="mt-1.5 space-y-1">
                {chosen.from.map((p) => <li key={p.exercise} className="flex justify-between gap-3"><span>{exName(p.exercise)}</span><span className="text-right text-muted-foreground tabular-nums">{t(p.main ? "gym.muscles.main" : "gym.muscles.help", { n: p.sets })}</span></li>)}
              </ul>
            ) : <p className="text-muted-foreground">{t("gym.muscles.rest")}</p>}
          </>
        )}
      </div>

      <ul>
        {(all ? order : order.slice(0, TOP)).map((m) => (
          <li key={m}>
            <button type="button" aria-pressed={picked === m} onClick={() => toggle(m)}
              className={`-mx-2 grid min-h-11 w-[calc(100%+1rem)] grid-cols-[8.5rem_1fr_2rem] items-center gap-2 rounded-md px-2 text-left text-sm ${picked === m ? "bg-accent text-accent-foreground" : ""}`}>
              <span>{t(`gym.muscle.${m}`)}</span>
              <span aria-hidden className="block h-2 rounded-full" style={{ width: `${Math.min(100, (load[m]!.weighted / FULL) * 100)}%`, background: color(level(m)) }} />
              <span className="text-right text-muted-foreground tabular-nums">{num(load[m]!.weighted)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!all && order.length > TOP && <button type="button" onClick={() => setAll(true)} className="min-h-11 text-sm font-semibold text-primary">{t("gym.muscles.all", { n: order.length })}</button>}
      <p className="text-xs text-muted-foreground">{t("gym.muscles.how")}</p>
      {unknown.length > 0 && <p className="text-xs text-muted-foreground">{t("gym.muscles.unknown", { names: new Intl.ListFormat(locale, { type: "conjunction" }).format(unknown.map(exName)) })}</p>}
    </div>
  );
}
