import { type FormEvent, useMemo, useState } from "react";
import { type Find, MAX_NOTE, MAX_PLACE } from "@/shared/api";
import type { Item } from "@/shared/items";
import { bestTonight, comesBack, local, type Night, suggest } from "@/shared/night";
import type { Place } from "@/shared/places";
import { sunEclipse } from "@/shared/rare";
import { passes, returns, type Tle } from "@/shared/station";
import { Pick, TextButton } from "../components/bits";
import { Calendar } from "../components/Calendar";
import { RedChip } from "../components/RedChip";
import { Picture } from "../components/Picture";
import { PassLine } from "../components/Station";
import { clock, dayName, dayOnly, easeText, height, longDate, monthName, text, windIn } from "../format";
import { type MsgKey, t } from "../i18n";
import { go } from "../nav";
import { hintsFor } from "../hints";
import { removeFind, saveFind } from "../store";
import { Button, Input } from "../ui";

const NIGHTS = 7;
/** The space station comes and goes: a few weeks with passes nearly every evening, then weeks with none. */
function Passes({ tle, place }: { tle: Tle | null; place: Place }) {
  const { next, back } = useMemo(() => {
    const now = Date.now(), next = tle ? passes(tle, place, now - 5 * 60_000, now + NIGHTS * 864e5).filter((p) => p.to.t > now).slice(0, 6) : [];
    return { next, back: tle && !next.length ? returns(tle, place, now) : null };
  }, [tle, place]);
  if (!tle) return <p className="my-3 text-muted-foreground">{t("station.unknown")}</p>;
  if (!next.length) return <p className="my-3">{t("station.none")} {back && t("station.back", { day: dayOnly(local(back).date) })}</p>;
  return (
    <section>
      <h2 className="mt-5 text-xl">{t("station.next")}</h2>
      <ul>{next.map((p) => <li key={p.from.t} className="border-b border-border py-2.5"><span className="text-sm text-muted-foreground">{dayName(local(p.from.t).date)}</span><PassLine p={p} /></li>)}</ul>
    </section>
  );
}

/** The next eclipse of the sun, a year ahead: it is not every year that there is one. */
function NextSun({ place }: { place: Place }) {
  const next = useMemo(() => sunEclipse(Date.now(), 366, place), [place]);
  return <p className="my-3 font-semibold">{next ? t("sun.next", { day: longDate(local(next.best).date), at: clock(next.best), n: Math.round(next.part! * 10) * 10 }) : t("sun.none")}</p>;
}

function FindForm({ x, find, onDone }: { x: Item; find: Find | undefined; onDone: () => void }) {
  const today = local(Date.now()).date;
  const [date, setDate] = useState(find?.date ?? today), [place, setPlace] = useState(find?.place ?? ""), [note, setNote] = useState(find?.note ?? "");
  const save = (e: FormEvent) => { e.preventDefault(); saveFind({ id: x.id, date, place: place.trim(), note: note.trim() }); onDone(); };
  return (
    <form onSubmit={save} className="mt-3 grid gap-3 rounded-card bg-card p-4">
      <b className="font-semibold">{t("form.when")}</b>
      <Calendar value={date} today={today} onChange={setDate} />
      <label className="grid gap-1 font-semibold">{t("form.where")}<Input value={place} maxLength={MAX_PLACE} placeholder={t("form.wherePlaceholder")} onChange={(e) => setPlace(e.target.value)} className="font-normal" /></label>
      <label className="grid gap-1 font-semibold">{t("form.note")}<Input value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} className="font-normal" /></label>
      <Button type="submit" size="lg">{t(find ? "common.save" : "form.light")}</Button>
    </form>
  );
}

