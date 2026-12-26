import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { KvittHousehold, State, Trip } from "@/shared/api";
import { type Good, goodsFor, listName, type Shelf } from "@/shared/shopping";
import { nextStart, periodAt, sentParts, shopDay, type Shown, takes, tripAt, tripsOf } from "@/shared/trips";
import { isDay, today, weekNumber } from "@/shared/week";
import { ApiError, buyAgain, getKvitt, sendToIca, sendToKvitt } from "../api";
import { CheckIcon, NextIcon } from "../components/icons";
import { field, Heading, inkButton, Page, panel, textButton, Title, tray, trayPiece } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayMonth, inWords, upper } from "../format";
import { t, tn } from "../i18n";
import { load, save } from "../keep";
import { act, problem, refresh } from "../store";
import { cn, ErrorText } from "../ui";

const name = (trip: Trip) => t(trip === "first" ? "shop.first" : "shop.refill");
const HOUSEHOLD = "recept:kvitt";
const SHELVES: Shelf[] = ["fresh", "freezer", "dry"];

/** Which period is shown when none is asked for: the first, from now on, that has something to buy. */
function periodFor(state: State, now: string): Shown {
  const here = periodAt(state.periods, now, state.prefs.weeks), later = state.periods.filter((p) => p.start > now);
  const all = [here, ...later.map((p) => ({ ...p, planned: true }))];
  return all.find((p) => tripsOf(p).some((trip) => takes(state.meals, p, trip, now).length)) ?? here;
}

/** A shop's things, added up. What is crossed off is remembered on the phone while one walks around the kitchen. */
export function ShopPage({ state }: { state: State }) {
  const [params] = useSearchParams();
  const now = today(), asked = params.get("v");
  const period = isDay(asked) ? periodAt(state.periods, asked, state.prefs.weeks) : periodFor(state, now), trips = tripsOf(period);
  const trip = trips.find((x) => x === params.get("resa")) ?? tripAt(period, now);
  return <Shop key={`${period.start}:${trip}`} state={state} period={period} trip={trip} />;
}

