import { useEffect, useState, type ReactNode } from "react";
import { api, useAction } from "./http";
import { useFmt } from "./prefs";
import { AwayDialog } from "./away";
import { BusyButton, Button, Dialog, ErrorText } from "./ui";
import { fmtDay } from "./bits";
import { t, tn } from "./i18n";
import type { HomeData } from "./types";
import { newPause, pausesType, type PauseAction, type PauseReason } from "@/shared/pause";
import { PAIN_AREAS } from "@/shared/types";
import { painArea } from "./bits";
import type { Floor } from "@/shared/floor";
import { PainPicker, painValueOf, painWordText, type PainValue } from "./painpicker";

/*
 * Sick mode (docs/decisions/fartlek-sick-mode.md): "Pausa" on Home any day opens "Vad händer?". Ill asks where it sits (the neck
 * check), then shows the recommendation and what the pause does to the week; one tap pauses. Away opens the life calendar. While
 * paused, Idag is `PauseCard`: rest framed as training, how the runner feels today, and the way out.
 */

type Step = "reason" | "where" | "area" | "proposal";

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
const HurtIcon = () => <svg {...iconProps}><path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z" /></svg>;
const TiredIcon = () => <svg {...iconProps}><path d="M3 8h15v9H3zM21 11v3M6 11v3" /></svg>;
export const PauseIcon = () => <svg {...iconProps} width={22} height={22}><path d="M9 6v12M15 6v12" /></svg>;

/** The sessions of this week a new pause would stop: planned, from today to the pause's first end. */
function pausedThisWeek(data: HomeData, reason: PauseReason) {
  const { to } = newPause(reason, data.today);
  return data.week.sessions.filter((s) => s.workout.status === "planned" && !s.activity && s.workout.date >= data.today && s.workout.date <= to
    && pausesType(reason, s.workout.type));
}

/** Other training while injured: what the proposal and Idag offer in place of running. */
function Alternatives() {
  return (
    <section className="space-y-2 text-sm">
      <h3 className="font-semibold">{t("pause.injury.alts")}</h3>
      <ul className="space-y-1.5">
        {(["cross", "gym", "walk"] as const).map((k) => (
          <li key={k}><span className="block">{t(`pause.alt.${k}`)}</span><span className="text-muted-foreground">{t(`pause.alt.${k}Sub`)}</span></li>
        ))}
      </ul>
    </section>
  );
}

/** The floor (shared/floor.ts): the least that keeps fitness meanwhile. What is done is said; what isn't never is. */
function FloorBox({ floor, done = 0 }: { floor: Floor; done?: number }) {
  const { kind, sessions, min, brisk } = floor;
  return (
    <section className="space-y-1 rounded-inset bg-muted px-3.5 py-3 text-sm">
      <h3 className="font-semibold">{t("pause.floor")}</h3>
      <p>{t(`pause.floor.${kind}`, { n: sessions, min })}</p>
      {brisk && <p>{t(kind === "cross" ? "pause.floor.briskCross" : "pause.floor.briskRun", { times: brisk.times, min: brisk.min })}</p>}
      <p className="text-muted-foreground">{t(`pause.floor.${kind}Why`)}</p>
      {done > 0 && <p className="font-semibold text-success">{done >= sessions ? t("pause.floor.met") : t("pause.floor.done", { done, n: sessions })}</p>}
    </section>
  );
}

/** When to see a physiotherapist. */
const SeekHelp = () => (
  <div className="rounded-inset bg-muted px-3.5 py-3 text-sm">
    <p className="font-semibold">{t("pause.injury.help")}</p>
    <p className="text-muted-foreground">{t("pause.injury.helpBody")}</p>
  </div>
);

/**
 * "Vad händer?": the reason, where it sits (illness) or where it hurts (injury), and the proposal. The injury offer on Idag
 * opens it at the proposal with the area from the pain log (`start`).
 */
