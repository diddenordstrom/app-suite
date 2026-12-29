import { Link, useNavigate } from "react-router-dom";
import type { Home } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { month, nameIn, owner, t, tn, upper, inWords } from "../i18n";
import { Bookmarks, ErrorLine, Fold, Marks, Screen, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { spines, titleSize } from "../ui/cover";
import { placeText, VerdictCard } from "./Book";
import { FourCovers } from "./People";
import { HotBooks } from "../ui/hot";
import { DayTip } from "../ui/tip";
import { GoalLink, TodayBanner } from "../ui/today";

export function HomePage() {
  const me = useMe().data!;
  const { data, error } = useQuery<Home>("/home");
  if (!data) return <Waiting error={error} />;
  const nothing = !data.mine.length && !data.night.length && !data.picks.some((p) => p.pick);
  return (
    <Screen className="pb-9">
      <header className="flex items-center justify-between px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-4"><h1 className="text-[1.9375rem] leading-none font-bold tracking-[-0.045em]">hundöra</h1><Marks /></header>
      <TodayBanner />
      {data.heard.filter((h) => h.over).slice(0, 1).map(({ book }) => (
        <section key={book.id} className="tone-pink block-tone grid grid-cols-[72px_minmax(0,1fr)] items-center gap-4 px-5 py-5">
          <Cover book={book} className="w-18" />
          <div className="flex flex-col items-start gap-2"><h2 className="text-[1.375rem] leading-[1.05] font-bold tracking-[-0.03em]">{t("abs.over", { title: book.title })}</h2><p>{t("abs.overText")}</p><Link to={`/bok/${book.id}/klar`} className="pill pill-small">{t("abs.overGo")}</Link></div>
        </section>))}
      {data.picks.map((p) => <Placard key={p.club.id} head={p} />)}
      {!me.clubs.length && <section className="px-5 pt-2"><div className="tone-pink block-tone relative flex flex-col gap-3 p-4.5"><Fold size={46} /><p className="pr-10 text-lg leading-snug font-bold">{t(me.mayStartClub ? "home.startClub" : "welcome.outside")}</p>{me.mayStartClub && <Link to="/ny-klubb" className="pill">{t("club.new")}</Link>}</div></section>}

      {nothing
        ? <section className="flex flex-col gap-3 px-5 pt-8"><h2 className="heading">{t("home.start")}</h2><p>{t("home.startText")}</p><Link to="/sok" className="pill pill-orange">{t("home.find")}</Link></section>
        : <NightTable data={data} />}
      <DayTip />

      {data.popular.length > 1 && <section className="px-5 pt-8">
        <h2 className="heading">{t("home.popular")}</h2>
        <ul className="mt-3.5 grid grid-cols-2 gap-x-3.5 gap-y-5">{data.popular.map(({ book, rating, readers }) => (
          <li key={book.id}><Link to={`/bok/${book.id}`} className="block"><Cover book={book} className="w-full" /><p className="mt-2 mb-1.5 leading-tight font-bold">{book.title}</p>{rating !== null ? <Bookmarks rating={rating} /> : <span className="text-[0.9375rem] text-muted-foreground">{tn("home.friends", readers)}</span>}</Link></li>))}
        </ul>
      </section>}

      <div className="px-5 pt-8 empty:hidden"><HotBooks /></div>

      {data.verdicts.length > 0 && <section className="px-5 pt-8">
        <h2 className="heading">{t("home.think")}</h2>
        <div className="mt-3.5 flex flex-col gap-3">{data.verdicts.map((v, i) => <VerdictCard key={`${v.by.id}-${v.book.id}`} verdict={v} tone={i % 3 === 2 ? "tone-mist" : "tone-blush"} bookId={v.book.id} book={v.book} />)}</div>
      </section>}
      {data.four && <section className="flex flex-col gap-3.5 px-5 pt-8">
        <div><h2 className="heading"><Link to={`/lasare/${data.four.person.id}`}>{t("four.of", { owner: owner(data.four.person.name) })}</Link></h2><p className="mt-1 text-[0.9375rem]">{t("four.textOf", { name: data.four.person.name })}</p></div>
        <FourCovers books={data.four.books} />
      </section>}
      {me.clubs.length > 0 && <div className="px-5 pt-5"><Link to="/snacket" className="pill pill-line">{t("home.talk")}</Link></div>}
    </Screen>
  );
}

/** The newspaper's placard for the club's book. */
function Placard({ head: { club, pick, joined, next, meeting } }: { head: Home["picks"][number] }) {
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const join = () => void run(async () => { await api("PUT", `/books/${pick!.book.id}/reading`, { status: "reading" }); await refresh(); navigate(`/bok/${pick!.book.id}`); });
  const chooses = next && (next.me ? t("home.youChoose", { month: month(next.month) }) : t("home.chooses", { name: next.name, month: month(next.month) }));
  return (
    <section className="tone-green block-tone flex flex-col gap-4.5 px-5 pt-5 pb-6">
      <div className="flex items-baseline justify-between gap-3 text-[0.9375rem]">
        <b className="text-pink">{t("club.monthBook")}</b>
        <Link to={`/klubb/${club.id}`} className="-my-3 flex min-h-11 items-center underline underline-offset-3">{club.name}</Link>
      </div>
      {!pick ? <div className="flex flex-col gap-4">
        <h2 className="display text-[2.875rem]">{t("home.noPick")}</h2>
        {next && <p className="text-lg">{next.me ? t("home.yourPick", { month: month(next.month) }) : t("home.noPickText", { name: next.name })}</p>}
        {next?.me && <Link to={`/klubb/${club.id}/valj/${next.month}`} className="pill pill-pink">{t("home.choose")}</Link>}
      </div> : <>
        <Link to={`/bok/${pick.book.id}`} className="tone-pink block-tone relative block px-4.5 pt-6 pb-6.5"><Fold size={78} under="var(--green)" /><h2 lang="sv" className="display beside-fold leading-[0.89] tracking-[-0.06em]" style={{ fontSize: titleSize(pick.placard ?? pick.book.title, 65) }}>{pick.placard ?? pick.book.title}</h2></Link>
        <div className="grid grid-cols-[120px_minmax(0,1fr)] items-end gap-4.5">
          <Link to={`/bok/${pick.book.id}`}><Cover book={pick.book} className="w-[120px]" onGreen /></Link>
          <div className="flex flex-col gap-2">
            {pick.placard ? <p className="text-[1.5625rem] leading-[1.02] font-bold tracking-[-0.03em]">{pick.book.title}</p> : <p className="text-lg font-bold">{pick.book.author}</p>}
            {pick.why && <p className="text-[1.0625rem] leading-tight">”{pick.why}”</p>}
            <p className="text-[0.9375rem]">{[pick.lineBy && t("home.lineBy", { name: nameIn(pick.lineBy) }) + ".", pick.by && pick.own && t("home.by", { name: pick.by.name }) + ".", chooses].filter(Boolean).join(" ")}</p>
          </div>
        </div>
        <ErrorLine>{error}</ErrorLine>
        {joined ? <Link to={`/bok/${pick.book.id}`} className="pill pill-pink">{t("home.toBook")}</Link> : <button type="button" className="pill pill-pink" disabled={busy} onClick={join}>{t("home.readWithUs")}</button>}
        {next?.me && !meeting && <Link to={`/klubb/${club.id}/valj/${next.month}`} className="quiet -my-2">{t("pick.title", { month: month(next.month) })}</Link>}
      </>}
    </section>
  );
}

function NightTable({ data }: { data: Home }) {
  const alone = data.nightPeople <= 1 && data.mine.length > 0;
  return (
    <section className="pt-7.5">
      <div className="px-5"><h2 className="heading">{t("home.night")}</h2><p className="mt-1 text-[0.9375rem]">{t(!data.night.length ? "home.nightEmpty" : alone ? "home.nightAlone" : "home.nightText")}</p></div>
      {data.night.length > 0 && <div className="flex items-end gap-1 overflow-x-auto overflow-y-hidden border-b-10 border-shelf px-5 pt-4.5">
        {spines(data.night.map((n) => n.book.title)).map((s, i) => (
          <Link key={data.night[i].book.id} to={`/bok/${data.night[i].book.id}`} className="flex shrink-0 items-center justify-center overflow-hidden rounded-t-[3px] py-2 focus-visible:-outline-offset-4" style={{ width: s.width, height: s.height, background: s.ground, color: s.ink }}>
            <span className="max-h-full overflow-hidden font-bold tracking-[-0.01em] text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]">{s.title}</span>
          </Link>))}
        {data.night.length < 6 && <p className="ml-auto pb-2.5 text-right text-sm leading-[1.35]">{upper(tn("home.books", data.night.length, { count: inWords(data.night.length) }))},<br />{tn("home.friends", data.nightPeople, { count: inWords(data.nightPeople) })}</p>}
      </div>}
      <ul className="px-5 pt-2">{data.mine.slice(0, 3).map(({ book, pos, onPage }) => (
        <li key={book.id}><Link to={`/bok/${book.id}`} className="flex min-h-12 items-center gap-2.5 text-[0.9375rem]"><svg width="13" height="22" viewBox="0 0 9 17" aria-hidden className="shrink-0"><path d="M0 0h9v17l-4.5-3.6L0 17z" fill="var(--orange)" /></svg><span><b>{book.title}.</b> {placeText(pos, book.chapters, onPage)}</span></Link></li>))}
      </ul>
      {!data.mine.length && <div className="flex flex-col gap-1 px-5 pt-2"><Link to="/sok" className="pill pill-line">{t("home.find")}</Link><Link to="/dra" className="quiet self-center">{t("draw.from")} {t("draw.title")}</Link></div>}
      {data.mine.length > 0 && <div className="px-5 empty:hidden"><GoalLink /></div>}
    </section>
  );
}
