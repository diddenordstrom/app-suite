import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { clock } from "@/shared/times";
import { t } from "../i18n";
import { useStore } from "../store";
import { addMinute, setTimer, stopTimer, type Timer } from "../timers";
import { cn, Dialog } from "../ui";
import { MinusIcon, PlusIcon } from "./icons";

const LEAVE_MS = 180;
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background";
const square = cn("grid size-16 place-items-center rounded-md border-[1.5px] border-background disabled:opacity-45 motion-safe:active:scale-95", ring);
const wide = cn("min-h-13 rounded-md border-[1.5px] border-background font-semibold", ring);
const ink = cn(wide, "bg-background text-foreground");
const digits = "w-28 border-b-2 border-background bg-transparent text-center text-6xl! leading-tight! font-semibold tabular-nums outline-none";
const digitsOf = (v: string) => v.replace(/\D/g, "");

/** A timer up close, in the colours of the row it comes from: a minute more or less, or a time written in. It goes on when this is closed. */
export function TimerSheet({ timer: x, now, onClose }: { timer: Timer; now: number; onClose: () => void }) {
  const text = useStore().state?.recipes.find((r) => r.id === x.recipe)?.steps[x.step];
  const [typed, setTyped] = useState<{ min: string; sec: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const end = useRef(onClose);
  useEffect(() => { end.current = onClose; });
  const close = useCallback(() => setLeaving(true), []);
  useEffect(() => { if (!leaving) return; const timeout = setTimeout(() => end.current(), LEAVE_MS); return () => clearTimeout(timeout); }, [leaving]);
  const left = (x.end - now) / 1000, over = left <= 0, seconds = typed ? Number(typed.min) * 60 + Number(typed.sec) : 0;
  const edit = () => { const s = Math.max(0, Math.ceil(left)); setTyped({ min: String(Math.floor(s / 60)).padStart(2, "0"), sec: String(s % 60).padStart(2, "0") }); };
  return (
    <Dialog open onClose={close} title={t("timer.step", { n: x.step + 1 })} className={cn("border-0 bg-foreground px-6 text-background [&>div:first-child_button]:text-background", leaving ? "motion-safe:animate-[sheet-out_.2s_ease-in_forwards]" : "motion-safe:animate-[sheet-in_.32s_cubic-bezier(.2,.8,.2,1)]")}>
      {text && <Link to={`/recept/${x.recipe}?laga=1`} onClick={close} className={cn("mb-4 line-clamp-3 underline decoration-background/40 underline-offset-4", ring)}>{text}</Link>}
      {typed ? (
        <form onSubmit={(e) => { e.preventDefault(); if (seconds > 0) { setTimer(x.id, seconds); setTyped(null); } }}>
          <div className="flex items-center justify-center gap-2">
            <input autoFocus inputMode="numeric" maxLength={3} aria-label={t("timer.minutes")} value={typed.min} onFocus={(e) => e.target.select()} onChange={(e) => setTyped({ ...typed, min: digitsOf(e.target.value) })} className={digits} />
            <span className="text-5xl font-semibold" aria-hidden="true">:</span>
            <input inputMode="numeric" maxLength={2} aria-label={t("timer.seconds")} value={typed.sec} onFocus={(e) => e.target.select()} onChange={(e) => setTyped({ ...typed, sec: digitsOf(e.target.value) })} className={digits} />
          </div>
          <p className="mt-2 mb-5 text-center text-[0.95rem] text-background/75">{t("timer.typing")}</p>
          <div className="grid grid-cols-2 gap-2.5"><button type="button" className={wide} onClick={() => setTyped(null)}>{t("timer.cancel")}</button><button type="submit" disabled={!(seconds > 0)} className={cn(ink, "disabled:opacity-45")}>{t("timer.set")}</button></div>
        </form>
      ) : (
        <>
          <div className="grid grid-cols-[4rem_1fr_4rem] items-center">
            <button type="button" aria-label={t("timer.less")} disabled={left <= 60} className={square} onClick={() => setTimer(x.id, left - 60)}><MinusIcon className="size-6" /></button>
            <button type="button" aria-label={t("timer.type", { time: over ? t("timer.done") : clock(left) })} onClick={edit} className={cn("justify-self-center border-b-[1.5px] border-dashed border-background/50 leading-tight font-semibold tabular-nums", left >= 3600 ? "text-5xl" : "text-6xl", ring)}>{over ? t("timer.done") : clock(left)}</button>
            <button type="button" aria-label={t("timer.more")} className={square} onClick={() => addMinute(x.id)}><PlusIcon className="size-6" /></button>
          </div>
          <p className="mt-2 mb-5 text-center text-[0.95rem] text-background/75">{t("timer.hint")}</p>
          <div className="grid grid-cols-2 gap-2.5"><button type="button" className={wide} onClick={() => stopTimer(x.id)}>{over ? t("timer.off") : t("timer.stopIt")}</button><button type="button" className={ink} onClick={close}>{t("timer.ready")}</button></div>
        </>
      )}
    </Dialog>
  );
}
