import { useState, type ReactNode } from "react";
import { api, useAction } from "./http";
import { useFmt } from "./prefs";
import { AwayDialog } from "./away";
import { BusyButton, Button, Dialog, ErrorText } from "./ui";
import { fmtDay } from "./bits";
import { t, tn } from "./i18n";
import type { HomeData } from "./types";
import { newPause, pausesType, type PauseAction, type PauseReason } from "@/shared/pause";

/*
 * Sick mode (docs/decisions/fartlek-sick-mode.md): "Pausa" on Home any day opens "Vad händer?". Ill asks where it sits (the neck
 * check), then shows the recommendation and what the pause does to the week; one tap pauses. Away opens the life calendar. While
 * paused, Idag is `PauseCard`: rest framed as training, how the runner feels today, and the way out.
 */

type Step = "reason" | "where" | "proposal";

/** A row to pick in a radio group: label, a line under it, and an optional tag. */
function Choice({ checked, onPick, label, sub, tag, icon }: { checked: boolean; onPick: () => void; label: string; sub: string; tag?: ReactNode; icon?: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onPick}
      className={`press flex w-full items-start gap-3 rounded-inset border px-4 py-3.5 text-left ${checked ? "border-primary bg-accent" : "border-border hover:bg-accent/60"}`}>
      {icon && <span aria-hidden className="mt-0.5 text-muted-foreground">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-[13px] leading-[18px] text-muted-foreground">{sub}</span>
        {tag && <span className="mt-1.5 block text-xs font-semibold">{tag}</span>}
      </span>
      <span aria-hidden className={`mt-1 size-4 shrink-0 rounded-full ${checked ? "border-[5px] border-primary" : "border-2 border-muted-foreground"}`} />
    </button>
  );
}

const iconProps = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const SickIcon = () => <svg {...iconProps}><path d="M12 3v10M9 16a3 3 0 1 0 6 0 3 3 0 0 0-6 0M9 6h2M9 9h2" /></svg>;
const AwayIcon = () => <svg {...iconProps}><path d="M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3zM12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" /></svg>;
export const PauseIcon = () => <svg {...iconProps} width={22} height={22}><path d="M9 6v12M15 6v12" /></svg>;

/** The sessions of this week a new pause would stop: planned, from today to the pause's first end. */
function pausedThisWeek(data: HomeData, reason: PauseReason) {
  const { to } = newPause(reason, data.today);
  return data.week.sessions.filter((s) => s.workout.status === "planned" && !s.activity && s.workout.date >= data.today && s.workout.date <= to
    && pausesType(reason, s.workout.type));
}

/** "Vad händer?": the reason, where it sits, and the proposal. */
export function PauseSheet({ data, onClose, onSaved }: { data: HomeData; onClose: () => void; onSaved: () => void }) {
  const [step, setStep] = useState<Step>("reason");
  const [why, setWhy] = useState<"sick" | "away">("sick");
  const [reason, setReason] = useState<PauseReason>("sickBody");
  const [away, setAway] = useState(false);
  const pause = useAction(() => api("/pause", { body: { reason } }), onSaved);
  if (away) return <AwayDialog period={null} from={data.today} onClose={onClose} onSaved={onSaved} />;
  const sessions = pausedThisWeek(data, reason);
  const title = step === "reason" ? t("pause.title") : step === "where" ? t("pause.where") : t(reason === "sickBody" ? "pause.body.title" : "pause.head.title");
  return (
    <Dialog open onClose={onClose} title={title}>
      {step === "reason" && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("pause.lead")}</p>
          <div role="radiogroup" aria-label={t("pause.title")} className="space-y-2">
            <Choice checked={why === "sick"} onPick={() => setWhy("sick")} icon={<SickIcon />} label={t("pause.r.sick")} sub={t("pause.r.sick.sub")} />
            <Choice checked={why === "away"} onPick={() => setWhy("away")} icon={<AwayIcon />} label={t("pause.r.away")} sub={t("pause.r.away.sub")} />
          </div>
          <p className="text-xs text-muted-foreground">{t("pause.soon")}</p>
          <div className="flex gap-2">
            <Button onClick={() => (why === "away" ? setAway(true) : setStep("where"))}>{t("pause.continue")}</Button>
            <Button variant="ghost" onClick={onClose}>{t("pause.cancel")}</Button>
          </div>
        </div>
      )}
      {step === "where" && (
        <div className="space-y-4">
          <p className="text-[13px] font-semibold text-muted-foreground">{t("pause.step", { n: 1 })}</p>
          <p className="text-sm text-muted-foreground">{t("pause.whereLead")}</p>
          <div role="radiogroup" aria-label={t("pause.where")} className="space-y-2">
            {(["sickHead", "sickBody"] as const).map((r) => (
              <Choice key={r} checked={reason === r} onPick={() => setReason(r)} label={t(`pause.${r}`)} sub={t(`pause.${r}.sub`)}
                tag={<span className={r === "sickHead" ? "text-success" : "text-warning"}>{t(`pause.${r}.tag`)}</span>} />
            ))}
          </div>
          <div className="rounded-inset bg-muted px-3.5 py-3 text-sm">
            <p className="font-semibold">{t("pause.whyAsk")}</p>
            <p className="text-muted-foreground">{t("pause.whyAskBody")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setStep("proposal")}>{t("pause.showProposal")}</Button>
            <Button variant="ghost" onClick={() => { setReason("sickBody"); setStep("proposal"); }}>{t("pause.unsure")}</Button>
          </div>
        </div>
      )}
      {step === "proposal" && (
        <div className="space-y-4">
          <p className="text-[13px] font-semibold text-muted-foreground">{t("pause.step", { n: 2 })} · {t(`pause.${reason}`)}</p>
          {reason === "sickBody" ? (
            <div className="rounded-inset bg-muted px-3.5 py-3 text-sm">
              <p className="font-semibold">{t("pause.body.whyTitle")}</p>
              <p className="text-muted-foreground">{t("pause.body.why")}</p>
            </div>
          ) : <p className="text-sm text-muted-foreground">{t("pause.head.body")}</p>}
          <section className="space-y-1 text-sm">
            <h3 className="font-semibold">{t("pause.week")}</h3>
            <p className="text-muted-foreground">{sessions.length ? tn("pause.weekSessions", sessions.length) : t("pause.weekNone")}</p>
            <p className="text-muted-foreground">{t("pause.nothingToCatch")}</p>
          </section>
          <section className="space-y-1 text-sm">
            <h3 className="font-semibold">{t("pause.fitness")}</h3>
            <p className="text-muted-foreground">{t("pause.fitnessBody")}</p>
          </section>
          <div className="flex flex-wrap gap-2">
            <BusyButton busy={pause.busy} onClick={() => pause.run()}>{t("pause.confirm")}</BusyButton>
            <Button variant="ghost" onClick={() => setStep("where")}>{t("pause.back")}</Button>
          </div>
          <ErrorText>{pause.error}</ErrorText>
        </div>
      )}
    </Dialog>
  );
}

