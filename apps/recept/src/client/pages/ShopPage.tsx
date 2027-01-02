import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { shopName } from "@/shared/amounts";
import type { KvittHousehold, Span, State } from "@/shared/api";
import { type Good, goodName, goodsFor, listName, type Offer, type Row, type Shelf, shopRows } from "@/shared/shopping";
import { FRESH_DAYS, MAX_WEEKS, nextStart, plannedWeeks, sentParts, spanFor, takes, waiting } from "@/shared/trips";
import { addDays, daysBetween, isDay, today, weekNumber } from "@/shared/week";
import { ApiError, buyAgain, changeMeal, getKvitt, sendToIca, sendToKvitt } from "../api";
import { CheckIcon, NextIcon } from "../components/icons";
import { field, Heading, inkButton, Page, panel, smallButton, textButton, Title, tray, trayPiece } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayMonth, inWords, shortDay, upper, weekdayName } from "../format";
import { t, tn } from "../i18n";
import { drop, load, save } from "../keep";
import * as patch from "../patches";
import { act, problem, quick, refresh } from "../store";
import { say } from "../toast";
import { cn, ErrorText } from "../ui";

const HOUSEHOLD = "recept:kvitt";
/** For how many weeks this phone shopped the last time. */
const LENGTH = "recept:handla";
/** What is crossed off, for as long as it takes to look through the kitchen and go to the shop. */
const HOME = "recept:hemma";
interface AtHome { day: string; goods: Record<string, boolean> }
/** Without what comes with it, which is enough to know a dish by. */
const short = (dish: string) => dish.split(" med ")[0]!;
const SHELVES: Shelf[] = ["fresh", "freezer", "dry"];

