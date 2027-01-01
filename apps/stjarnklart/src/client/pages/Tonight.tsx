import { type ReactNode, useMemo } from "react";
import { ITEMS, itemOf } from "@/shared/items";
import { faintest } from "@/shared/light";
import { type Clouds, type Night, nextClear, suggest } from "@/shared/night";
import type { Place } from "@/shared/places";
import { darkest, type Spot, type SpotNight, trip } from "@/shared/spots";
import type { Rare } from "@/shared/rare";
import type { Pass } from "@/shared/station";
import { Pick, Progress, TextButton } from "../components/bits";
import { Picture } from "../components/Picture";
import { RareCard } from "../components/RareCard";
import { PassLine } from "../components/Station";
import { LightCard } from "../components/LightCard";
import { PhoneRed } from "../components/PhoneRed";
import { clock, names, roughly, weekday } from "../format";
import { t } from "../i18n";
import { go, goSpots } from "../nav";
import { Spinner } from "../ui";

/** How clear it is, hour by hour. Grey where it is not dark. */
function Strip({ night, label }: { night: Night; label: string }) {
  return (
    <figure className="my-4">
      <div role="img" aria-label={label} className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-[3px] text-center text-xs text-muted-foreground tabular-nums">
        {night.steps.filter((_, i) => i % 4 === 0 && i < 64).map((s) => (
          <div key={s.t}><div className="flex h-14 items-end border-b border-border"><i className="block min-h-[3px] w-full rounded-t bg-(--clear)" style={{ height: `${100 - (s.cloud ?? 100)}%`, opacity: s.sun < -8 ? 1 : 0.35 }} /></div>{clock(s.t).slice(0, 2)}</div>
        ))}
      </div>
      <figcaption className="mt-1 text-sm text-muted-foreground">{t("tonight.strip")}</figcaption>
    </figure>
  );
}

export function Tonight({ ahead, night, place, clouds, loading, found, station, rare, ratio, spots, seat, onHome }: { /** What is worth keeping an eye on later. */ ahead: ReactNode; night: Night; place: Place; clouds: Clouds; loading: boolean; found: ReadonlySet<string>; /** The space station's passes that are still to come tonight. */ station: Pass[]; /** What is up tonight and not most nights. */ rare: Rare[]; /** How bright the sky is there (light.ts). */ ratio: number | null; spots: SpotNight[]; /** The place one is at, when that is not home. */ seat: Spot | null; onHome: () => void }) {
  const limit = ratio === null ? null : faintest(ratio);
  const picks = useMemo(() => suggest(night, found, { limit }), [night, found, limit]);
  const away = useMemo(() => (seat ? null : trip(spots, limit, found)), [seat, spots, limit, found]), darker = seat ? null : darkest(spots, ratio);
  const later = useMemo(() => (night.known && !night.spells.length ? nextClear(night.date, place, clouds) : null), [night, place, clouds]);
  const lit = Math.round(night.steps[20]!.bodies.moonLit * 100), moon = t(lit > 60 ? "tonight.moonBright" : "tonight.moon", { n: lit });
  const { dark, known, spells } = night, stay = known && !spells.length;
  if (loading) return <div className="grid h-40 place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  const first = spells[0], whole = first && dark && first.from <= dark.from && first.to >= dark.to;
  const [title, lead] = !dark ? [t("tonight.light"), t("tonight.lightText")]
    : !known ? [t("tonight.unknown"), `${t("tonight.unknownText", { from: clock(dark.from), to: clock(dark.to) })} ${moon}`]
      : stay ? [t("tonight.stay"), `${t("tonight.stayText")} ${later ? t("tonight.next", { day: weekday(later.date) }) : t("tonight.noNext")}`]
        : whole ? [t("tonight.clear"), `${t("tonight.clearText", { from: clock(first.from), to: clock(first.to) })} ${moon}`]
          : [t("tonight.out", { from: roughly(first!.from), to: roughly(first!.to) }), `${t("tonight.outText")} ${moon}`];
  return (
    <>
      <h1 className="min-h-11 text-3xl md:text-4xl">{title}</h1>
      <p className="mt-2">{lead}</p>
      {seat && <p className="mt-1 flex flex-wrap items-center gap-x-4 font-semibold">{t("spots.seated", { name: seat.name })} <TextButton onClick={onHome}>{t("spots.leave")}</TextButton></p>}
      {rare.map((r) => <RareCard key={r.item} r={r} night={night} ratio={ratio} lit={found.has(r.item)} to={darker?.name ?? null} />)}
      {known && <Strip night={night} label={title} />}
      {stay && picks.length > 0 && <h2 className="mt-6 text-xl">{t("tonight.later")}</h2>}
      {picks.map(({ item, best }) => <Pick key={item.id} x={item} best={best} night={night} limit={limit} />)}
      {dark && !picks.length && <p className="mt-3 text-muted-foreground">{t("tonight.none")}</p>}
      {away && (
        <button type="button" onClick={goSpots} className="mt-5 w-full rounded-card bg-card p-4 text-left focus-visible:outline-2 focus-visible:outline-ring">
          <span className="text-sm font-semibold text-signature-foreground">{t("spots.trip")}</span>
          <b className="block font-display text-xl leading-tight font-normal">{t("spots.tripTo", { name: away.spot.name })}</b>
          <span>{t("spots.tripText", { from: roughly(away.spell.from), to: roughly(away.spell.to), names: names(away.items) })}</span>
        </button>
      )}
      {!seat && <p className="mt-3 text-muted-foreground">{t("spots.addIn")} <button type="button" onClick={goSpots} className="min-h-11 text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">{t("settings.title")}</button></p>}
      {station.length > 0 && (
        <section className="mt-6">
          <h2 className="text-xl">{t("station.tonight")}</h2>
          {station.map((p) => (
            <button key={p.from.t} type="button" onClick={() => go({ item: "ISS" })} className="mt-2.5 grid w-full grid-cols-[4rem_minmax(0,1fr)] items-center gap-3.5 rounded-card bg-card p-3 text-left focus-visible:outline-2 focus-visible:outline-ring">
              <Picture x={itemOf("ISS")!} lit={found.has("ISS")} className="size-16" /><span><PassLine p={p} night={night} /></span>
            </button>
          ))}
        </section>
      )}
      {ahead}
      {ratio !== null && <LightCard ratio={ratio} at={seat?.name ?? null} />}
      <PhoneRed />
      <h2 className="mt-7 text-xl">{t("tonight.sky")}</h2>
      <p>{t("tonight.lit", { n: found.size, all: ITEMS.length })}</p>
      <Progress n={found.size} all={ITEMS.length} />
    </>
  );
}