function Shop({ state, period, trip }: { state: State; period: Shown; trip: Trip }) {
  const { start, weeks, planned } = period, trips = tripsOf(period);
  const navigate = useNavigate(), now = today(), { staples } = state.prefs;
  const parts = useMemo(() => takes(state.meals, { start, weeks }, trip, now), [state.meals, start, weeks, trip, now]);
  const goods = useMemo(() => goodsFor(parts, state.recipes, state.prefs), [parts, state.recipes, state.prefs]);
  const onList = sentParts(state.meals, period, trip, now), out = staples.filter((s) => s.out);
  const KEPT = `recept:hemma:${start}:${trip}`;
  const [home, setHome] = useState<Record<string, boolean>>(() => load(KEPT) ?? {});
  const atHome = (g: Good) => home[g.key] ?? g.staple;
  const toggle = (g: Good) => { const next = { ...home, [g.key]: !atHome(g) }; setHome(next); save(KEPT, next); };

  const [places, setPlaces] = useState<KvittHousehold[] | null>(null);
  const [place, setPlace] = useState<number | null>(() => load(HOUSEHOLD));
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (state.kvitt) getKvitt().then(setPlaces, () => setError(t("shop.kvittAway"))); }, [state.kvitt]);
  const toIca = state.ica === "connected";
  const chosen = places?.find((p) => p.id === place) ?? places?.[0];

  const buy = goods.filter((g) => !atHome(g));
  const week = `/veckan?v=${start}`;
  const title = trip === "all" ? t("week.number", { n: weekNumber(now) }) : `${name(trip)} ${dayMonth(shopDay(period, trip))}`;
  const what = () => ({ start, trip, mealIds: parts.map((p) => p.meal.id), skip: goods.filter(atHome).map((g) => g.key), title });
  const again = async () => { setBusy(true); setError(null); try { await act(buyAgain(start, trip)); } catch (e) { setError(problem(e)); } setBusy(false); };
  const sendIca = async () => {
    setBusy(true);
    setError(null);
    try { await act(sendToIca(what())); navigate(week, { replace: true }); } catch (e) {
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
      navigate(week, { replace: true });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setError(status === 409 ? t("shop.changed") : status === 424 || status === 0 ? t("shop.kvittAway") : problem(e));
      if (status === 409) refresh().catch(() => {});
      setBusy(false);
    }
  };
  const copy = () => { navigator.clipboard.writeText(buy.map((g) => `${upper(listName(g))}${g.amount && ` ${g.amount}`}`).join("\n")).then(() => setCopied(true), () => setError(t("error.generic"))); };

  const line = (g: Good) => {
    const got = atHome(g);
    return (
      <li key={g.key} className="border-t border-border first:border-t-0">
        <button type="button" role="checkbox" aria-checked={!got} onClick={() => toggle(g)} className="grid min-h-14 w-full grid-cols-[2.1rem_minmax(0,1fr)_auto] items-center py-1.5 text-left focus-visible:outline-2 focus-visible:outline-ring">
          <span className={cn("grid size-5 place-items-center rounded-[2px] border-[1.5px]", got ? "border-muted-foreground" : "border-foreground bg-foreground text-background")}>{!got && <CheckIcon className="size-4" />}</span>
          <span className="leading-tight">
            <span className={cn("block text-[1.06rem] font-semibold", got && "text-muted-foreground line-through")}>{upper(g.name)}</span>
            <span className="block text-sm text-muted-foreground empty:hidden">{got ? t("shop.atHome") : g.bags.length ? t("shop.bags", { bags: inWords(g.bags) }) : [g.need, ...g.dishes.map((d) => d.split(" med ")[0])].filter(Boolean).join(", ") || t("shop.staple")}</span>
          </span>
          <span className={cn("pl-3 whitespace-nowrap tabular-nums", got && "text-muted-foreground line-through")}>{g.amount}</span>
        </button>
      </li>
    );
  };
  const nextPlanned = state.periods.some((p) => p.start === nextStart(state.periods, now));
  const kept = goods.filter((g) => g.staple);

  return (
    <Page>
      <Sections />
      <Title className="mt-4">{t("shop.title")}</Title>
      {planned && trips.length > 1 && (
        <nav aria-label={t("shop.trips")} className={cn(tray, "mt-4")}>
          {trips.map((x) => <Link key={x} to={`/handla?v=${start}&resa=${x}`} replace aria-current={x === trip ? "page" : undefined} className={cn(trayPiece(x === trip), "flex flex-col items-center py-1.5 leading-tight")}>{trips.length > 2 ? <span className="text-sm">{t(x === "first" ? "shop.firstShort" : "shop.refill")}</span> : name(x)}<span className="text-sm font-normal text-muted-foreground">{trips.length > 2 ? `${Number(shopDay(period, x).slice(8))}/${Number(shopDay(period, x).slice(5, 7))}` : dayMonth(shopDay(period, x))}</span></Link>)}
        </nav>
      )}
      <Link to="/handla/basvaror" className={cn(panel, "mt-4 flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-ring")}>
        <span className="flex-1 leading-snug"><span className="block font-semibold">{t("staples.ask")}</span><span className="block text-[0.95rem] text-muted-foreground">{out.length ? t("staples.onList", { names: inWords(out.map((s) => s.name)) }) : t("staples.askText")}</span></span><NextIcon className="size-4 text-muted-foreground" />
      </Link>
      {goods.length === 0 ? (
        <div className="mt-5">
          <p className="font-display text-xl leading-7 text-pretty">{onList.length ? t("week.allSent") : t("shop.none")}</p>
          <Link to={onList.length || nextPlanned ? week : "/planera"} className={cn(textButton, "mr-6")}>{onList.length || nextPlanned ? t("shop.backToWeek") : tn("plan.start", state.prefs.weeks)}</Link>
        </div>
      ) : (
        <>
          <p className="mt-4 text-muted-foreground">{t("shop.cross")}</p>
          {SHELVES.map((shelf) => { const own = goods.filter((g) => g.shelf === shelf && !g.staple); return own.length > 0 && <section key={shelf} className="mt-5"><Heading>{t(`shelf.${shelf}`)}</Heading><ul className="mt-1">{own.map(line)}</ul></section>; })}
          {kept.length > 0 && <details className="mt-5"><summary className="flex min-h-11 cursor-pointer items-center border-t-2 border-foreground font-bold focus-visible:outline-2 focus-visible:outline-ring">{tn("shop.kept", kept.length)}</summary><ul>{kept.map(line)}</ul></details>}
          <div className="mt-5 space-y-2">
            {toIca && <button type="button" className={inkButton} disabled={busy} onClick={() => void sendIca()}>{buy.length ? tn("shop.sendIca", buy.length) : t("shop.allHome")}</button>}
            {places && places.length > 1 && (
              <label className="block text-sm text-muted-foreground">{t("shop.household")}
                <select value={chosen?.id} onChange={(e) => setPlace(Number(e.target.value))} className={field}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              </label>
            )}
            {places?.length === 0 && !toIca && <p className="text-pretty">{t("shop.noHousehold")}</p>}
            <ErrorText>{error}</ErrorText>
            {chosen && !(toIca && !buy.length) && <button type="button" className={toIca ? cn(textButton, "mr-6") : inkButton} disabled={busy} onClick={() => void send()}>{toIca ? t("shop.kvittInstead") : buy.length ? tn("shop.send", buy.length) : t("shop.allHome")}</button>}
            {buy.length > 0 && <button type="button" className={chosen || toIca ? textButton : inkButton} onClick={copy}>{copied ? t("common.copied") : t("shop.copy")}</button>}
            {state.ica === "possible" && <p><Link to="/installningar" className={textButton}>{t("shop.connectIca")}</Link></p>}
          </div>
        </>
      )}
      {onList.length > 0 && <div className="mt-4"><button type="button" disabled={busy} className={textButton} onClick={() => void again()}>{t("shop.again")}</button><p className="text-[0.95rem] text-muted-foreground text-pretty">{t("shop.againText")}</p>{goods.length === 0 && <ErrorText>{error}</ErrorText>}</div>}
    </Page>
  );
}
