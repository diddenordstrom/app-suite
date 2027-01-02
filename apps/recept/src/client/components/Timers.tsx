import { useEffect, useState } from "react";
import { clock } from "@/shared/times";
import { t } from "../i18n";
import { addMinute, startTimer, stopTimer, useNow, useTimers } from "../timers";
import { cn } from "../ui";
import { CloseIcon, MinusIcon, PlusIcon } from "./icons";
import { IconAction, textButton } from "./Page";
import { TimerSheet } from "./TimerSheet";

/** Under a step that speaks of a time: set to that time, can be changed, and counts down once started. */
export function StepTimer({ id, recipe, title, step, seconds }: { id: string; recipe: number; title: string; step: number; seconds: number }) {
  const timer = useTimers().find((x) => x.id === id);
  const now = useNow(!!timer);
  const [set, setSet] = useState(seconds);
  const left = timer ? (timer.end - now) / 1000 : 0;
  return (
    <div className="flex min-h-11 items-center">
      {timer ? (
        <>
          <span className={cn("min-w-20 font-semibold tabular-nums", left <= 0 && "text-signature")}>{left > 0 ? clock(left) : t("timer.done")}</span>
          <button type="button" className={textButton} onClick={() => stopTimer(id)}>{left > 0 ? t("timer.stop") : t("timer.off")}</button>
        </>
      ) : (
        <>
          <IconAction label={t("timer.less")} disabled={set <= 60} onClick={() => setSet(Math.max(60, set - 60))} className="-ml-3"><MinusIcon /></IconAction>
          <span className="min-w-14 text-center font-semibold tabular-nums">{clock(set)}</span>
          <IconAction label={t("timer.more")} onClick={() => setSet(set + 60)}><PlusIcon /></IconAction>
          <button type="button" className={cn(textButton, "ml-2")} onClick={() => startTimer({ id, recipe, title, step }, set)}>{t("timer.start")}</button>
        </>
      )}
    </div>
  );
}

/** Every timer that is going, on all pages: at the bottom, so that one is not lost by looking at something else. */
export function TimerBar() {
  const timers = useTimers();
  const now = useNow(timers.length > 0);
  const [open, setOpen] = useState<string | null>(null), shown = timers.find((x) => x.id === open);
  // One that was stopped doesn't come up by itself when it is started again.
  if (open && !shown) setOpen(null);
  /** The steps tell them apart; the dish is named only when more than one is being cooked. */
  const dishes = new Set(timers.map((x) => x.recipe)).size;
  const height = `${timers.length * 3.5}rem`;
  // For what else sits at the bottom of the screen (the Save button of a new recipe).
  useEffect(() => { document.documentElement.style.setProperty("--timers", height); }, [height]);
  if (!timers.length) return null;
  return (
    <>
      {/* Room for the bar below the page's own end. */}
      <div style={{ height }} aria-hidden="true" />
      <ul aria-label={t("timer.title")} className="fixed inset-x-0 bottom-[var(--nav,0px)] z-20 bg-foreground pb-[max(0px,calc(env(safe-area-inset-bottom)-var(--nav,0px)))] text-background">
        {timers.map((x) => {
          const left = (x.end - now) / 1000;
          return (
            <li key={x.id} className="mx-auto flex h-14 max-w-xl items-center gap-1 px-6">
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen(x.id)} className="flex min-h-11 min-w-0 flex-1 items-baseline gap-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-background">
                <span role={left <= 0 ? "alert" : undefined} className="shrink-0 text-lg tabular-nums">{t("timer.step", { n: x.step + 1 })}: <span className="font-semibold">{left > 0 ? clock(left) : t("timer.done")}</span></span>
                {dishes > 1 && <span className="truncate">{x.title}</span>}
              </button>
              <button type="button" className="min-h-11 shrink-0 px-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-background" onClick={() => addMinute(x.id)}>{t("timer.again")}</button>
              <IconAction label={left > 0 ? t("timer.stop") : t("timer.off")} onClick={() => stopTimer(x.id)} className="-mr-3 text-background focus-visible:outline-background"><CloseIcon /></IconAction>
            </li>
          );
        })}
      </ul>
      {shown && <TimerSheet key={shown.id} timer={shown} now={now} onClose={() => setOpen(null)} />}
    </>
  );
}
