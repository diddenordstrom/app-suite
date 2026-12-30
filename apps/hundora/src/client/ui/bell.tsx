/** "Påminn mig": the day's goal, or a timer of one's own. A folded corner is what is chosen; nothing folded, nothing sent. */
import { useRef, useState, type ReactNode } from "react";
import { cn, Dialog, usePush, type PushRequest } from "@homelab/ui";
import { tShared } from "@homelab/i18n";
import type { Today } from "@/shared/api";
import { api, refresh, useAction } from "../api";
import { t, tn } from "../i18n";
import { useGrip } from "./grip";
import { ErrorLine } from "./kit";
import { Corner } from "./today";

const request: PushRequest = (path, o) => api(o?.method ?? "GET", path, o?.body);
const LAST = "hundora.timer";
const lastMinutes = () => { try { return Number(localStorage.getItem(LAST)) || 20; } catch { return 20; } };
const minutesTo = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));

/** What is said on the clock itself. `seconds` is on the open clock, `total` the whole day. */
export function bellLine({ goal, open }: Today, seconds: number, total: number): string | null {
  const ring = open?.ring;
  if (!ring) return null;
  if (ring.what === "goal") return goal && total < goal.minutes * 60 ? t("bell.rowGoal") : null;
  return seconds < ring.at ? tn("bell.rowTimer", minutesTo(ring.at - seconds)) : t("bell.over", { n: ring.minutes });
}

function Choice({ color, on, children }: { color: string; on: boolean; children: ReactNode }) {
  return <div className="relative overflow-hidden text-dark [--ring:var(--dark)]" style={{ background: color }}>{children}<Corner size={on ? 76 : 0} behind="var(--tone)" flap="var(--sun)" className="pointer-events-none transition-[width,height] duration-300 ease-[cubic-bezier(0.3,1.4,0.5,1)]" /></div>;
}

export function BellDialog({ today, seconds, total, open, onClose }: { today: Today; seconds: number; total: number; open: boolean; onClose: () => void }) {
  return <Dialog open={open} onClose={onClose} title={<span className="text-[2rem] leading-none tracking-[-0.045em]">{t("bell.title")}</span>} className="tone-pink rounded-none! border-0! bg-tone! text-tone-ink!">{open && <Choices today={today} seconds={seconds} total={total} onClose={onClose} />}</Dialog>;
}

function Choices({ today, seconds, total, onClose }: { today: Today; seconds: number; total: number; onClose: () => void }) {
  const ring = today.open!.ring;
  // One that is over isn't chosen any longer.
  const timer = ring?.what === "timer" && seconds < ring.at ? ring : null;
  const goalLeft = today.goal ? today.goal.minutes * 60 - total : null;
  const onGoal = ring?.what === "goal" && goalLeft !== null && goalLeft > 0;
  const [minutes, setMinutes] = useState(() => timer?.minutes ?? lastMinutes());
  const from = useRef(minutes);
  const { run, busy, error } = useAction();
  const push = usePush(request);
  const choose = (what: { what: "goal" } | { what: "timer"; minutes: number } | { what: null }) => {
    // First in the tap: an iPhone only asks for leave then.
    if (what.what && push.info?.enabled && !push.here && push.support === "ok") void push.enable();
    if (what.what === "timer") try { localStorage.setItem(LAST, String(what.minutes)); } catch { /* then it starts from twenty */ }
    void run(async () => { await api("POST", "/sitting/ring", what); await refresh(); });
  };
  const at = (dy: number) => Math.max(5, Math.min(120, Math.round(from.current / 5) * 5 - Math.round(dy / 10) * 5));
  const grip = useGrip({
    onHold: () => { from.current = minutes; }, onMove: ({ dy }) => setMinutes(at(dy)),
    onDrop: ({ dy }) => { const n = at(dy); setMinutes(n); choose({ what: "timer", minutes: n }); },
    onTap: () => choose(timer ? { what: null } : { what: "timer", minutes }),
  });
  const key = (by: number) => { const n = Math.max(5, Math.min(120, minutes + by)); setMinutes(n); choose({ what: "timer", minutes: n }); };
  const chosen = onGoal || timer !== null;
  const hint = !push.info ? null : !push.info.enabled ? t("bell.demo") : push.here ? null : push.support === "ok" ? t("bell.here") : tShared(push.support === "needsInstall" ? "push.needsInstall" : push.support === "denied" ? "push.denied" : "push.unsupported");
  return (
    <div className="flex flex-col gap-3">
      <Choice color="#ff6a2b" on={onGoal}>
        <button type="button" aria-pressed={onGoal} disabled={busy || goalLeft === null || goalLeft <= 0} onClick={() => choose({ what: onGoal ? null : "goal" })} className="block min-h-26 w-full py-4 pr-20 pl-4.5 text-left disabled:opacity-70 focus-visible:-outline-offset-4">
          <b className="block text-[1.8rem] leading-none tracking-[-0.045em]">{t("bell.goal")}</b><span className="mt-1.5 block">{goalLeft === null ? t("bell.noGoal") : goalLeft <= 0 ? t("bell.goalMet") : tn("bell.inMinutes", minutesTo(goalLeft))}</span></button>
      </Choice>
      <Choice color="#8fd0b4" on={timer !== null}>
        <button type="button" aria-pressed={timer !== null} aria-label={`${t("bell.ownLabel", { n: minutes })}. ${t("bell.how")}`} {...grip.props} onKeyDown={(e) => { const by = { ArrowUp: 5, ArrowDown: -5 }[e.key]; if (by) { e.preventDefault(); key(by); } }} className={cn("block w-full touch-none py-4 pr-20 pl-4.5 text-left select-none focus-visible:-outline-offset-4", grip.held ? "cursor-grabbing" : "cursor-ns-resize")}>
          <b className="block">{t("bell.own")}</b><b className="mt-0.5 inline-block border-b-5 border-dark text-[4rem] leading-none tracking-[-0.06em] tabular-nums">{t("habit.timeShort", { m: minutes })}</b><span className="mt-2 block text-[0.9375rem]">{t("bell.how")}</span></button>
      </Choice>
      <ErrorLine>{error ?? push.error}</ErrorLine>
      {chosen && hint && <p className="text-[0.9375rem] leading-snug">{hint}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <span aria-live="polite" className="min-w-0 flex-1">{chosen && hint ? null : timer ? tn("bell.isTimer", minutesTo(timer.at - seconds)) : onGoal ? t("bell.isGoal") : t("bell.none")}</span>
        {chosen && push.info?.enabled && !push.here && push.support === "ok" && <button type="button" className="quiet" disabled={push.busy === "on"} onClick={() => void push.enable()}>{t("bell.on")}</button>}
        <button type="button" className="quiet" onClick={onClose}>{t("bell.close")}</button>
      </div>
    </div>
  );
}