export function ItemPage({ x, night, place, finds, found, hint, onHint, fresh, tle, limit, better, onFound, onAim }: {
  x: Item; night: Night; place: Place; finds: Record<string, Find>; found: ReadonlySet<string>; hint: number; onHint: () => void;
  tle: Tle | null; /** The faintest star to be seen from there. */ limit: number | null; /** A place of one's own from where it is seen well, when it isn't from here. */ better: string | null; /** Lit just now. */ fresh: boolean; onFound: () => void; onAim: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const find = finds[x.id], words = text(x), moment = x.kind === "moment", best = useMemo(() => bestTonight(x, night), [x, night]);
  const back = useMemo(() => (best || moment ? null : comesBack(x, place, night.date)), [best, moment, x, place, night.date]);
  const fact = (k: MsgKey, v: string) => <div><dt className="text-sm text-muted-foreground">{t(k)}</dt><dd className="font-semibold">{v}</dd></div>;
  return (
    <>
      <div className="flex items-center justify-between gap-3"><TextButton onClick={() => go({ item: null })}>{t("item.back")}</TextButton><RedChip /></div>
      <div className="mt-1 flex items-center gap-4"><Picture x={x} lit={!!find} className="size-21 shrink-0" /><h1 className="min-w-0 text-3xl md:text-4xl">{fresh && find ? t("item.lit", { name: words.name }) : words.name}</h1></div>
      <p className="mt-2 text-muted-foreground">{words.what}</p>
      {best ? (
        <dl className="my-3 flex flex-wrap gap-x-7 gap-y-1">
          {fact("item.best", clock(night.steps[best.step]!.t))}
          {find ? <>{fact("item.look", windIn(best.az))}{fact("item.height", height(best.alt))}</> : fact("item.level", easeText(x, limit))}
        </dl>
      ) : !moment && <p className="my-3"><b className="font-semibold">{t("item.not")}</b> {back && t(back.evening ? "item.nextEvening" : "item.nextMorning", { month: monthName(back.year, back.month, night.date) })}</p>}
      {!find && better && <p className="my-2 font-semibold">{t("spots.better", { name: better })} <TextButton onClick={() => go({ tab: "spots", item: null })}>{t("spots.title")}</TextButton></p>}
      {(find || moment || x.kind === "planet") && <p className="my-2">{words.how}</p>}
      {x.id === "sol" && <NextSun place={place} />}
      {x.id === "ISS" && <Passes tle={tle} place={place} />}
      {find && (
        <>
          <p className="my-2"><b className="font-semibold">{find.place ? t("item.foundAt", { date: longDate(find.date), place: find.place }) : t("item.found", { date: longDate(find.date) })}</b> {find.note}</p>
          {!writing && <div className="flex gap-5"><TextButton onClick={() => setWriting(true)}>{t(find.place || find.note ? "item.change" : "item.write")}</TextButton><TextButton onClick={() => removeFind(x.id)}>{t("item.undo")}</TextButton></div>}
        </>
      )}
      {!find && !writing && (moment ? <Button size="lg" className="mt-3 w-full" onClick={() => setWriting(true)}>{t("item.saw")}</Button> : (
        <>
          <Button size="lg" className="mt-3 w-full" onClick={onAim}>{t("item.aim")}</Button>
          {best && (
            <>
              <ol className="mt-3" aria-live="polite">{hintsFor(x, best).slice(0, hint).map((h) => <li key={h} className="border-t border-border py-2.5">{h}</li>)}</ol>
              {hint < 3 && <div><TextButton onClick={onHint}>{t(hint ? "item.more" : "item.hint")}</TextButton></div>}
            </>
          )}
          <TextButton onClick={() => setWriting(true)}>{t("item.by")}</TextButton>
        </>
      ))}
      {writing && <FindForm x={x} find={find} onDone={() => { setWriting(false); if (!find) onFound(); }} />}
      {((find && !moment) || hint > 2 || x.id === "ISS") && <Button variant="outline" size="lg" className="mt-4 w-full md:hidden" onClick={() => go({ tab: "sky", item: x.id })}>{t("item.map")}</Button>}
      {fresh && find && <><h2 className="mt-6 text-xl">{t("item.goOn")}</h2>{suggest(night, found, { n: 2, limit }).map((s) => <Pick key={s.item.id} x={s.item} best={s.best} night={night} limit={limit} />)}</>}
    </>
  );
}
