import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CHECKOUT_ATTEMPTS, trainingBest, type CheckoutOptions, type ClockRing, type DartsPerAttempt, type TrainingMode, type TrainingOptions } from "@/shared/training";
import { cn, ErrorText, Spinner } from "../ui";
import { ApiError, deleteTraining, getGang, type Gang, type TrainingConfig } from "../api";
import {
  checkoutRangeOf, readActiveTraining, readTrainingSetup, saveActiveTraining, saveTrainingSetup, stepFixed, type TrainingSetup,
} from "../activeTraining";
import { normalizeCode } from "../codes";
import { t } from "../i18n";
import { BackIcon } from "../components/icons";
import { isUnfinished } from "../training/play";
import { modeName, scoreText } from "../training/text";
import { useGangTrainings } from "../useGangTrainings";

const MODES: readonly { mode: TrainingMode; icon: string }[] = [
  { mode: "clock", icon: "1–20" },
  { mode: "bobs27", icon: "27" },
  { mode: "checkout", icon: "D" },
];
const RINGS: readonly ClockRing[] = ["single", "double", "treble"];
const RANGES = ["41-100", "61-121", "2-170", "fixed"] as const;

export const optionsOf = (mode: TrainingMode, s: TrainingSetup): TrainingOptions =>
  mode === "clock" ? { ring: s.ring } : mode === "bobs27" ? {} : ({ range: checkoutRangeOf(s), dartsPerAttempt: s.darts } satisfies CheckoutOptions);

/** The mock's segmented control: a muted pill with the chosen option raised. */
function Seg<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-full bg-muted p-[3px]">
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={cn("h-[34px] flex-1 rounded-full text-[13px] font-bold", o.value === value ? "bg-card text-foreground shadow-control" : "text-muted-foreground")}>{o.label}</button>
      ))}
    </div>
  );
}

