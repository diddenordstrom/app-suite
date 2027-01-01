import { useMemo } from "react";
import { ITEMS } from "@/shared/items";
import { type Clouds, type Night, nextClear, suggest } from "@/shared/night";
import type { Place } from "@/shared/places";
import { Pick, Progress } from "../components/bits";
import { PhoneRed } from "../components/PhoneRed";
import { clock, roughly, weekday } from "../format";
import { t } from "../i18n";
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

export function Tonight({ night, place, clouds, loading, found }: { night: Night; place: Place; clouds: Clouds; loading: boolean; found: ReadonlySet<string> }) {
  const picks = useMemo(() => suggest(night, found), [night, found]);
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
      <h1 className="text-3xl md:text-4xl">{title}</h1>
      <p className="mt-2">{lead}</p>
      {known && <Strip night={night} label={title} />}
      {stay && picks.length > 0 && <h2 className="mt-6 text-xl">{t("tonight.later")}</h2>}
      {picks.map(({ item, best }) => <Pick key={item.id} x={item} best={best} night={night} />)}
      {dark && !picks.length && <p className="mt-3 text-muted-foreground">{t("tonight.none")}</p>}
      <PhoneRed />
      <h2 className="mt-7 text-xl">{t("tonight.sky")}</h2>
      <p>{t("tonight.lit", { n: found.size, all: ITEMS.length })}</p>
      <Progress n={found.size} all={ITEMS.length} />
    </>
  );
}
