import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { KvittHousehold, State } from "@/shared/api";
import { shoppingList, toShop } from "@/shared/shopping";
import { isDay, mondayOf, today, weekDays, weekNumber } from "@/shared/week";
import { ApiError, getKvitt, sendToIca, sendToKvitt } from "../api";
import { CheckIcon } from "../components/icons";
import { Back, field, inkButton, Page, textButton, Title } from "../components/Page";
import { upper } from "../format";
import { t, tn } from "../i18n";
import { load, save } from "../keep";
import { act, problem, refresh } from "../store";
import { cn, ErrorText } from "../ui";

const HOUSEHOLD = "recept:kvitt";

/** The week's things, added up. What is crossed off is remembered on the phone while one walks around the kitchen. */
export function ShopPage({ state }: { state: State }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const asked = params.get("v");
  const now = today();
  const monday = mondayOf(isDay(asked) ? asked : now);
  const meals = useMemo(() => toShop(state.meals, weekDays(monday), now), [state.meals, monday, now]);
  const goods = useMemo(() => shoppingList(meals, state.recipes), [meals, state.recipes]);
  const KEPT = `recept:hemma:${monday}`;
  const [home, setHome] = useState<Record<string, boolean>>(() => load(KEPT) ?? {});
  const atHome = (g: (typeof goods)[number]) => home[g.key] ?? g.staple;
  const toggle = (g: (typeof goods)[number]) => { const next = { ...home, [g.key]: !atHome(g) }; setHome(next); save(KEPT, next); };

  const [places, setPlaces] = useState<KvittHousehold[] | null>(null);
  const [place, setPlace] = useState<number | null>(() => load(HOUSEHOLD));
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (state.kvitt) getKvitt().then(setPlaces, () => setError(t("shop.kvittAway"))); }, [state.kvitt]);
  const toIca = state.ica === "connected";
  const chosen = places?.find((p) => p.id === place) ?? places?.[0];

  const buy = goods.filter((g) => !atHome(g));
  const week = `/veckan?v=${monday}`;
  const what = () => ({ mealIds: meals.map((m) => m.id), skip: goods.filter(atHome).map((g) => g.key), title: t("week.number", { n: weekNumber(monday) }) });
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
  const copy = () => { navigator.clipboard.writeText(buy.map((g) => `${upper(g.name)}${g.amount && ` ${g.amount}`}`).join("\n")).then(() => setCopied(true), () => setError(t("error.generic"))); };

  return (
    <Page>
      <div><Back to={week} /></div>
      <Title className="mt-2">{t("shop.title")}</Title>
      {goods.length === 0 && meals.length === 0 ? (
        <><p className="mt-4 font-display text-xl">{t("shop.none")}</p><Link to={week} className={textButton}>{t("shop.backToWeek")}</Link></>
      ) : (
        <>
          <p className="mt-1 mb-4 text-muted-foreground">{tn("shop.dishes", meals.length)}</p>
          <ul className="border-t-2 border-foreground">
            {goods.map((g) => {
              const got = atHome(g);
              return (
                <li key={g.key} className="border-b border-border">
                  <button type="button" role="checkbox" aria-checked={!got} onClick={() => toggle(g)} className="grid min-h-15 w-full grid-cols-[2.1rem_minmax(0,1fr)_auto] items-center py-1.5 text-left focus-visible:outline-2 focus-visible:outline-ring">
                    <span className={cn("grid size-5 place-items-center border-[1.5px]", got ? "border-muted-foreground" : "border-foreground bg-foreground text-background")}>{!got && <CheckIcon className="size-4" />}</span>
                    <span className="leading-tight">
                      <span className={cn("block text-[1.05rem] font-semibold", got && "text-muted-foreground line-through")}>{upper(g.name)}</span>
                      <span className="block text-sm text-muted-foreground">{got ? t("shop.atHome") : g.dishes.map((d) => d.split(" med ")[0]).join(", ")}</span>
                    </span>
                    <span className={cn("pl-3 whitespace-nowrap", got && "text-muted-foreground line-through")}>{g.amount}</span>
                  </button>
                </li>
              );
            })}
          </ul>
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
    </Page>
  );
}
