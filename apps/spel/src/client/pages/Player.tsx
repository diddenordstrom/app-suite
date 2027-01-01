import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FILM_COST, HINT_COST, MAX_ANSWER, MAX_NAME, type Me, type Player as P, type Room } from "@/shared/api";
import { ApiError, joinRoom } from "../api";
import { t, tn } from "../i18n";
import { best, saveBest, saveSeat } from "../store";
import { film, names, slotLabel, tab, track, won } from "../text";
import { Check, Face, Ticket } from "../ui/art";
import { Badge, Button, Fault, Field, Foot, Quiet, QuietAnchor, Screen, Title } from "../ui/kit";
import type { Send } from "../useRoom";
import { BigButton } from "./Main";

export function Join({ code, joined }: { code: string; joined: () => void }) {
  const [name, setName] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<ApiError["code"] | null>(null);
  const join = async () => {
    setBusy(true);
    try { saveSeat({ code, key: (await joinRoom(code, name)).key, host: false }); joined(); }
    catch (e) { setError(e instanceof ApiError ? e.code : "server"); setBusy(false); }
  };
  return (
    <Screen ground="sky" name={t("join.title")}>
      <div className="wobble mx-auto mt-4"><Face color={0} className="size-[min(11rem,45vw)]" /></div>
      <form className="flex flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void join(); }}>
        <Title className="text-center text-[2.5rem]">{t("join.title")}</Title>
        <Field id="name" label={t("join.name")} value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
        <p>{t("join.text")}</p>
        <Foot><Fault code={error} /><Button type="submit" fill="pink" disabled={busy || !name.trim()}>{t("join.button")}</Button></Foot>
      </form>
    </Screen>
  );
}

interface Props { room: Room; me: Me; error: ApiError["code"] | null; busy: boolean; send: Send }

/** One who plays, together or alone. What is on the screen follows from the game, so a phone that was away is right at once. */
export function Player(props: Props) {
  const { room, me } = props, self = room.players.find((p) => p.id === me.id)!;
  // Alone the same phone has to start the music, once for each film.
  const [heard, setHeard] = useState(0);
  if (room.phase === "lobby") return <Waiting {...props} self={self} />;
  if (room.phase !== "guess") return <TheAnswer {...props} self={self} />;
  if (me.slot !== null) return self.done ? <Done {...props} /> : <More key={room.round} {...props} self={self} />;
  if (room.solo && room.host?.track && heard !== room.round) return <BigButton n={room.round} next={room.host.track} press={() => setHeard(room.round)} text={t("main.then")} />;
  return <Place key={room.round} {...props} self={self} />;
}
type Own = Props & { self: P };

function Waiting({ room, self, me, error, send }: Own) {
  const go = useNavigate();
  return (
    <Screen ground="sky" name={t("wait.title")} className="text-center">
      <div className="wobble mx-auto mt-10"><Face color={self.color} className="size-44" /></div>
      <Title className="text-5xl">{t("wait.title")}</Title>
      <p className="text-lg">{t("wait.text")}</p>
      <p className="font-bold">{t("wait.with")}</p>
      <Faces room={room} me={me} />
      <Foot><Fault code={error} /><Quiet onClick={() => void send("leave").then((ok) => { if (ok) { saveSeat(null); go("/"); } })}>{t("wait.leave")}</Quiet></Foot>
    </Screen>
  );
}

function Faces({ room, me, status }: { room: Room; me: Me; status?: boolean }) {
  return (
    <ul className="chunk grid gap-x-1 gap-y-3 rounded-[1.75rem] bg-paper p-3 text-center" style={{ gridTemplateColumns: `repeat(${Math.min(room.players.length, 4)}, minmax(0, 1fr))` }} aria-live="polite">
      {room.players.map((p) => (
        <li key={p.id} className="flex min-w-0 flex-col items-center text-[0.9375rem]/[1.25] font-bold">
          <Face color={p.color} className="size-12" thinking={status && !p.done} />
          <span className="w-full truncate">{p.id === me.id ? t("who.you") : p.name}</span>
          {status && <span className="text-sm font-semibold">{t(p.done ? "who.done" : "who.thinking")}</span>}
        </li>
      ))}
    </ul>
  );
}

const SIDES = ["self-start bg-sky", "self-end bg-lime", "self-start bg-orange", "self-end bg-paper"];

