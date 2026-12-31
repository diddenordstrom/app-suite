import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { CODE, type Room } from "@/shared/api";
import { t, tn } from "../i18n";
import { saveSeat } from "../store";
import { film, host, joinUrl, tab, track, won } from "../text";
import { Face, Play, Popcorn, Qr } from "../ui/art";
import { Button, Fault, Foot, Quiet, QuietAnchor, Screen, Title } from "../ui/kit";
import { useAwake, type Send } from "../useRoom";
import type { ApiError } from "../api";

interface Props { room: Room; error: ApiError["code"] | null; busy: boolean; send: Send }

/** The phone that runs the game: its code first, then one button as big as the screen, so that it can be pressed without looking. */
export function MainPhone({ room, error, busy, send }: Props) {
  const go = useNavigate();
  useAwake(room.phase === "lobby");
  if (!CODE.test(room.code)) return null;

  if (room.phase === "lobby") return (
    <Screen ground="sun" name={t("lobby.title")}>
      <Title className="text-center text-[2.25rem]">{t("lobby.title")}</Title>
      <Qr url={joinUrl(room.code)} className="chunk mx-auto w-[min(14.5rem,62vw)] rounded-[2rem] bg-paper p-1" />
      <p className="text-center text-lg/[1.35]">{t("lobby.or", { host })}</p>
      <p className="text-center font-display text-5xl tracking-wide">{room.code}</p>
      <ul className="flex flex-wrap justify-center gap-2.5" aria-live="polite">
        {room.players.map((p) => (
          <li key={p.id} className="drop flex max-w-full items-center gap-2 rounded-full border-3 border-ink bg-paper py-0.5 pl-1.5 text-lg">
            <Face color={p.color} className="size-9" /><span className="min-w-0 truncate">{p.name}</span>
            <button type="button" aria-label={t("lobby.remove", { name: p.name })} onClick={() => void send("remove", { id: p.id })} className="flex size-11 items-center justify-center rounded-full text-2xl">×</button>
          </li>
        ))}
        {!room.players.length && <li>{t("lobby.wait")}</li>}
      </ul>
      <Foot>
        <Fault code={error} />
        {room.players.length > 0 && <Next room={room} send={send} busy={busy} />}
        <p className="text-center text-base">{t(room.mode === "music" ? "lobby.main" : "lobby.mainTitle")} {t("lobby.tv", { host })}</p>
      </Foot>
    </Screen>
  );

  if (room.phase === "over") return (
    <Screen ground="orange" name={t("main.playAgain")}>
      <Popcorn className="mx-auto mt-8 w-52" />
      <Title className="outlined text-center text-5xl">{won(room.players.filter((p) => room.winners.includes(p.id)).map((p) => p.name))}</Title>
      <Foot>
        <Fault code={error} />
        <Button fill="lime" disabled={busy} onClick={() => void send("again", { mode: room.mode })}>{t("main.playAgain")}</Button>
        <Quiet onClick={() => { saveSeat(null); go("/premiar"); }}>{t("main.newGame")}</Quiet>
      </Foot>
    </Screen>
  );

  if (room.phase === "guess") return (
    <Screen ground="ink" name={t("main.down")} className="items-center text-center">
      <Popcorn blind={room.mode === "music"} className="mt-10 w-52" />
      <Title className="text-[2.5rem] text-sun">{room.mode === "music" ? t("main.down") : room.title ? film(room.title) : t("main.guessing")}</Title>
      <p className="text-lg">{t(room.mode === "music" ? "main.downText" : "main.guessing")}</p>
      <p className="font-bold" aria-live="polite">{t("main.done", { done: room.players.filter((p) => p.done).length, all: room.players.length })}</p>
      <Foot>
        <Fault code={error} />
        {room.host?.track && <QuietAnchor href={track(room.host.track)} target={tab()} rel="noreferrer">{t("main.again")}</QuietAnchor>}
        {room.mode === "music" && <Quiet disabled={busy} onClick={() => void send("skip", { round: room.round })}>{t("main.skip")}</Quiet>}
      </Foot>
    </Screen>
  );

  return <BigButton n={room.round + 1} next={room.host?.next ?? null} press={() => void send("begin", { round: room.round })} text={t(room.mode === "music" ? "main.then" : "main.nextText")} />;
}

/** The first film. It opens Spotify as well, so what to do then is written under it. */
function Next({ room, send, busy }: { room: Room; send: Send; busy: boolean }) {
  const label = tn("lobby.start", room.players.length), begin = () => void send("begin", { round: room.round });
  return room.host?.next
    ? <><a href={track(room.host.next)} target={tab()} rel="noreferrer" onClick={begin} className="chunk press flex min-h-16 w-full items-center justify-center rounded-[2rem] bg-pink px-5 font-display text-[1.3125rem] text-ink no-underline">{label}</a><p className="text-center font-bold">{t("main.then")}</p></>
    : <Button fill="pink" disabled={busy} onClick={begin}>{label}</Button>;
}

/** The whole screen is the button. It opens the song and starts the round in the same press. */
export function BigButton({ n, next, press, text }: { n: number; next: string | null; press: () => void; text: string }) {
  useEffect(() => { document.title = `${t("main.film", { n })} · Spel`; window.scrollTo(0, 0); }, [n]);
  const inner = (
    <>
      <span className="text-xl font-bold">{t("main.film", { n })}</span>
      <span className="flex flex-col items-center gap-8">
        <span className="wobble flex size-[min(17rem,68vw)] items-center justify-center rounded-full border-[7px] border-ink bg-sky shadow-[0_14px_0_var(--ink)]"><Play className="w-2/3" /></span>
        <span className="font-display text-[2.625rem]/[1.1]">{t("main.press")}</span>
      </span>
      <span className="max-w-xs text-xl/[1.35] font-bold">{text}</span>
    </>
  );
  const look = "rays on-pink flex min-h-dvh w-full flex-col items-center justify-between gap-6 px-6 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))] text-center text-ink no-underline";
  return next ? <a href={track(next)} target={tab()} rel="noreferrer" onClick={press} className={look}>{inner}</a> : <button type="button" onClick={press} className={look}>{inner}</button>;
}
