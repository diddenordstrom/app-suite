import { useEffect } from "react";
import { GOAL, type Player, type Room } from "@/shared/api";
import { t, tn } from "../i18n";
import { film, host, joinUrl, names, won } from "../text";
import { COLORS, Face, Popcorn, Qr } from "../ui/art";
import { tickets, type Ground } from "../ui/kit";
import { useAwake } from "../useRoom";

/** Everything is in rem, and a rem follows the screen: the same picture on a laptop and on a big TV. */
function useScale() {
  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = "min(1.25vw, 2.2222vh)";
    return () => { root.style.fontSize = ""; };
  }, []);
}
const Frame = ({ ground, right, children }: { ground: Ground; right: string; children: React.ReactNode }) => (
  <main className={`rays on-${ground} flex h-dvh flex-col gap-5 overflow-hidden px-12 py-8`}>
    <div className="flex items-center justify-between"><span className="font-display text-[2.125rem]">{t("start.premiar")}</span><span className="rounded-full border-4 border-ink bg-paper px-5 py-2 text-[1.3125rem]">{right}</span></div>
    {children}
  </main>
);

/** The screen everyone looks at. It knows nothing that is secret. */
export function Tv({ room }: { room: Room }) {
  useScale();
  useAwake();
  useEffect(() => { document.title = `${room.code} · Spel`; }, [room.code]);
  const { players } = room, many = players.length > 6;

  if (room.phase === "lobby") return (
    <Frame ground="sun" right={t("tv.goal", { goal: GOAL })}>
      <div className="grid min-h-0 flex-1 grid-cols-[30rem_minmax(0,1fr)] items-center gap-14">
        <Qr url={joinUrl(room.code)} className="chunk w-full rounded-[2.5rem] bg-paper p-1" />
        <div className="flex flex-col gap-5">
          <h1 className="text-[4.25rem]">{t("lobby.title")}</h1>
          <p className="text-[1.625rem]">{t("lobby.or", { host })}</p>
          <p className="font-display text-[5rem]/[1]">{room.code}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-3" aria-live="polite">{players.map((p) => <li key={p.id} className="drop flex w-28 flex-col items-center gap-1 font-display text-xl"><Face color={p.color} className={many ? "size-14" : "size-24"} /><span className="w-full truncate text-center">{p.name}</span></li>)}</ul>
        </div>
      </div>
    </Frame>
  );

  if (room.phase === "guess") return (
    <Frame ground="pink" right={t("tv.join", { host, code: room.code })}>
      <Popcorn blind={room.mode === "music"} className={`absolute top-24 right-14 ${many ? "w-36" : "w-52"}`} />
      <div className="w-[55rem] flex-1">
        <h1 className={`outlined !text-sun ${many ? "text-[3.75rem]" : "text-[5rem]"}`}>{room.title ? film(room.title) : t("place.titleOpen")}</h1>
        <p className="mt-4 text-[1.625rem] font-bold">{room.title ? `${t("place.titleOpen")} ` : ""}{t("tv.text")}</p>
      </div>
      <ul className="grid gap-4" style={{ gridTemplateColumns: `repeat(${many ? 6 : Math.max(players.length, 4)}, minmax(0, 1fr))` }}>
        {players.map((p) => (
          <li key={p.id} className={`chunk flex flex-col items-center gap-1 rounded-[2rem] ${many ? "p-2" : "p-4"} ${p.placed ? "bg-paper" : "bg-pink-pale"}`}>
            <Face color={p.color} className={many ? "size-12" : "size-22"} thinking={!p.placed} />
            <span className={`w-full truncate text-center font-display ${many ? "text-xl" : "text-[1.75rem]"}`}>{p.name}</span>
            <span className={`rounded-full px-4 font-bold ${many ? "text-base" : "text-[1.375rem]"} ${p.placed ? "bg-lime" : ""}`}>{t(p.placed ? "who.placed" : "who.thinking")}</span>
            {!many && <span className="text-xl">{tn("over.films", p.films)}, {tickets(p.tickets)}</span>}
          </li>
        ))}
      </ul>
    </Frame>
  );

  const a = room.answer, right = players.filter((p) => p.right).map((p) => p.name);
  const head = room.phase === "over" ? won(players.filter((p) => room.winners.includes(p.id)).map((p) => p.name)) : right.length ? t("tv.right", { names: names(right) }) : t("tv.nobody");
  return (
    <Frame ground="orange" right={t("tv.goal", { goal: GOAL })}>
      <div className="grid min-h-0 flex-1 grid-cols-[27rem_minmax(0,1fr)] items-center gap-12">
        {a && (
          <div className="chunk drop -rotate-2 rounded-[2.5rem] bg-paper px-6 py-7 text-center">
            <p className="font-display text-[8.25rem]/[1.05]">{a.year}</p>
            <h2 className="text-[2.125rem]">{film(a)}</h2>
            <p className="mt-3 text-[1.375rem]/[1.35]">{t("answer.credits", { directors: names(a.directors), music: names(a.music) })}</p>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-5">
          <h1 className={room.phase === "over" ? "outlined text-[4rem]" : "text-[2.375rem]"}>{head}</h1>
          <ul className={`grid gap-x-8 ${many ? "grid-cols-2 gap-y-3" : "gap-y-4"}`}>{[...players].sort((x, y) => y.films - x.films).map((p) => <Bar key={p.id} p={p} small={many} />)}</ul>
        </div>
      </div>
    </Frame>
  );
}

const Bar = ({ p, small }: { p: Player; small: boolean }) => (
  <li className="flex items-center gap-3">
    <Face color={p.color} className={small ? "size-11" : "size-14"} />
    <span className={`truncate font-display ${small ? "w-20 text-lg" : "w-32 text-2xl"}`}>{p.name}</span>
    <span className="sr-only">{tn("over.films", p.films)}</span>
    <span aria-hidden="true" className="grid flex-1 grid-cols-10 gap-1">
      {Array.from({ length: GOAL }, (_, i) => { const won = !!p.right && i === p.films - 1; return <span key={i} className={`flex items-center justify-center rounded-lg border-3 border-ink font-display ${small ? "h-7" : "h-10"} ${won ? "drop" : ""}`} style={{ background: won ? "var(--pink)" : i < p.films ? COLORS[p.color % COLORS.length] : "rgb(255 255 255 / 0.35)" }}>{won && !small && "+1"}</span>; })}
    </span>
  </li>
);
