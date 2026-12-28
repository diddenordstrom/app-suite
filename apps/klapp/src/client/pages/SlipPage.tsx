import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useParams } from "react-router-dom";
import type { Slip } from "@/shared/api";
import { ApiError, getSlip, openSlip, setBought, setPaid } from "../api";
import { t } from "../i18n";
import { askForShortcut, manifestFor, onShortcutChange, shortcut } from "../phone";
import { dayText, kronor, together, wishParts } from "../text";
import { Button, Failed, Heading, LinkButton, Loading, Notice, Page, Tag, Wrong } from "../ui/kit";
import { useLoad } from "../useLoad";

export function SlipPage() {
  const { token = "" } = useParams();
  const { data, setData, error, load } = useLoad(useCallback(() => getSlip(token), [token]));
  const [turn, setTurn] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => manifestFor(`/l/${token}`), [token]);
  if (error) return <Failed gone={error === "gone"} retry={load} />;
  if (!data) return <Loading />;

  async function act(what: () => Promise<Slip>) {
    setFailed(false);
    try { setData(await what()); } catch (err) { if (err instanceof ApiError && (err.code === "changed" || err.code === "gone")) load(); else setFailed(true); }
  }
  const wrong = failed && <Wrong>{t("error.failed")}</Wrong>;
  if (data.sealed) return <Closed slip={data} wrong={wrong} open={() => { setTurn(true); void act(() => openSlip(token)); }} />;
  return <Opened slip={data} turn={turn} wrong={wrong} buy={(b) => void act(() => setBought(token, b))} pay={() => void act(() => setPaid(token))} />;
}

function Closed({ slip, open, wrong }: { slip: Extract<Slip, { sealed: true }>; open: () => void; wrong: React.ReactNode }) {
  const { name, again, gone } = slip;
  return (
    <Page title={t(again ? "slip.newTitle" : "slip.hi", { name })} foot={<>
      {wrong}
      <Button onClick={open}>{t(again ? "slip.openNew" : "slip.open")}</Button>
      <p className="text-muted-foreground">{t("slip.secret")}</p>
    </>}>
      <p>{again ? (gone ? t("slip.newGone", { name: gone }) : t("slip.newOther")) : t("slip.text")}</p>
      {/* The slip itself opens too, for when the button is below the edge of the screen. A screen reader has the button. */}
      <button type="button" onClick={open} tabIndex={-1} aria-hidden="true" className="block w-full cursor-pointer rounded-[0.875rem]"><Tag closed over={t("slip.to")} name={name} under={t("slip.from")} /></button>
    </Page>
  );
}

function Opened({ slip, turn, wrong, buy, pay }: { slip: Extract<Slip, { sealed: false }>; turn: boolean; wrong: React.ReactNode; buy: (b: boolean) => void; pay: () => void }) {
  const { to, bought, helper, owed, price, date } = slip;
  const way = useSyncExternalStore(onShortcutChange, shortcut);
  const owes = helper && helper.owes !== null && !helper.paid;
  return (
    <Page title={`${t("slip.youGive")} ${to.name}`} heading={false} foot={<>
      {wrong}
      <LinkButton to="onskningar">{t(slip.wishes.length ? "slip.edit" : "slip.write")}</LinkButton>
      {bought ? <>
        {!helper && <LinkButton to="vem-kopte" other>{t("slip.helped")}</LinkButton>}
        <Button other onClick={() => buy(false)}>{t("slip.undo")}</Button>
      </> : <Button other onClick={() => buy(true)}>{t("slip.bought")}</Button>}
      {way === "ask" && <Button other onClick={() => void askForShortcut()}>{t("slip.home")}</Button>}
      {way === "guide" && <LinkButton to="hemskarmen" other>{t("slip.home")}</LinkButton>}
      <p>{t("slip.again")}</p>
    </>}>
      <Tag turn={turn} over={t("slip.youGive")} name={to.name} under={bought ? t("slip.isBought") : price ? t("slip.atMost", { price: together(price) }) : undefined} />
      {helper && <Notice>{owes ? t("slip.owe", { name: helper.name, sum: kronor(helper.owes!) }) : t(helper.paid ? "slip.even" : "slip.helper", { name: helper.name })}</Notice>}
      {owes && <Button other onClick={pay}>{t("slip.paid")}</Button>}
      {owed.map((o) => <Notice key={o.name}>{t("slip.owed", { name: o.name, sum: kronor(o.owes) })}</Notice>)}
      {to.wishes.length ? (
        <section className="flex flex-col gap-2">
          <Heading>{t("slip.wishes", { name: to.name })}</Heading>
          <ol>
            {to.wishes.map((w, i) => (
              <li key={i} className="flex gap-3.5 border-b border-border py-3">
                <span aria-hidden="true" className="font-semibold text-signature">{i + 1}</span>
                <span className="min-w-0 [overflow-wrap:anywhere]">{wishParts(w).map((part, j) => (part.href ? <a key={j} href={part.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{part.text}</a> : part.text))}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : <p>{t("slip.noWishes", { name: to.name })}</p>}
      {date && <p>{t("slip.date", { date: dayText(date) })}</p>}
    </Page>
  );
}