function Place({ room, me, self, error, busy, send }: Own) {
  const [slot, setSlot] = useState<number | null>(null);
  const years = me.timeline.map((c) => c.year);
  const gap = (i: number) => {
    const label = slotLabel(years, i);
    return slot === i
      ? <button type="button" aria-pressed="true" aria-label={label} onClick={() => setSlot(null)} className="wobble chunk relative my-1.5 min-h-16 w-64 max-w-full self-center rounded-full bg-sun font-display text-2xl">{t("place.guess")}</button>
      : <button type="button" aria-pressed="false" aria-label={label} onClick={() => setSlot(i)} className="relative flex h-12 w-full items-center justify-center"><span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full border-4 border-ink bg-paper"><svg viewBox="0 0 14 14" className="size-3.5"><path d="M7 1v12M1 7h12" stroke="var(--ink)" strokeWidth="3.5" strokeLinecap="round" /></svg></span></button>;
  };
  return (
    <Screen ground="pink" name={t("place.titleOpen")}>
      <Badge player={self} solo={room.solo} lives={me.lives} />
      {room.title
        ? <div><Title className="text-[1.75rem]">{film(room.title)}</Title><p className="mt-1 text-lg font-bold">{t("place.titleOpen")}</p></div>
        : <Title className="text-[1.75rem]">{t("place.title")}</Title>}
      {me.decade !== null
        ? <p className="drop self-start rounded-full border-4 border-ink bg-sun px-4 py-1 font-display text-lg">{t("place.decade", { decade: me.decade })}</p>
        : self.tickets >= HINT_COST && <Quiet disabled={busy} onClick={() => void send("hint", { round: room.round })}>{t("place.hint")}</Quiet>}
      <ol className="relative flex flex-col">
        <li aria-hidden="true" className="absolute inset-y-6 left-1/2 w-5 -translate-x-1/2 rounded-full bg-paper/50" />
        <li className="contents">{gap(0)}</li>
        {me.timeline.map((c, i) => (
          <li key={`${c.year}${c.en}`} className="contents">
            <div className={`relative flex min-h-16 w-[82%] items-center justify-between gap-3 rounded-[2rem] border-4 border-ink px-5 py-2 ${SIDES[i % SIDES.length]}`}><span className="min-w-0 text-[1.0625rem]/[1.2] font-bold">{film(c)}</span><span className="font-display text-[1.75rem]">{c.year}</span></div>
            {gap(i + 1)}
          </li>
        ))}
      </ol>
      <div className="sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 mt-auto flex flex-col gap-3 pt-2">
        <Fault code={error} />
        <Button fill="sky" disabled={slot === null || busy} onClick={() => void send("place", { round: room.round, slot })} style={{ opacity: 1 }}>{t(slot === null ? "place.pick" : "place.lock")}</Button>
      </div>
      {room.solo && room.host?.track && <QuietAnchor href={track(room.host.track)} target={tab()} rel="noreferrer">{t("place.hear")}</QuietAnchor>}
    </Screen>
  );
}

function More({ room, me, self, error, busy, send }: Own) {
  const [said, setSaid] = useState({ film: "", director: "", music: "" });
  const field = (k: keyof typeof said) => ({ id: k, value: said[k], maxLength: MAX_ANSWER, onChange: (e: { target: { value: string } }) => setSaid({ ...said, [k]: e.target.value }) });
  return (
    <Screen ground="lime" name={t("more.title")}>
      <Badge player={self} solo={room.solo} lives={me.lives} />
      <form className="flex flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void send("answer", { round: room.round, ...said }); }}>
        <Title>{t("more.title")}</Title>
        {room.mode === "music" && <Field label={t("more.film")} {...field("film")} />}
        <Field label={t("more.director")} hint={t(room.mode === "music" ? "more.both" : "more.one")} {...field("director")} />
        <Field label={t("more.music")} hint={t("more.musicHint")} {...field("music")} />
        <Foot>
          {!room.solo && <Faces room={room} me={me} status />}
          <Fault code={error} />
          <Button type="submit" disabled={busy}>{t("more.done")}</Button>
        </Foot>
      </form>
    </Screen>
  );
}