/** What there is to buy from one day to another, added up. */
export function ShopPage({ state }: { state: State }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate(), now = today(), { staples, weeks } = state.prefs;
  const usual = spanFor(state.meals, now, state.prefs.shopping?.every ?? load<number>(LENGTH) ?? weeks), asked = { from: params.get("fran"), to: params.get("till") };
  const from = isDay(asked.from) && asked.from >= now ? asked.from : usual.from, to = isDay(asked.to) && asked.to >= from ? asked.to : from === usual.from ? usual.to : addDays(from, daysBetween(usual.from, usual.to));
  const allFresh = params.get("farskt") === "allt";
  const shopFor = (s: Span) => setParams({ fran: s.from, till: s.to, ...(s.allFresh && { farskt: "allt" }) }, { replace: true });
  const parts = useMemo(() => takes(state.meals, { from, to, allFresh }, now), [state.meals, from, to, allFresh, now]);
  const rows = useMemo(() => shopRows(parts, state.recipes, state.prefs), [parts, state.recipes, state.prefs]), goods = rows.filter((r) => !r.gone).map((r) => r.good);
  const later = waiting(state.meals, { from, to, allFresh }, now).filter((p) => goodsFor([p], state.recipes, { staples: [], frozen: state.prefs.frozen }).length > 0).length;
  const onList = sentParts(state.meals, { from, to }, now), out = staples.filter((s) => s.out);
  const [home, setHome] = useState<Record<string, boolean>>(() => { const h = load<AtHome>(HOME); return h && daysBetween(h.day, now) <= 2 ? h.goods : {}; });
  const atHome = (g: Good) => home[g.key] ?? g.staple;
  const toggle = (g: Good) => { const next = { ...home, [g.key]: !atHome(g) }; setHome(next); save(HOME, { day: now, goods: next } satisfies AtHome); };

  const [places, setPlaces] = useState<KvittHousehold[] | null>(null);
  const [place, setPlace] = useState<number | null>(() => load(HOUSEHOLD));
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What goes as well is at home, or the thing is to be bought after all. */
  const swap = (offers: Offer[], on: boolean) => {
    for (const o of offers) for (const id of o.meals) {
      const was = state.meals.find((m) => m.id === id)?.swapped.filter((x) => x.name !== o.name) ?? [];
      void quick(() => changeMeal(id, { swap: { name: o.name, home: true, on } }), patch.meal(id, { swapped: on ? [...was, { name: o.name, home: true }] : was }));
    }
  };
  useEffect(() => { if (state.kvitt) getKvitt().then(setPlaces, () => setError(t("shop.kvittAway"))); }, [state.kvitt]);
  const toIca = state.ica === "connected";
  const chosen = places?.find((p) => p.id === place) ?? places?.[0];

  const buy = goods.filter((g) => !atHome(g));
  const title = t("shop.listTitle", { from: shortDay(from), to: shortDay(to) });
  const what = () => ({ from, to, allFresh, mealIds: parts.map((p) => p.meal.id), skip: goods.filter(atHome).map((g) => g.key), title });
  const again = async () => { setBusy(true); setError(null); try { await act(buyAgain({ from, to })); } catch (e) { setError(problem(e)); } setBusy(false); };
  const sent = (where: string) => { if (buy.length) say({ text: tn("shop.sentTo", buy.length, { where }) }); navigate("/veckan", { replace: true }); };
  const sendIca = async () => {
    setBusy(true);
    setError(null);
    try { await act(sendToIca(what())); drop(HOME); sent("ICA"); } catch (e) {
      const why = e instanceof ApiError ? e.message : "";
      setError(why === "ica signed out" ? t("shop.icaOut") : e instanceof ApiError && e.status === 409 ? t("shop.changed") : e instanceof ApiError && e.status === 424 ? t("shop.icaFailed", { why: why.replace("ica: ", "") }) : problem(e));
      refresh().catch(() => {});
      setBusy(false);
    }
  };
  const send = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      await act(sendToKvitt({ ...what(), householdId: chosen.id }));
      save(HOUSEHOLD, chosen.id);
      drop(HOME);
      sent("Kvitt");
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setError(status === 409 ? t("shop.changed") : status === 424 || status === 0 ? t("shop.kvittAway") : problem(e));
      if (status === 409) refresh().catch(() => {});
      setBusy(false);
    }
  };
  const copy = () => { navigator.clipboard.writeText(buy.map((g) => `${upper(listName(g))}${g.amount && ` ${g.amount}`}`).join("\n")).then(() => setCopied(true), () => setError(t("error.generic"))); };

  const line = ({ good: g, gone, offers, taken }: Row) => {
    const got = gone || atHome(g), several = g.dishes.length > 1;
    return (
      <li key={g.key} className="border-t border-border first:border-t-0">
        <button type="button" role="checkbox" aria-checked={!got} onClick={() => { if (gone) swap(taken, false); else toggle(g); }} className="grid min-h-14 w-full grid-cols-[2.1rem_minmax(0,1fr)_auto] items-center py-1.5 text-left focus-visible:outline-2 focus-visible:outline-ring">
          <span className={cn("grid size-5 place-items-center rounded-[2px] border-[1.5px]", got ? "border-muted-foreground" : "border-foreground bg-foreground text-background")}>{!got && <CheckIcon className="size-4" />}</span>
          <span className="leading-tight">
            <span className={cn("block text-[1.06rem] font-semibold", got && "text-muted-foreground line-through")}>{upper(goodName(g))}</span>
            <span className="block text-sm text-muted-foreground empty:hidden">{gone ? taken.map((o) => t("swap.taken", { what: o.what })).join(". ") : got ? t("shop.atHome") : g.bags.length ? t("shop.bags", { bags: inWords(g.bags) }) : [g.need, ...g.dishes.map(short)].filter(Boolean).join(", ") || t("shop.staple")}{!got && g.about && ` · ${t("shop.about")}`}</span>
          </span>
          <span className={cn("pl-3 whitespace-nowrap tabular-nums", got && "text-muted-foreground line-through")}>{g.amount}</span>
        </button>
        {!got && offers.map((o) => (
          <div key={`${o.name}|${o.meals.join()}`} className="mb-3 ml-[2.1rem] flex items-center justify-between gap-3 rounded-md bg-muted px-3 py-2.5">
            <span className="text-[0.95rem] leading-snug">{several || taken.length ? t("swap.offerFor", { dish: short(o.dish) }) : t("swap.offer")}<span className="block font-semibold">{o.what}</span></span>
            <button type="button" disabled={busy} aria-label={t("swap.haveThat", { what: o.what })} className={cn(smallButton, "shrink-0")} onClick={() => swap([o], true)}>{t("swap.have")}</button>
          </div>
        ))}
        {taken.map((o) => (
          <div key={`${o.name}|${o.meals.join()}`} className="ml-[2.1rem]">
            {!gone && <p className="text-sm text-muted-foreground">{t("swap.takenFor", { what: o.what, dish: short(o.dish) })}</p>}
            <button type="button" disabled={busy} className={cn(textButton, "text-[0.95rem]")} onClick={() => swap([o], false)}>{t("swap.buy", { name: shopName(o.name) })}</button>
          </div>
        ))}
      </li>
    );
  };
  const next = nextStart(plannedWeeks(state), now);
  const kept = rows.filter((r) => r.good.staple);

  return (
    <Page>
      <Sections />
      <Title className="mt-4">{t("shop.title")}</Title>
      <details className="mt-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"><span className="text-muted-foreground">{t("shop.span", { from: dayMonth(from), to: dayMonth(to) })}</span><span className="font-semibold text-signature">{t("shop.changeDays")}</span></summary>
        <div className="mt-2 grid grid-cols-2 gap-5">
          <label className="text-sm text-muted-foreground">{t("shop.from", { day: weekdayName(from) })}<input type="date" required min={now} value={from} onChange={(e) => { if (isDay(e.target.value)) shopFor({ from: e.target.value, to: addDays(e.target.value, daysBetween(from, to)), allFresh }); }} className={field} /></label>
          <label className="text-sm text-muted-foreground">{t("shop.to", { day: weekdayName(to) })}<input type="date" required min={from} value={to} onChange={(e) => { if (isDay(e.target.value)) shopFor({ from, to: e.target.value, allFresh }); }} className={field} /></label>
        </div>
        <div role="group" aria-label={t("shop.howLong")} className={cn(tray, "mt-3")}>{Array.from({ length: MAX_WEEKS }, (_, i) => i + 1).map((n) => { const end = addDays(from, n * 7 - 1); return <button key={n} type="button" aria-pressed={to === end} className={trayPiece(to === end)} onClick={() => { save(LENGTH, n); shopFor({ from, to: end, allFresh }); }}>{t("shop.weeks", { n })}</button>; })}</div>
      </details>
      {later > 0 && <div className="mt-3"><p className="text-[0.95rem] text-muted-foreground text-pretty">{tn("shop.waits", later, { day: dayMonth(addDays(from, FRESH_DAYS - 1)) })}</p><button type="button" className={textButton} onClick={() => shopFor({ from, to, allFresh: true })}>{t("shop.takeNow")}</button></div>}
      <Link to="/handla/basvaror" className={cn(panel, "mt-4 flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-ring")}>
        <span className="flex-1 leading-snug"><span className="block font-semibold">{t("staples.ask")}</span><span className="block text-[0.95rem] text-muted-foreground">{out.length ? t("staples.onList", { names: inWords(out.map((s) => s.name)) }) : t("staples.askText")}</span></span><NextIcon className="size-4 text-muted-foreground" />
      </Link>
      {rows.length === 0 ? (
        <div className="mt-5">
          <p className="font-display text-xl leading-7 text-pretty">{onList.length ? t("week.allSent") : t("shop.none")}</p>
          <Link to={onList.length ? "/veckan" : `/planera?v=${next}`} className={cn(textButton, "mr-6")}>{onList.length ? t("shop.backToWeek") : t("plan.start", { n: weekNumber(next) })}</Link>
        </div>
      ) : (
        <>
          <p className="mt-4 text-muted-foreground">{t("shop.cross")}</p>
          {SHELVES.map((shelf) => { const own = rows.filter(({ good: g }) => g.shelf === shelf && !g.staple); return own.length > 0 && <section key={shelf} className="mt-5"><Heading>{t(`shelf.${shelf}`)}</Heading><ul className="mt-1">{own.map(line)}</ul></section>; })}
          {kept.length > 0 && <details className="mt-5"><summary className="flex min-h-11 cursor-pointer items-center border-t-2 border-foreground font-bold focus-visible:outline-2 focus-visible:outline-ring">{tn("shop.kept", kept.length)}</summary><ul>{kept.map(line)}</ul></details>}
          <div className="mt-5 space-y-2">
            {places && places.length > 1 && (
              <label className="block text-sm text-muted-foreground">{t("shop.household")}
                <select value={chosen?.id} onChange={(e) => setPlace(Number(e.target.value))} className={field}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              </label>
            )}
            {places?.length === 0 && !toIca && <p className="text-pretty">{t("shop.noHousehold")}</p>}
            {toIca && chosen && buy.length > 0 && <button type="button" className={cn(textButton, "mr-6")} disabled={busy} onClick={() => void send()}>{t("shop.kvittInstead")}</button>}
            {buy.length > 0 && (toIca || chosen) && <button type="button" className={textButton} onClick={copy}>{copied ? t("common.copied") : t("shop.copy")}</button>}
            {state.ica === "possible" && <p><Link to="/installningar" className={textButton}>{t("shop.connectIca")}</Link></p>}
          </div>
          {/* What the page is for, in view however long the list is. */}
          <div className="sticky bottom-[calc(var(--nav,0px)+var(--timers,0px))] z-10 -mx-6 mt-4 border-t border-border bg-background px-6 py-3">
            <ErrorText>{error}</ErrorText>
            {toIca ? <button type="button" className={inkButton} disabled={busy} onClick={() => void sendIca()}>{busy ? t("shop.sending") : buy.length ? tn("shop.sendIca", buy.length) : t("shop.allHome")}</button>
              : chosen ? <button type="button" className={inkButton} disabled={busy} onClick={() => void send()}>{busy ? t("shop.sending") : buy.length ? tn("shop.send", buy.length) : t("shop.allHome")}</button>
              : <button type="button" className={inkButton} disabled={!buy.length} onClick={copy}>{copied ? t("common.copied") : t("shop.copy")}</button>}
          </div>
        </>
      )}
      {onList.length > 0 && <div className="mt-4"><button type="button" disabled={busy} className={textButton} onClick={() => void again()}>{t("shop.again")}</button><p className="text-[0.95rem] text-muted-foreground text-pretty">{t("shop.againText")}</p>{rows.length === 0 && <ErrorText>{error}</ErrorText>}</div>}
    </Page>
  );
}
