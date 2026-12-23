import { useState } from "react";
import { BusyButton, Button, Dialog, ErrorText, Field, FieldGroup, Input, Select, Textarea, cn } from "./ui";
import { api, useAction } from "./http";
import { useFmt, useSettings } from "./prefs";
import { locale, t } from "./i18n";
import { TypeIcon } from "./typeicon";
import { workoutName } from "./bits";
import { todayIn } from "@/shared/dates";
import { MANUAL_SPORTS, type ManualSport } from "@/shared/manual";
import type { Workout } from "@/shared/types";

/** The sport a planned session is logged as: runs as a run, a cross session as its sport, the gym as the gym. */
function sportFor(w: Pick<Workout, "type" | "sport"> | null): ManualSport {
  if (!w) return "run";
  if (w.type === "cross") return w.sport ?? "other";
  if (w.type === "strength") return "strength";
  return "run";
}
const iconOf = (s: ManualSport) => (s === "run" ? "easy" : s);
const sportName = (s: ManualSport) => t(s === "run" ? "manual.run" : s === "strength" ? "workout.strength" : `sport.${s}`);
const hasDistance = (s: ManualSport) => s === "run" || s === "bike" || s === "swim" || s === "ski" || s === "row";
const toNum = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "").replace(",", ".")));

/**
 * Log a session by hand, without a watch (docs/decisions/fartlek-light-mode.md): from a planned session, filled
 * from it and ticking it off, or from the activity list. A synced run the same day and sport takes it over later.
 */
export function ManualLogDialog({ workout, date, onClose, onSaved }: {
  workout?: Workout | null; date?: string; onClose: () => void; onSaved: (id: string) => void;
}) {
  const fmt = useFmt();
  const { settings } = useSettings();
  const [sport, setSport] = useState<ManualSport>(sportFor(workout ?? null));
  // A swim is in metres once swimming is one of the runner's sports (docs/decisions/fartlek-triathlon.md); without it as it always was.
  const inMetres = (s: ManualSport) => s === "swim" && (settings.sports.includes("swim") || !!workout?.effort);
  const metres = inMetres(sport);
  const [day, setDay] = useState(workout?.date ?? date ?? todayIn(settings.timezone));
  const [time, setTime] = useState("");
  const [dur, setDur] = useState(workout?.durationMin != null ? String(workout.durationMin) : "");
  const [dist, setDist] = useState(workout?.distanceKm == null ? "" : metres ? String(Math.round(workout.distanceKm * 1000)) : String(fmt.distNum(workout.distanceKm)));
  const [hr, setHr] = useState("");
  const [rpe, setRpe] = useState("");
  const [note, setNote] = useState("");

  const durMin = toNum(dur);
  const distNum = toNum(dist);
  const pace = sport === "run" && durMin && distNum ? (durMin * 60) / fmt.fromUser(distNum) : null;
  const km = distNum == null ? null : metres ? distNum / 1000 : fmt.fromUser(distNum);
  const rate = !durMin || !km ? null : metres ? t("manual.pace", { pace: fmt.pace100((durMin * 60) / (km * 10)) })
    : sport === "bike" && settings.sports.includes("bike") ? `${(Math.round((fmt.distNum(km) / (durMin / 60)) * 10) / 10).toLocaleString(locale)} ${fmt.unit}/h` : null;
  const pickSport = (s: ManualSport) => { if (inMetres(s) !== metres) setDist(""); setSport(s); };
  const valid = durMin != null && durMin > 0 && (distNum == null || distNum >= 0);

  const save = useAction(async () => {
    const r = await api<{ id: string }>("/activities/manual", {
      body: {
        date: day, time: time || null, sport, durationMin: durMin,
        distanceKm: hasDistance(sport) ? km : null,
        avgHr: toNum(hr), rpe: toNum(rpe), note: note || null, workoutId: workout?.id ?? null,
        name: workout ? workoutName(workout) : sportName(sport),
      },
    });
    onSaved(r.id);
  });

  return (
    <Dialog open onClose={onClose} title={workout ? t("manual.titleFor", { name: workoutName(workout) }) : t("manual.title")}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("manual.intro")}</p>
        {!workout && (
          <FieldGroup label={t("sport.label")}>
            <div role="radiogroup" aria-label={t("sport.label")} className="flex flex-wrap gap-1.5">
              {MANUAL_SPORTS.filter((x) => x !== "swimrun" || settings.sports.includes(x)).map((x) => (
                <button key={x} type="button" role="radio" aria-checked={sport === x} onClick={() => pickSport(x)}
                  className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring",
                    sport === x ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent")}>
                  <TypeIcon icon={iconOf(x)} className="size-4" />
                  {sportName(x)}
                </button>
              ))}
            </div>
          </FieldGroup>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("session.day")}><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <Field label={t("manual.time")} hint={t("common.optional")}><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("session.duration")}>
            <Input inputMode="numeric" value={dur} onChange={(e) => setDur(e.target.value)} placeholder="45" />
          </Field>
          {hasDistance(sport) && (
            <Field label={metres ? t("tri.planner.metres") : t("session.distance", { unit: fmt.unit })} hint={pace != null ? t("manual.pace", { pace: fmt.pace(pace) }) : rate ?? t("common.optional")}>
              <Input inputMode="decimal" value={dist} onChange={(e) => setDist(e.target.value)} placeholder={metres ? "1500" : "8"} />
            </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("log.effort")} hint={t("log.effortHint")}>
            <Select value={rpe} onChange={(e) => setRpe(e.target.value)}>
              <option value="">–</option>
              {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </Select>
          </Field>
          <Field label={t("manual.avgHr")} hint={t("common.optional")}>
            <Input inputMode="numeric" value={hr} onChange={(e) => setHr(e.target.value)} placeholder="145" />
          </Field>
        </div>
        <Field label={t("manual.note")} hint={t("common.optional")}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <BusyButton busy={save.busy} disabled={!valid} onClick={() => save.run()}>{t("manual.save")}</BusyButton>
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        </div>
        <ErrorText>{save.error}</ErrorText>
      </div>
    </Dialog>
  );
}