export function PauseSheet({ data, start, onClose, onSaved }: { data: HomeData; start?: { area: string }; onClose: () => void; onSaved: () => void }) {
  const [step, setStep] = useState<Step>(start ? "proposal" : "reason");
  const [why, setWhy] = useState<"sick" | "injury" | "tired" | "away">("sick");
  const [reason, setReason] = useState<PauseReason>(start ? "injury" : "sickBody");
  const [area, setArea] = useState<string | null>(start?.area ?? null);
  const [away, setAway] = useState(false);
  const pause = useAction(() => api("/pause", { body: { reason, area: reason === "injury" ? area : undefined } }), onSaved);
  if (away) return <AwayDialog period={null} from={data.today} onClose={onClose} onSaved={onSaved} />;
  const injury = reason === "injury", tired = reason === "tired";
  const sessions = pausedThisWeek(data, reason);
  const title = step === "reason" ? t("pause.title") : step === "where" ? t("pause.where") : step === "area" ? t("pause.areaTitle")
    : t(injury ? "pause.injury.title" : tired ? "pause.tired.title" : reason === "sickBody" ? "pause.body.title" : "pause.head.title");
  const next = () => {
    if (why === "away") setAway(true);
    else if (why === "injury") { setReason("injury"); setStep("area"); }
    else if (why === "tired") { setReason("tired"); setStep("proposal"); }
    else { setReason("sickBody"); setStep("where"); }
  };
  return (
    <Dialog open onClose={onClose} title={title}>
      {step === "reason" && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("pause.lead")}</p>
          <div role="radiogroup" aria-label={t("pause.title")} className="space-y-2">
            <Choice checked={why === "sick"} onPick={() => setWhy("sick")} icon={<SickIcon />} label={t("pause.r.sick")} sub={t("pause.r.sick.sub")} />
            <Choice checked={why === "injury"} onPick={() => setWhy("injury")} icon={<HurtIcon />} label={t("pause.r.injury")} sub={t("pause.r.injury.sub")} />
            <Choice checked={why === "tired"} onPick={() => setWhy("tired")} icon={<TiredIcon />} label={t("pause.r.tired")} sub={t("pause.r.tired.sub")} />
            <Choice checked={why === "away"} onPick={() => setWhy("away")} icon={<AwayIcon />} label={t("pause.r.away")} sub={t("pause.r.away.sub")} />
          </div>
          <div className="flex gap-2">
            <Button onClick={next}>{t("pause.continue")}</Button>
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
      {step === "area" && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("pause.areaLead")}</p>
          <div role="radiogroup" aria-label={t("pause.areaTitle")} className="grid grid-cols-2 gap-2">
            {PAIN_AREAS.map((a) => (
              <button key={a} type="button" role="radio" aria-checked={area === a} onClick={() => setArea(a)}
                className={`press h-11 rounded-inset border px-3 text-left text-sm font-semibold ${area === a ? "border-primary bg-accent" : "border-border hover:bg-accent/60"}`}>{painArea(a)}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!area} onClick={() => setStep("proposal")}>{t("pause.showProposal")}</Button>
            <Button variant="ghost" onClick={() => setStep("reason")}>{t("pause.back")}</Button>
          </div>
        </div>
      )}
      {step === "proposal" && (
        <div className="space-y-4">
          <p className="text-[13px] font-semibold text-muted-foreground">
            {injury ? `${t("pause.injury")} · ${painArea(area!)}` : tired ? t("pause.r.tired") : `${t("pause.step", { n: 2 })} · ${t(`pause.${reason}`)}`}
          </p>
          {injury ? <>
            <p className="text-sm text-muted-foreground">{t("pause.injury.body")}</p>
            <Alternatives />
          </> : reason === "sickBody" ? (
            <div className="rounded-inset bg-muted px-3.5 py-3 text-sm">
              <p className="font-semibold">{t("pause.body.whyTitle")}</p>
              <p className="text-muted-foreground">{t("pause.body.why")}</p>
            </div>
          ) : <p className="text-sm text-muted-foreground">{t(tired ? "pause.tired.body" : "pause.head.body")}</p>}
          <FloorBox floor={data.floors[reason]} />
          <section className="space-y-1 text-sm">
            <h3 className="font-semibold">{t("pause.week")}</h3>
            <p className="text-muted-foreground">{sessions.length ? tn("pause.weekSessions", sessions.length) : t("pause.weekNone")}</p>
            <p className="text-muted-foreground">{injury ? t("pause.injury.nothingToCatch") : t("pause.nothingToCatch")}</p>
          </section>
          {tired && <p className="text-sm text-muted-foreground">{t("pause.tired.help")}</p>}
          {injury ? <SeekHelp /> : !tired && (
            <section className="space-y-1 text-sm">
              <h3 className="font-semibold">{t("pause.fitness")}</h3>
              <p className="text-muted-foreground">{t("pause.fitnessBody")}</p>
            </section>
          )}
          <div className="flex flex-wrap gap-2">
            <BusyButton busy={pause.busy} onClick={() => pause.run()}>{injury ? t("pause.injury.confirm") : t("pause.confirm")}</BusyButton>
            <Button variant="ghost" onClick={() => (start ? onClose() : setStep(injury ? "area" : tired ? "reason" : "where"))}>{start ? t("pause.cancel") : t("pause.back")}</Button>
          </div>
          <ErrorText>{pause.error}</ErrorText>
        </div>
      )}
    </Dialog>
  );
}