/** Idag while paused: in place of today's session and form. */
export function PauseCard({ data, onChanged }: { data: HomeData; onChanged: () => void }) {
  const fmt = useFmt();
  const p = data.pause!;
  const [busy, setBusy] = useState<PauseAction | null>(null);
  const answer = useAction(async (action: PauseAction) => { setBusy(action); try { await api("/pause/answer", { body: { action } }); } finally { setBusy(null); } }, onChanged);
  const body = p.reason === "sickBody";
  const answers: { action: PauseAction; label: string }[] = body
    ? [{ action: "still", label: t("pause.still") }, { action: "feverFree", label: t("pause.feverFree") }]
    : [{ action: "still", label: t("pause.stillHead") }, { action: "end", label: t("pause.well") }];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-[13px] font-semibold text-primary">{t(`pause.mode.${p.reason}`, { day: p.day })}</p>
        {p.pushOff && <p className="text-xs text-muted-foreground">{t("pause.pushOff")}</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-display text-[22px] leading-7">{body ? t("pause.restTitle") : t("pause.headTitle")}</h2>
        <p className="text-sm text-muted-foreground">{body ? t("pause.restBody") : t("pause.headBody")}</p>
      </div>
      <section className="space-y-2">
        <h3 className="text-[13px] font-semibold text-muted-foreground">{t("pause.how")}</h3>
        <div className="flex flex-wrap gap-2">
          {answers.map((a) => (
            <BusyButton key={a.action} variant="outline" busy={busy === a.action} disabled={!!busy} onClick={() => answer.run(a.action)}>{a.label}</BusyButton>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("pause.until", { day: fmtDay(p.to, { weekday: "long", day: "numeric", month: "long" }) })} {body ? t("pause.bodyNote") : t("pause.headNote")}</p>
      </section>
      <section className="space-y-2">
        <h3 className="text-[13px] font-semibold text-muted-foreground">{t("pause.meanwhile")}</h3>
        <ul className="space-y-2 text-sm">
          <li><span className="block font-semibold">{t("pause.f.fitness")}</span><span className="text-muted-foreground">{t("pause.f.fitnessSub")}</span></li>
          <li><span className="block font-semibold">{t("pause.f.nothing")}</span><span className="text-muted-foreground">{t("pause.f.nothingSub")}</span></li>
        </ul>
      </section>
      {p.before.sessions > 0 && <p className="text-xs text-muted-foreground">{tn("pause.before", p.before.sessions, { dist: fmt.dist(p.before.km) })}</p>}
      <div>
        <BusyButton variant="ghost" className="h-11 px-0 text-muted-foreground" busy={busy === "end"} disabled={!!busy} onClick={() => answer.run("end")}>{t(body ? "pause.end" : "pause.endHead")}</BusyButton>
      </div>
      <ErrorText>{answer.error}</ErrorText>
    </div>
  );
}
