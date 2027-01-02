import { useState } from "react";
import { type State } from "@/shared/api";
import { DIETS, isDiet, MAX_AVOIDED, unfitFor } from "@/shared/diet";
import { MAX_WEEKS, nextShop } from "@/shared/trips";
import { addDays, isDay, today } from "@/shared/week";
import { saveHabits } from "../api";
import { dayName, upper } from "../format";
import { t, tn } from "../i18n";
import * as patch from "../patches";
import { quick } from "../store";
import { cn } from "../ui";
import { CloseIcon } from "./icons";
import { field, IconAction, textButton, tray, trayPiece } from "./Page";

const save = (h: Parameters<typeof saveHabits>[0]) => void quick(() => saveHabits(h), patch.prefs({ ...h, ...(h.shopping && { weeks: h.shopping.every }) }));
const chip = (on: boolean) => cn("min-h-11 rounded-md border px-3.5 font-semibold focus-visible:outline-2 focus-visible:outline-ring", on ? "border-foreground bg-foreground text-background" : "border-border");

/** What they don't eat: a few groups, and words of their own. It says what it does, so that nobody has to trust it blindly. */
export function DietPart({ state }: { state: State }) {
  const { avoid, lactoseFree } = state.prefs, [word, setWord] = useState("");
  const own = avoid.filter((a) => !isDiet(a)), gone = state.recipes.filter((r) => unfitFor(r, avoid)).length, add = word.trim().toLocaleLowerCase("sv");
  return (
    <>
      <p className="text-muted-foreground text-pretty">{t("diet.text")}</p>
      <div role="group" aria-label={t("diet.title")} className="mt-3 flex flex-wrap gap-2">
        {DIETS.map((d) => { const on = avoid.includes(d); return <button key={d} type="button" aria-pressed={on} className={chip(on)} onClick={() => save({ avoid: on ? avoid.filter((x) => x !== d) : [...avoid, d] })}>{t(`diet.${d}`)}</button>; })}
        {own.map((w) => <span key={w} className="inline-flex items-center rounded-md border border-foreground bg-foreground pl-3.5 font-semibold text-background">{upper(w)}<IconAction label={t("staples.remove", { name: w })} className="text-background" onClick={() => save({ avoid: avoid.filter((x) => x !== w) })}><CloseIcon className="size-4" /></IconAction></span>)}
      </div>
      <form className="mt-2 flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (add.length > 1 && !avoid.includes(add)) save({ avoid: [...avoid, add] }); setWord(""); }}>
        <input value={word} onChange={(e) => setWord(e.target.value)} maxLength={40} aria-label={t("diet.own")} placeholder={t("diet.own")} className={field} />
        <button type="submit" disabled={add.length < 2 || avoid.length >= MAX_AVOIDED} className={textButton}>{t("common.add")}</button>
      </form>
      {avoid.length > 0 && <p role="status" className="mt-2 font-semibold">{tn("diet.gone", gone)}</p>}
      {avoid.length > 0 && <p className="mt-1 text-[0.95rem] text-muted-foreground text-pretty">{t("diet.care")}</p>}
      <label className="mt-2 flex min-h-11 cursor-pointer items-center justify-between gap-4 py-1.5"><span>{t("diet.lactose")}<span className="block text-[0.95rem] text-muted-foreground text-pretty">{t("diet.lactoseText")}</span></span><input type="checkbox" checked={lactoseFree} onChange={(e) => save({ lactoseFree: e.target.checked })} className="size-6 shrink-0 accent-foreground" /></label>
    </>
  );
}

/** When they shop and for how long, so that planning and shopping start from that, and the phone can say when it is time. */
export function ShoppingPart({ state }: { state: State }) {
  const now = today(), s = state.prefs.shopping;
  const set = (from: string, every: number) => save({ shopping: { from, every } });
  if (!s) return <><p className="text-muted-foreground text-pretty">{t("rhythm.text")}</p><button type="button" className={textButton} onClick={() => set(addDays(now, (6 - new Date(`${now}T00:00:00Z`).getUTCDay() + 7) % 7), 1)}>{t("rhythm.start")}</button></>;
  const next = nextShop(s, now);
  return (
    <>
      <p className="text-muted-foreground text-pretty">{t("rhythm.text")}</p>
      <label className="mt-3 block text-sm text-muted-foreground">{t("rhythm.next", { day: dayName(next) })}<input type="date" required min={now} value={next} onChange={(e) => { if (isDay(e.target.value)) set(e.target.value, s.every); }} className={field} /></label>
      <p className="mt-4 text-sm text-muted-foreground">{t("rhythm.every")}</p>
      <div role="group" aria-label={t("rhythm.every")} className={cn(tray, "mt-1")}>{Array.from({ length: MAX_WEEKS }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={s.every === n} className={trayPiece(s.every === n)} onClick={() => set(next, n)}>{t("shop.weeks", { n })}</button>)}</div>
      <button type="button" className={textButton} onClick={() => save({ shopping: null })}>{t("rhythm.off")}</button>
    </>
  );
}