/** Picks who trains and what; starting writes the active session and opens it. */
export function Training() {
  const code = normalizeCode(useParams().code ?? "");
  const navigate = useNavigate();
  const [gang, setGang] = useState<Gang | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [setup, setSetup] = useState<TrainingSetup>(() => readTrainingSetup(code));
  const { trainings } = useGangTrainings(code);
  const [active] = useState(() => readActiveTraining(code));

  useEffect(() => {
    let live = true;
    getGang(code).then((g) => { if (live) setGang(g); }, (e) => { if (live) setError(e instanceof ApiError ? e : new ApiError(t("error.generic"), 0)); });
    return () => { live = false; };
  }, [code]);

  const players = useMemo(() => gang?.players.filter((p) => !p.archived) ?? [], [gang]);
  const who = players.find((p) => p.id === setup.playerId) ?? players[0];
  const set = (patch: Partial<TrainingSetup>) => setSetup((s) => ({ ...s, ...patch }));

  if (error) return <main className="mx-auto max-w-md px-4 pt-6"><ErrorText>{error.message}</ErrorText></main>;
  if (!gang) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;

  const start = () => {
    if (!who) return;
    saveTrainingSetup(code, { ...setup, playerId: who.id });
    // A session left half-played is replaced: it would never be finished, so it is not kept on the server either.
    if (active && active.events.length > 0 && isUnfinished(active)) void deleteTraining(code, active.id).catch(() => undefined);
    const session: TrainingConfig = { id: crypto.randomUUID(), playerId: who.id, mode: setup.mode, options: optionsOf(setup.mode, setup), events: [], startedAt: Date.now() };
    saveActiveTraining(code, session);
    navigate(`/g/${code}/traning/${session.id}`);
  };

  const resume = active && isUnfinished(active) ? active : null;
  const hintKey = setup.range === "fixed" ? "training.coHint.fixed" : "training.coHint.random";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-4 pt-4 pb-6">
      <div className="flex flex-col gap-0.5">
        <Link to={`/g/${code}`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{gang.name}</Link>
        <h1 className="text-[26px] leading-8 font-black">{t("training.title")}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">{t("training.intro")}</p>
      </div>

      {resume && (
        <Link to={`/g/${code}/traning/${resume.id}`} className="rounded-2xl border border-signature bg-signature-soft px-4 py-2.5 text-[15px] font-black text-signature-foreground">{t("training.continue")} · {modeName(resume.mode)}</Link>
      )}

      <section className="flex flex-col gap-1.5" aria-labelledby="who-title">
        <h2 id="who-title" className="text-sm font-extrabold">{t("training.who")}</h2>
        {players.length === 0 ? <p className="text-sm text-muted-foreground">{t("training.noPlayers")}</p> : (
          <div role="radiogroup" aria-labelledby="who-title" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
            {players.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={p.id === who?.id} onClick={() => set({ playerId: p.id })}
                className={cn("h-9 shrink-0 rounded-full border px-3.5 text-sm font-extrabold", p.id === who?.id ? "border-signature bg-signature-soft text-signature-foreground" : "border-border bg-card text-foreground")}>{p.name}</button>
            ))}
          </div>
        )}
      </section>

      <div className="flex flex-col gap-2.5">
        {MODES.map(({ mode, icon }) => {
          const on = setup.mode === mode;
          const best = who ? trainingBest(trainings, who.id, mode, optionsOf(mode, setup)) : null;
          return (
            <div key={mode} className={cn("overflow-hidden rounded-2xl border bg-card", on ? "border-signature shadow-[0_0_0_1px_var(--signature)]" : "border-border")}>
              <button type="button" aria-pressed={on} onClick={() => set({ mode })} className="flex w-full items-start gap-3 px-3.5 py-3 text-left">
                <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-[13px] font-black", on ? "bg-signature text-card" : "bg-muted text-muted-foreground")}>{icon}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[17px] font-black">{modeName(mode)}</span>
                  <span className="text-[13px] leading-[18px] text-muted-foreground">{t(`training.line.${mode}`, { count: CHECKOUT_ATTEMPTS })}</span>
                </span>
                <span className="flex shrink-0 flex-col text-right">
                  <span className="text-[11px] font-bold text-muted-foreground">{t("training.best")}</span>
                  <span className="text-[15px] font-black whitespace-nowrap tabular-nums">{scoreText(mode, best)}</span>
                </span>
              </button>
              {on && mode === "clock" && (
                <div className="flex flex-col gap-1.5 px-3.5 pb-3.5">
                  <Seg label={t("training.ring")} value={setup.ring} onChange={(ring) => set({ ring })} options={RINGS.map((r) => ({ value: r, label: t(`training.ring.${r}`) }))} />
                  <p className="text-xs text-muted-foreground">{t(`training.ringHint.${setup.ring}`)}</p>
                </div>
              )}
              {on && mode === "bobs27" && (
                <div className="flex flex-col gap-1 px-3.5 pb-3.5 text-xs text-muted-foreground">
                  <p>{t("training.bobsHint1")}</p>
                  <p>{t("training.bobsHint2")}</p>
                </div>
              )}
              {on && mode === "checkout" && (
                <div className="flex flex-col gap-2.5 px-3.5 pb-3.5">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-extrabold">{t("training.checkouts")}</span>
                    <Seg label={t("training.checkouts")} value={setup.range} onChange={(range) => set({ range })}
                      options={RANGES.map((r) => ({ value: r, label: r === "fixed" ? t("training.pick") : r.replace("-", "–") }))} />
                    {setup.range === "fixed" && (
                      <div className="flex items-center gap-2.5">
                        <button type="button" aria-label={t("training.lower")} onClick={() => set({ fixed: stepFixed(setup.fixed, -1) })} className="h-11 w-11 rounded-[14px] border border-card-edge bg-card text-xl font-bold shadow-control">−</button>
                        <output aria-live="polite" className="flex-1 text-center text-[26px] font-black tabular-nums">{setup.fixed}</output>
                        <button type="button" aria-label={t("training.higher")} onClick={() => set({ fixed: stepFixed(setup.fixed, 1) })} className="h-11 w-11 rounded-[14px] border border-card-edge bg-card text-xl font-bold shadow-control">+</button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-extrabold">{t("training.dartsPer")}</span>
                    <Seg<DartsPerAttempt> label={t("training.dartsPer")} value={setup.darts} onChange={(darts) => set({ darts })}
                      options={[{ value: 3, label: t("training.darts3") }, { value: 9, label: t("training.darts9") }]} />
                  </div>
                  <p className="text-xs text-muted-foreground">{t(hintKey)} {t(`training.coHint.${setup.darts}`)}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button type="button" disabled={!who} onClick={start} className="inline-flex h-[52px] items-center justify-center rounded-[14px] bg-primary text-[17px] font-bold text-primary-foreground shadow-primary hover:opacity-90 disabled:opacity-45">{t("training.start", { mode: modeName(setup.mode) })}</button>
    </main>
  );
}
