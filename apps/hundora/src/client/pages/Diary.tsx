/** What one has read, time by time, and the hearts one's lines got. Only for oneself. */
import { Link } from "react-router-dom";
import type { Counted, Diary, Liked } from "@/shared/api";
import { useQuery } from "../api";
import { fullDay, monthOf, t, tn, upper } from "../i18n";
import { Back, Bookmarks, Screen, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";

/** "12/42": books this year, of all there are. */
export const Count = ({ of }: { of: Counted }) => (
  <p><span className="sr-only">{t("count.said", { year: of.thisYear, total: of.total })}</span>
    <span aria-hidden><b className="block text-[5.25rem] leading-[0.85] tracking-[-0.06em]">{of.thisYear}<span className="text-4xl tracking-[-0.04em]">/{of.total}</span></b><span className="mt-2 block font-bold">{t("count.text")}</span></span></p>
);

export function DiaryPage() {
  const { data, error } = useQuery<Diary>("/diary");
  if (!data) return <Waiting error={error} />;
  const months = new Map<string, Diary["times"]>();
  // One that was read some time in a year comes after the months of that year.
  for (const x of data.times) if (x.endedOn) { const key = x.endedOn.slice(0, x.endedAbout === "year" ? 4 : 7); months.set(key, [...(months.get(key) ?? []), x]); }
  const groups = [...months].sort(([a], [b]) => b.slice(0, 4).localeCompare(a.slice(0, 4)) || b.localeCompare(a));
  const undated = data.times.filter((x) => !x.endedOn);
  return (
    <Screen className="pb-8">
      <section className="tone-green block-tone flex flex-col gap-4 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6.5">
        <Back />
        <h1 className="display text-[2.875rem]">{t("diary.title")}</h1>
        <Count of={data} />
        <p>{t("diary.text")}</p>
      </section>
      {!data.times.length && <p className="px-5 pt-6.5">{t("diary.none")}</p>}
      {groups.map(([m, times]) => (
        <section key={m} className="px-5 pt-6.5"><h2 className="subheading">{m.length === 4 ? t("diary.someTime", { year: m }) : upper(monthOf(`${m}-01`))}</h2><Times times={times} /></section>))}
      {undated.length > 0 && <section className="px-5 pt-6.5"><h2 className="subheading">{t("diary.undated")}</h2><p className="mt-1 text-[0.9375rem]">{t("diary.undatedText")}</p><Times times={undated} /></section>}
    </Screen>
  );
}

const Times = ({ times }: { times: Diary["times"] }) => (
  <ul className="mt-1">{times.map(({ book, nth, endedOn, endedAbout, rating }) => (
    <li key={`${book.id}-${nth}`} className="border-b-2 border-border"><Link to={`/bok/${book.id}`} className="grid grid-cols-[2rem_44px_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
      <span className="text-center text-2xl font-bold tracking-[-0.03em]">{endedOn && !endedAbout && <><span className="sr-only">{fullDay(endedOn)}</span><span aria-hidden>{Number(endedOn.slice(8))}</span></>}</span>
      <Cover book={book} className="w-11" />
      <span><b lang="sv" className="block leading-tight">{book.title}</b><span className="text-[0.9375rem] text-muted-foreground">{nth > 1 ? t("diary.again") : book.author}</span></span>
      {rating !== null && <Bookmarks rating={rating} />}
    </Link></li>))}
  </ul>
);

export function LikedPage() {
  const { data, error } = useQuery<Liked[]>("/hearts");
  if (!data) return <Waiting error={error} />;
  return (
    <Screen className="gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{t("liked.title")}</h1><p className="mt-3">{t(data.length ? "liked.text" : "liked.none")}</p></div>
      <ul className="flex flex-col gap-3">{data.map(({ book, line, hearts }) => (
        <li key={book.id}><Link to={`/bok/${book.id}`} className="tone-blush block-tone grid grid-cols-[56px_minmax(0,1fr)] items-start gap-4 p-4.5">
          <Cover book={book} className="w-14" />
          <span className="flex flex-col gap-1.5"><b lang="sv" className="text-lg leading-tight">{line}</b><span className="text-[0.9375rem]">{book.title} · {tn("heart.n", hearts)}</span></span>
        </Link></li>))}
      </ul>
    </Screen>
  );
}