/** The engine's injury offer on Idag: the pain of the last days, and one tap to pause running or close it. */
export function InjuryOffer({ data, onPause, onChanged }: { data: HomeData; onPause: (area: string) => void; onChanged: () => void }) {
  const o = data.injuryOffer!;
  const dismiss = useAction(() => api("/injury/dismiss", { method: "POST" }), onChanged);
  return (
    <section className="space-y-3 rounded-inset border border-warning/40 px-4 py-3.5">
      <div className="space-y-1">
        <h3 className="font-semibold">{o.reason === "severe" ? t("offer.severe") : t("offer.repeated")}</h3>
        <p className="text-sm text-muted-foreground">{t("offer.lead")} {t("offer.ask")}</p>
      </div>
      {o.area && <p className="text-[13px]"><span className="font-semibold">{painArea(o.area)}</span> <span className="text-muted-foreground">· {t("offer.fromLog")}</span></p>}
      <ol className="grid grid-cols-5 gap-1.5 text-center">
        {o.days.map((d) => (
          <li key={d.date} className="space-y-1">
            <span className={`block text-xs font-semibold leading-tight ${d.level != null && d.level >= 5 ? "text-warning" : "text-muted-foreground"}`}>{d.level == null ? "–" : painWordText(d.level)}</span>
            <span className="block text-xs text-muted-foreground">{fmtDay(d.date, { weekday: "short" })}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{t("offer.rule")}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onPause(o.area ?? "other")}>{t("offer.yes")}</Button>
        <BusyButton variant="ghost" busy={dismiss.busy} onClick={() => dismiss.run()}>{t("offer.no")}</BusyButton>
      </div>
      <ErrorText>{dismiss.error}</ErrorText>
    </section>
  );
}

/** Idag while paused: in place of today's session and form. */
export function PauseCard({ data, onChanged }: { data: HomeData; onChanged: () => void }) {
  return data.pause!.reason === "injury" ? <InjuryCard data={data} onChanged={onChanged} /> : <SickCard data={data} onChanged={onChanged} />;
}

function SickCard({ data, onChanged }: { data: HomeData; onChanged: () => void }) {
  const fmt = useFmt();
  const p = data.pause!;
  const [busy, setBusy] = useState<PauseAction | null>(null);
  const answer = useAction(async (action: PauseAction) => { setBusy(action); try { await api("/pause/answer", { body: { action } }); } finally { setBusy(null); } }, onChanged);
  const body = p.reason === "sickBody", tired = p.reason === "tired";
  const answers: { action: PauseAction; label: string }[] = body
    ? [{ action: "still", label: t("pause.still") }, { action: "feverFree", label: t("pause.feverFree") }]
    : [{ action: "still", label: t(tired ? "pause.stillTired" : "pause.stillHead") }, { action: "end", label: t(tired ? "pause.energyBack" : "pause.well") }];
  return (
    <div className="space-y-4">
      <ModeLine text={t(`pause.mode.${p.reason as "sickHead" | "sickBody" | "tired"}`, { day: p.day })} pushOff={p.pushOff} />
      <div className="space-y-1">
        <h2 className="font-display text-[22px] leading-7">{t(body ? "pause.restTitle" : tired ? "pause.tiredTitle" : "pause.headTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t(body ? "pause.restBody" : tired ? "pause.tiredBody" : "pause.headBody")}</p>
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
      <FloorBox floor={p.floor} done={p.floor.done} />
      <section className="space-y-2">
        <h3 className="text-[13px] font-semibold text-muted-foreground">{t("pause.meanwhile")}</h3>
        <ul className="space-y-2 text-sm">
          <li><span className="block font-semibold">{t("pause.f.fitness")}</span><span className="text-muted-foreground">{t("pause.f.fitnessSub")}</span></li>
          <li><span className="block font-semibold">{t("pause.f.nothing")}</span><span className="text-muted-foreground">{t("pause.f.nothingSub")}</span></li>
        </ul>
      </section>
      {tired && <p className="text-xs text-muted-foreground">{t("pause.tired.help")}</p>}
      {p.before.sessions > 0 && !tired && <p className="text-xs text-muted-foreground">{tn("pause.before", p.before.sessions, { dist: fmt.dist(p.before.km) })}</p>}
      <div>
        <BusyButton variant="ghost" className="h-11 px-0 text-muted-foreground" busy={busy === "end"} disabled={!!busy} onClick={() => answer.run("end")}>{t(body ? "pause.end" : "pause.endHead")}</BusyButton>
      </div>
      <ErrorText>{answer.error}</ErrorText>
    </div>
  );
}

function ModeLine({ text, pushOff, extra }: { text: string; pushOff: boolean; extra?: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="text-[13px] font-semibold text-primary">{text}</p>
      {extra && <p className="text-xs text-muted-foreground">{extra}</p>}
      {pushOff && <p className="text-xs text-muted-foreground">{t("pause.pushOff")}</p>}
    </div>
  );
}

/** Idag in injury mode: today's pain as a word, the way back in four steps, and other training meanwhile. */
function InjuryCard({ data, onChanged }: { data: HomeData; onChanged: () => void }) {
  const p = data.pause!;
  const way = p.way!;
  const area = painArea(p.area ?? "other");
  const [busy, setBusy] = useState<string | null>(null);
  const run = (key: string, fn: () => Promise<unknown>) => async () => { setBusy(key); try { await fn(); } finally { setBusy(null); } };
  const pain = useAction((level: number) => run(`pain-${level}`, () => api("/pause/pain", { body: { level } }))(), onChanged);
  const end = useAction(() => run("end", () => api("/pause/answer", { body: { action: "end" } }))(), onChanged);
  const [answer, setAnswer] = useState<PainValue>(() => painValueOf(way.today));
  // An answer given elsewhere (the test jog buttons, another tab) shows once it comes back.
  useEffect(() => { if (way.today != null) setAnswer(painValueOf(way.today)); }, [way.today]);
  const choose = (v: PainValue) => { setAnswer(v); if (v.hurts === false) pain.run(0); else if (v.level != null && v.level !== answer.level) pain.run(v.level); };
  const steps = [1, 2, 3, 4].map((n) => ({ n, state: n < way.step ? "done" : n === way.step ? "now" : "later" }));
  return (
    <div className="space-y-4">
      <ModeLine text={t("pause.mode.injury", { area, day: p.day })} pushOff={p.pushOff}
        extra={way.yesterday != null ? t("pause.yesterday", { word: painWordText(way.yesterday) }) : null} />
      <div className="space-y-2">
        <PainPicker title={t("pause.painTitle", { area: area.toLocaleLowerCase() })} value={answer} onChange={choose} disabled={!!busy} />
        <p className="text-xs text-muted-foreground">{t("pause.painNote", { area: area.toLocaleLowerCase() })}</p>
      </div>
      <section className="space-y-2">
        <h3 className="text-[13px] font-semibold text-muted-foreground">{t("pause.way")}</h3>
        <ol className="space-y-2.5">
          {steps.map((s) => (
            <li key={s.n} className="flex gap-3" aria-current={s.state === "now" ? "step" : undefined}>
              <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${s.state === "done" ? "bg-success text-background" : s.state === "now" ? "border-2 border-primary" : "border-2 border-border"}`}>{s.state === "done" ? "✓" : ""}</span>
              <span className={s.state === "later" ? "text-muted-foreground" : undefined}>
                <span className="block text-sm font-semibold">{t(`pause.way${s.n as 1 | 2 | 3 | 4}`)}</span>
                <span className="block text-[13px] text-muted-foreground">{t(`pause.way${s.n as 1 | 2 | 3 | 4}Sub`)}</span>
              </span>
            </li>
          ))}
        </ol>
        {way.lowDays > 0 && way.step < 3 && <p className="text-xs text-muted-foreground">{tn("pause.wayDays", way.lowDays)}</p>}
        {way.step === 3 && (
          <div className="space-y-2 rounded-inset bg-muted px-3.5 py-3">
            <p className="text-sm font-semibold">{t("pause.jogWent")}</p>
            <div className="flex flex-wrap gap-2">
              <BusyButton busy={busy === "end"} disabled={!!busy} onClick={() => end.run()}>{t("pause.jogFine")}</BusyButton>
              <BusyButton variant="outline" busy={busy === "pain-6"} disabled={!!busy} onClick={() => pain.run(6)}>{t("pause.jogHurt")}</BusyButton>
            </div>
          </div>
        )}
      </section>
      <FloorBox floor={p.floor} done={p.floor.done} />
      <Alternatives />
      <SeekHelp />
      <div>
        <BusyButton variant="ghost" className="h-11 px-0 text-muted-foreground" busy={busy === "end" && way.step !== 3} disabled={!!busy} onClick={() => end.run()}>{t("pause.endInjury")}</BusyButton>
      </div>
      <ErrorText>{pain.error ?? end.error}</ErrorText>
    </div>
  );
}
