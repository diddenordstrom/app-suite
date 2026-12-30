import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Dialog } from "@homelab/ui";
import { CLUB_GOAL_MAX, GOAL_MAX, type ClubGoal, type GoalPage } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { list, month, t } from "../i18n";
import { Ask, Back, Bookmarks, ErrorLine, Moment, Screen, Switch, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { YearShelf } from "../ui/YearShelf";
import { BookSearch } from "./Search";

export function GoalScreen() {
  const { year } = useParams();
  const { data, error } = useQuery<GoalPage>(year ? `/goals/${year}` : "/goals");
  const [setting, setSetting] = useState(false);
  if (!data) return <Waiting error={error} />;
  if (data.open && (data.target === null || setting)) return <Setting key={data.year} page={data} onDone={() => setSetting(false)} />;
  return <Shelf page={data} onChange={data.open ? () => setSetting(true) : undefined} />;
}

/** The shelf of somebody who shows it. */
export function TheirShelf() {
  const { year = "", reader = "" } = useParams();
  const { data, error } = useQuery<GoalPage>(`/goals/${year}/of/${reader}`);
  if (!data) return <Waiting error={error} />;
  return <Shelf page={data} />;
}

function Setting({ page, onDone }: { page: GoalPage; onDone: () => void }) {
  const [target, setTarget] = useState(page.target ?? 12);
  const { run, busy, error } = useAction();
  const step = (n: number) => setTarget((x) => Math.min(GOAL_MAX, Math.max(1, x + n)));
  const round = "flex size-14.5 shrink-0 items-center justify-center rounded-full border-2 border-current text-3xl leading-none";
  const save = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api("PUT", `/goals/${page.year}`, { target }); await refresh(); }).then((ok) => { if (ok) { onDone(); scrollTo(0, 0); } }); };
  const seen = page.clubs.filter((c) => c.shown).map((c) => c.name);
  return (
    <Moment tone="tone-green" className="gap-4.5">
      {page.target === null ? <Back /> : <button type="button" className="quiet self-start" onClick={onDone}>{t("common.cancel")}</button>}
      <h1 className="display text-[2.875rem]">{t("goal.how", { year: page.year })}</h1>
      <form onSubmit={save} className="flex flex-1 flex-col gap-4.5">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label={t("goal.fewer")} className={round} onClick={() => step(-1)}>−</button>
          <input type="number" inputMode="numeric" min={1} max={GOAL_MAX} required aria-label={t("goal.number", { year: page.year })} value={target || ""} onFocus={(e) => e.target.select()} onChange={(e) => setTarget(Math.min(GOAL_MAX, Math.max(0, Math.round(Number(e.target.value)))))}
            className="field w-full min-w-0 text-center leading-[0.95] tracking-[-0.07em] [appearance:textfield] [--field:7.375rem] [&::-webkit-inner-spin-button]:appearance-none" />
          <button type="button" aria-label={t("goal.more")} className={round} onClick={() => step(1)}>+</button>
        </div>
        <div className="flex-1"><YearShelf titles={page.books.map((b) => b.book.title)} target={target} /></div>
        <p className="text-center">{seen.length ? t("goal.shownTo", { clubs: list(seen) }) : t("goal.private")}</p>
        <ErrorLine>{error}</ErrorLine>
        <div className="flex flex-col gap-1">
          <button className="pill pill-pink" disabled={busy || !target}>{t(page.target === null ? "goal.set" : "common.save")}</button>
          {page.target !== null && <Ask label={t("goal.takeDown")} title={t("goal.takeDown")} text={t("goal.takeDownText")} yes={t("goal.takeDown")} onYes={async () => { await api("DELETE", `/goals/${page.year}`); await refresh(); onDone(); }} />}
          {page.target === null && page.years.filter((y) => y !== page.year).map((y) => <Link key={y} to={`/mal/${y}`} replace className="quiet">{y}</Link>)}
        </div>
      </form>
    </Moment>
  );
}

