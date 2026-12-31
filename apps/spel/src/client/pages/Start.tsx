import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CODE, GOAL, type Mode } from "@/shared/api";
import { ApiError, createRoom } from "../api";
import { lang, setLang, t } from "../i18n";
import { best, saveSeat, seat } from "../store";
import { Check, Popcorn } from "../ui/art";
import { BackLink, Button, Fault, Field, Foot, LinkButton, Quiet, Screen, Title } from "../ui/kit";

const TILT = ["text-sun -rotate-8", "text-sky rotate-5 -translate-y-1", "text-lime -rotate-4 translate-y-1", "text-paper rotate-7 -translate-y-1", "text-sun rotate-12", "text-sky -rotate-5"];

export function Start() {
  const [mine] = useState(seat);
  return (
    <Screen ground="pink" name={t("start.premiar")}>
      <h1 tabIndex={-1} aria-label={t("start.title")} className="mt-2 text-center text-[clamp(4rem,24vw,6.25rem)]">
        {[...t("start.title")].map((l, i) => <span key={i} aria-hidden="true" className={`outlined inline-block ${TILT[i % TILT.length]}`}>{l}</span>)}
      </h1>
      <Popcorn className="mx-auto w-[min(13rem,55vw)]" />
      <Foot>
        {mine && <LinkButton to={`/${mine.code}`} fill="lime">{t("start.resume")}</LinkButton>}
        <Link to="/premiar" className="chunk press block -rotate-1 rounded-[2rem] bg-sun px-5 py-4 text-ink no-underline">
          <span className="block font-display text-[2.625rem]/[1.1]">{t("start.premiar")}</span>
          <span className="text-lg/[1.3]">{t("start.premiarText")}</span>
        </Link>
        <LinkButton to="/kod" fill="sky">{t("start.join")}</LinkButton>
        <p className="text-center">{t("start.more")}</p>
        <Quiet onClick={() => setLang(lang === "sv" ? "en" : "sv")}>{t("start.lang")}</Quiet>
      </Foot>
    </Screen>
  );
}

const Mark = ({ on }: { on: boolean }) => <span aria-hidden="true" className={`flex size-8 shrink-0 items-center justify-center rounded-full border-3 border-ink ${on ? "bg-ink text-sun" : "bg-paper"}`}>{on && <Check />}</span>;

export function Setup() {
  const [solo, setSolo] = useState(false), [mode, setMode] = useState<Mode>("music");
  const [busy, setBusy] = useState(false), [error, setError] = useState<ApiError["code"] | null>(null);
  const go = useNavigate(), record = solo ? best(mode) : 0;
  const create = async () => {
    setBusy(true);
    try {
      const { code, key } = await createRoom(mode, solo);
      saveSeat({ code, key, host: true });
      go(`/${code}`);
    } catch (e) { setError(e instanceof ApiError ? e.code : "server"); setBusy(false); }
  };
  const modes: { id: Mode; name: string; text: string; ticket: string }[] = [
    { id: "music", name: t("setup.music"), text: t("setup.musicText"), ticket: t("setup.musicTicket") },
    { id: "title", name: t("setup.titleMode"), text: t("setup.titleText"), ticket: t("setup.titleTicket") },
  ];
  return (
    <Screen ground="sky" name={t("setup.title")}>
      <BackLink to="/" />
      <Title>{t("setup.title")}</Title>
      <div role="group" aria-label={t("setup.who")} className="grid grid-cols-2 gap-3">
        {[false, true].map((v) => <button key={String(v)} type="button" aria-pressed={solo === v} onClick={() => setSolo(v)} className={`chunk press flex min-h-15 items-center justify-center gap-2 rounded-full px-3 font-display text-xl ${solo === v ? "bg-pink" : "bg-paper"}`}>{solo === v && <Check />}{t(v ? "setup.solo" : "setup.together")}</button>)}
      </div>
      <div role="group" aria-label={t("setup.how")} className="flex flex-col gap-4">
        {modes.map((m) => (
          <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className={`chunk press flex flex-col gap-1 rounded-[1.75rem] px-5 py-4 text-left ${mode === m.id ? "-rotate-1 bg-sun" : "bg-paper"}`}>
            <span className="flex w-full items-center justify-between gap-3 font-display text-2xl">{m.name}<Mark on={mode === m.id} /></span>
            <span>{m.text}</span><span className="font-bold">{m.ticket}</span>
          </button>
        ))}
      </div>
      <p>{solo ? t("setup.rulesSolo") : t("setup.rulesTogether", { goal: GOAL })}{solo && mode === "music" && ` ${t("setup.soloMusic")}`}</p>
      <Foot>
        {record > 0 && <p className="text-center font-bold">{t("setup.best", { films: record })}</p>}
        <Fault code={error} />
        <Button fill="pink" disabled={busy} onClick={() => void create()}>{t(solo ? "setup.start" : "setup.create")}</Button>
      </Foot>
    </Screen>
  );
}

/** A code typed by hand: into the game on a phone, or onto the screen at /tv. */
export function Code({ tv }: { tv?: boolean }) {
  const [code, setCode] = useState(""), go = useNavigate(), ok = CODE.test(code);
  return (
    <Screen ground="sun" name={t("code.title")}>
      <BackLink to="/" />
      <form className="flex flex-1 flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (ok) go(tv ? `/tv/${code}` : `/${code}`); }}>
        <Title>{t("code.title")}</Title>
        <Field id="code" label={t("code.label")} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))} autoFocus autoCapitalize="characters" placeholder="KUL7" />
        <Foot><Button type="submit" fill="pink" disabled={!ok}>{t(tv ? "code.tv" : "code.button")}</Button></Foot>
      </form>
    </Screen>
  );
}