function Done({ room, me, error, busy, send }: Props) {
  const [sure, setSure] = useState(false);
  return (
    <Screen ground="lime" name={t("more.waiting")} className="text-center">
      <Title className="mt-10 text-[2.5rem]">{t("more.waiting")}</Title>
      <p className="text-lg">{t("more.waitingText")}</p>
      <Faces room={room} me={me} status />
      <Foot><Fault code={error} /><Quiet disabled={busy} onClick={() => (sure ? void send("hurry", { round: room.round }) : setSure(true))}>{t(sure ? "more.sure" : "more.hurry")}</Quiet></Foot>
    </Screen>
  );
}

function TheAnswer({ room, me, self, error, busy, send }: Own) {
  const go = useNavigate(), r = me.result, a = room.answer, over = room.phase === "over";
  const [record, setRecord] = useState(false);
  // Counted once when it is over; buying the last film goes on from there.
  useEffect(() => { if (room.solo && over && self.films > best(room.mode)) setRecord(saveBest(room.mode, self.films)); }, [room.solo, room.mode, over, self.films]);
  const head = over ? (room.solo ? t("over.solo") : won(room.players.filter((p) => room.winners.includes(p.id)).map((p) => p.name))) : t(!r ? "answer.missed" : r.right || r.bought ? "answer.right" : "answer.wrong");
  const said: [string, boolean][] = r ? [...(room.mode === "music" ? [[t("answer.film"), r.film] as [string, boolean]] : []), [t("answer.director"), r.director], [t("answer.music"), r.music]] : [];
  return (
    <Screen ground="orange" name={head}>
      <Badge player={self} solo={room.solo} lives={me.lives} />
      <Title className={`outlined -rotate-2 text-center ${over ? "text-[2.75rem]" : "text-[3.5rem]"}`}>{head}</Title>
      {a && (
        <div className="chunk rounded-[2rem] bg-paper px-4 pt-3 pb-4 text-center">
          <p className="font-display text-[4.75rem]/[1.05]">{a.year}</p>
          <h2 className="text-2xl">{film(a)}</h2>
          <p className="mt-1.5 text-base">{t("answer.credits", { directors: names(a.directors), music: names(a.music) })}</p>
        </div>
      )}
      {said.length > 0 && <ul className="flex gap-2 pt-1">{said.map(([label, ok]) => <li key={label} className={`flex min-h-11 flex-1 items-center justify-center gap-1 rounded-full border-3 border-ink px-1 text-base font-bold ${ok ? "bg-lime" : "bg-paper"}`}>{ok && <Check className="size-4" />}{label}<span className="sr-only">: {t(ok ? "answer.isRight" : "answer.isWrong")}</span></li>)}</ul>}
      {a && r && r.tickets > 0 && <div className="py-3"><Ticket year={a.year} count={r.tickets} /></div>}
      {r && <p className="text-center text-lg font-bold">{r.right ? t("answer.yours") : r.bought ? t("answer.bought") : r.tickets ? "" : t("answer.none")}</p>}
      {over && room.solo && <p className="text-center font-display text-3xl">{tn("over.films", self.films)}{record && <span className="block text-2xl">{t("over.record")}</span>}</p>}
      {over && !room.solo && <Score room={room} />}
      <Foot>
        <Fault code={error} />
        {r && !r.right && !r.bought && self.tickets >= FILM_COST && (!over || room.solo) && <Button disabled={busy} onClick={() => void send("buy", { round: room.round })}>{t("answer.buy")}</Button>}
        {room.solo
          ? over
            ? <><Button fill="lime" disabled={busy} onClick={() => { setRecord(false); void send("again", { mode: room.mode }); }}>{t("main.playAgain")}</Button><Quiet onClick={() => { saveSeat(null); go("/"); }}>{t("error.home")}</Quiet></>
            : <Button fill="lime" disabled={busy} onClick={() => void send("begin", { round: room.round })}>{t("answer.next")}</Button>
          : !over && <p className="text-center">{t("answer.wait")}</p>}
      </Foot>
    </Screen>
  );
}

const Score = ({ room }: { room: Room }) => (
  <ol className="chunk flex flex-col rounded-[1.75rem] bg-paper px-4 py-2">
    {[...room.players].sort((a, b) => b.films - a.films).map((p) => <li key={p.id} className="flex items-center gap-3 py-1.5"><Face color={p.color} /><span className="min-w-0 flex-1 truncate font-bold">{p.name}</span><span>{tn("over.films", p.films)}</span></li>)}
  </ol>
);