function Shelf({ page, onChange }: { page: GoalPage; onChange?: () => void }) {
  const { year, target, books, mine } = page;
  const { run, busy, error } = useAction();
  const others = page.years.filter((y) => y !== year);
  const now = new Date().getFullYear();
  return (
    <Screen>
      <section className="tone-green block-tone flex flex-col gap-4.5 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6.5">
        <div className="flex items-center justify-between"><Back />{onChange && <button type="button" className="quiet" onClick={onChange}>{t("goal.change")}</button>}</div>
        {!mine && <p className="text-2xl font-bold tracking-[-0.03em]">{t("goal.theirs", { name: page.person.name })}</p>}
        <div className="flex items-end justify-between">
          <h1 className="text-[5.25rem] leading-[0.8] font-bold tracking-[-0.06em]">{books.length}{target !== null && <span className="text-4xl tracking-[-0.04em]">&nbsp;{t("goal.of", { target })}</span>}</h1>
          <b className="text-2xl tracking-[-0.03em]">{year}</b>
        </div>
        <YearShelf titles={books.map((b) => b.book.title)} target={target ?? books.length} />
        {target !== null && books.length >= target && <p className="text-lg font-bold">{t("goal.full")}</p>}
      </section>
      {mine && target !== null && page.clubs.length > 0 && <section className="tone-pink block-tone flex flex-col gap-3 px-5 py-5.5">
        {page.clubs.map((c) => <Switch key={c.id} label={t("goal.show", { club: c.name })} text={t(c.shown ? "goal.shown" : "goal.hidden")} on={c.shown} disabled={busy} onFlip={() => void run(async () => { await api("PUT", `/goals/${year}/clubs/${c.id}`, { shown: !c.shown }); await refresh(); })} />)}
        <ErrorLine>{error}</ErrorLine>
      </section>}
      <section className="px-5 pt-6.5">
        <h2 className="heading">{year === now ? t("goal.these") : t("goal.theseYear", { year })}</h2>
        {!books.length && mine && <p className="mt-2">{t("goal.none")}</p>}
        <ul className="mt-1">{[...books].reverse().map(({ book, nth, endedOn, endedAbout, rating }) => (
          <li key={`${book.id}-${nth}`} className="border-b-2 border-border"><Link to={`/bok/${book.id}`} className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3.5 py-2.5"><Cover book={book} className="w-11" /><span><b className="block leading-tight">{book.title}</b><span className="text-[0.9375rem] text-muted-foreground">{endedAbout === "year" ? endedOn.slice(0, 4) : t("goal.read", { month: month(endedOn.slice(0, 7)) })}</span></span>{rating !== null && <Bookmarks rating={rating} />}</Link></li>))}
        </ul>
        {mine && <Link to="/mal/tidigare" className="pill pill-line mt-4.5">{t("goal.earlier")}</Link>}
      </section>
      {page.clubs.length > 0 && <section className="flex flex-col gap-3.5 px-5 pt-7">{page.clubs.map((c) => <Together key={c.id} club={c} goal={c.goal} year={year} members={c.members} open={page.open} />)}</section>}
      {others.length > 0 && <section className="px-5 pt-6"><h2 className="subheading">{t("goal.other")}</h2><div className="mt-2 flex flex-wrap gap-2">{others.map((y) => <Link key={y} to={`/mal/${y}`} className="chip flex items-center">{y}</Link>)}</div></section>}
      <div className="pb-7.5" />
    </Screen>
  );
}

/** What the club has read together, and the number it is going for. */
export function Together({ club, goal, year, members, open }: { club: { id: number; name: string }; goal: ClubGoal | null; year: number; members: number; open: boolean }) {
  const [setting, setSetting] = useState(false);
  // From how many they are, never from what anyone wants for themselves.
  const [target, setTarget] = useState(String(goal?.target ?? members * 8));
  const { run, busy, error } = useAction();
  if (!goal && !open) return null;
  const put = (n: number | null) => void run(async () => { await api("PUT", `/clubs/${club.id}/goal/${year}`, { target: n }); await refresh(); }).then((ok) => { if (ok) setSetting(false); });
  return (
    <div className="tone-mist block-tone flex flex-col gap-2.5 p-4.5">
      <div className="flex min-h-6 items-center justify-between gap-3"><b>{t("goal.together", { club: club.name })}</b>{goal && open && <button type="button" className="quiet -my-3" onClick={() => setSetting(true)}>{t("pick.change")}</button>}</div>
      {goal ? <>
        <p className="text-[2.125rem] leading-none font-bold tracking-[-0.04em]">{t("goal.clubBooks", { count: goal.count, target: goal.target })}</p>
        <div aria-hidden className="h-3 bg-empty"><div className="h-3 bg-orange" style={{ width: `${Math.min(100, (goal.count / goal.target) * 100)}%` }} /></div>
      </> : <button type="button" className="quiet self-start" onClick={() => setSetting(true)}>{t("goal.clubSet")}</button>}
      <Dialog open={setting} onClose={() => setSetting(false)} title={t("goal.clubSet")}>
        <form className="tone-page flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); put(Number(target)); }}>
          <p>{t("goal.clubText", { year })}</p>
          <input className="box" inputMode="numeric" aria-label={t("goal.number", { year })} value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy || !Number(target) || Number(target) > CLUB_GOAL_MAX}>{t("common.save")}</button>
          {goal && <button type="button" className="quiet" disabled={busy} onClick={() => put(null)}>{t("goal.clubStop")}</button>}
        </form>
      </Dialog>
    </div>
  );
}

/** A book from before: found, and then logged with its day. */
export function Earlier() {
  const navigate = useNavigate();
  return (
    <Screen className="gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{t("goal.earlier")}</h1><p className="mt-3">{t("goal.earlierText")}</p></div>
      <BookSearch onPick={(id) => navigate(`/bok/${id}/logga`)} />
    </Screen>
  );
}
