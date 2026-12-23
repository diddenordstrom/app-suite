import { useId, useState, type ComponentProps } from "react";
import { api, useAction } from "./http";
import { useSettings } from "./prefs";
import { BusyButton, Button, Dialog, DialogActions, ErrorText, Field, Input, SegmentedControl } from "./ui";
import { fmtDay } from "./bits";
import { t, tm } from "./i18n";
import { bare100 } from "./sportzones";
import { todayIn, type ISODate } from "@/shared/dates";
import { fmtDuration, fmtPace100, fmtWatts } from "@/shared/format";
import { readThreshold, thresholdEffect, type ThresholdFields } from "@/shared/sportsettings";
import { bikePowerZones, swimBands, swimPaceZones, swimPaceZonesIn, zoneShift, type ZonesIn } from "@/shared/sportzones";
import type { Msg, PaceZoneBounds, PowerZoneBounds, SportThreshold, TriSport, ZoneBounds } from "@/shared/types";

/** `GET /sports/:sport`: what the sport's page shows (server/routes/sports.ts). */
export interface SportInfo {
  sport: TriSport;
  on: boolean;
  threshold: SportThreshold | null;
  history: SportThreshold[];
  zones: { power: ZonesIn<PowerZoneBounds> | null; pace: ZonesIn<PaceZoneBounds> | null; hr: ZonesIn<ZoneBounds> | null };
  example: Msg | null;
}

/** `24 maj`, with the year when it isn't this one. */
export const fmtSince = (d: ISODate, today: ISODate) => fmtDay(d, { day: "numeric", month: "long", ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });

/** A threshold in one line: `245 W · 162 bpm`. Empty for none. */
export const thresholdLine = (th: Pick<SportThreshold, "ftp" | "css" | "hr"> | null) =>
  [th?.ftp && fmtWatts(th.ftp), th?.css && fmtPace100(th.css), th?.hr && `${th.hr}\u00a0bpm`].filter(Boolean).join(" · ");

/** A number field with its unit inside it. */
function UnitInput({ unit, ...p }: ComponentProps<"input"> & { unit: string }) {
  return (
    <span className="relative block">
      <Input className="h-11 bg-card pr-12" {...p} />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{unit}</span>
    </span>
  );
}

/**
 * The bike's or the pool's threshold, from a test or typed in, with what it comes to and what it changes shown before it is saved
 * (docs/decisions/fartlek-triathlon.md). The ones saved before stand under it.
 */
export function SportThresholdDialog({ info, onClose, onChanged }: { info: SportInfo; onClose: () => void; onChanged: () => void }) {
  const { settings } = useSettings();
  const { sport } = info, bike = sport === "bike";
  const today = todayIn(settings.timezone);
  const [date, setDate] = useState(today);
  const now = info.threshold, zones = bike ? info.zones.power : info.zones.pace;
  const [f, setF] = useState<ThresholdFields>({
    test: true, watts: "", t400: "", t200: "", hr: now?.hr?.toString() ?? "",
    ftp: now?.ftp?.toString() ?? "", css: now?.css ? bare100(now.css) : "",
  });
  // What is wrong is said once a field is left or Save is pressed, not while a number is half typed.
  const [checked, setChecked] = useState(false);
  const errorId = useId();
  const effect = thresholdEffect(info.history, date);
  const draft = readThreshold(sport, f, effect.old, date);
  const value = bike ? draft.ftp : draft.css;
  const empty = !draft.error && value == null && draft.hr == null;
  const typed = f.test ? (bike ? f.watts : f.t400 + f.t200).trim() !== "" : value !== (bike ? effect.old?.ftp : effect.old?.css);
  // One of two times is not wrong yet, only unfinished: moving on to the other says nothing.
  const half = !bike && f.test && !f.t400.trim() !== !f.t200.trim();
  const [tried, setTried] = useState(false);
  const wrong = draft.error && (tried || (checked && !half)) ? tm(draft.error) : null;
  const set = (o: Partial<ThresholdFields>) => { setF({ ...f, ...o }); setChecked(false); setTried(false); };
  const field = (k: Exclude<keyof ThresholdFields, "test">, of: "value" | "hr" = "value") => ({
    value: f[k], onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value }), onBlur: () => setChecked(true),
    ...(wrong && (draft.error!.key === "tri.settings.badHr") === (of === "hr") ? { "aria-invalid": true, "aria-describedby": errorId } : {}),
  });

  const add = useAction(() => api("/thresholds", { body: { sport, effectiveDate: date, ...(bike ? { ftp: draft.ftp } : { css: draft.css }), hr: draft.hr, test: draft.test } }), () => { onChanged(); onClose(); });
  const del = useAction((id: number) => api(`/thresholds/${id}`, { method: "DELETE" }), onChanged);

  return (
    <Dialog open onClose={onClose} title={t(`tri.settings.dialog.${sport}`)}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (draft.error) setTried(true); else if (!empty && date) void add.run(); }}>
        <div className="space-y-4">
          <SegmentedControl value={f.test ? "test" : "typed"} onChange={(v) => set({ test: v === "test" })} aria-label={t("tri.settings.dialog.how")} className="flex [&>button]:min-h-9 [&>button]:flex-none"
            options={[{ value: "test", label: t(bike ? "tri.settings.dialog.ftp20" : "tri.settings.dialog.times") }, { value: "typed", label: t(bike ? "tri.settings.dialog.ftp" : "tri.settings.dialog.css") }]} />
          <div className="grid grid-cols-2 gap-3">
            {bike ? (
              <>
                {f.test
                  ? <Field label={t("tri.settings.dialog.avg20")}><UnitInput key="watts" unit="W" inputMode="numeric" {...field("watts")} /></Field>
                  : <Field label="FTP"><UnitInput key="ftp" unit="W" inputMode="numeric" {...field("ftp")} /></Field>}
                <Field label={t("tri.settings.thresholdHr")}><UnitInput unit="bpm" inputMode="numeric" {...field("hr", "hr")} /></Field>
              </>
            ) : f.test ? (
              <>
                <Field label={"400\u00a0m"}><Input key="t400" className="h-11 bg-card" placeholder="m:ss" {...field("t400")} /></Field>
                <Field label={"200\u00a0m"}><Input key="t200" className="h-11 bg-card" placeholder="m:ss" {...field("t200")} /></Field>
              </>
            ) : <Field label={t("tri.settings.dialog.per100")} className="col-span-2"><Input key="css" className="h-11 bg-card" placeholder="m:ss" {...field("css")} /></Field>}
            <Field label={t("tri.settings.dialog.validFrom")} className={bike ? "col-span-2" : undefined}><Input type="date" required className="h-11 min-w-0 bg-card" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            {!bike && <Field label={t("tri.settings.thresholdHr")}><UnitInput unit="bpm" inputMode="numeric" {...field("hr", "hr")} /></Field>}
          </div>
          {wrong && <p id={errorId} role="alert" className="text-sm font-medium">{wrong}{wrong.endsWith("?") ? "" : "."}</p>}
          {!draft.error && !empty && date && <Preview sport={sport} draft={draft} effect={effect} date={date} today={today} typed={typed} own={zones && !zones.auto ? zones.bounds : null} />}
          <p className="text-xs text-muted-foreground">{t(bike || !f.test ? "tri.settings.dialog.hrOptional" : "tri.settings.dialog.swimHint")}</p>
          {info.history.length > 0 && (
            <details className="text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">{`${t("tri.settings.dialog.history")} (${info.history.length})`}</summary>
              <ul className="divide-y divide-border">
                {info.history.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 tabular-nums">{fmtDay(x.effectiveDate, { day: "numeric", month: "short", year: "numeric" })} · {thresholdLine(x)}</span>
                    <Button type="button" variant="ghost" className="h-11 shrink-0 px-2 text-xs" disabled={del.busy} aria-label={t("tri.settings.dialog.remove", { date: fmtDay(x.effectiveDate, { day: "numeric", month: "long", year: "numeric" }) })} onClick={() => void del.run(x.id)}>{t("common.remove")}</Button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <ErrorText>{add.error ?? del.error}</ErrorText>
        </div>
        <DialogActions className="justify-start">
          <BusyButton type="submit" busy={add.busy} disabled={empty || !date} className="h-11">{t("common.save")}</BusyButton>
          <Button type="button" variant="ghost" className="h-11" onClick={onClose}>{t("common.cancel")}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/** What the fields come to: the number before → after, how it was worked out, and which sessions it is used on. */
function Preview({ sport, draft, effect, date, today, typed, own }: {
  sport: TriSport; draft: ReturnType<typeof readThreshold>; effect: ReturnType<typeof thresholdEffect>; date: ISODate; today: ISODate; typed: boolean; own: readonly number[] | null;
}) {
  const bike = sport === "bike", { old } = effect;
  const value = bike ? draft.ftp : draft.css, was = (bike ? old?.ftp : old?.css) ?? null;
  // Only the heart rate is new: that is the number to show.
  const hrOnly = value == null || (!typed && draft.hr !== (old?.hr ?? null));
  const shown = hrOnly ? { label: t("tri.settings.thresholdHr"), from: old?.hr?.toString() ?? null, to: draft.hr == null ? "–" : `${draft.hr}\u00a0bpm` }
    : { label: bike ? "FTP" : "CSS", from: was == null ? null : bike ? String(was) : bare100(was), to: bike ? fmtWatts(value) : fmtPace100(value) };
  const changed = shown.from != null && !shown.to.startsWith(shown.from);
  const lines: string[] = [];
  if (!hrOnly && draft.test?.kind === "ftp20") lines.push(t("tri.settings.dialog.ftpWhy", { watts: draft.test.watts }));
  if (!hrOnly && draft.test?.kind === "css") lines.push(t("tri.settings.dialog.cssWhy", { time: fmtDuration(draft.test.t400 - draft.test.t200), css: bare100(value!) }));
  if (shown.from != null && !changed) lines.push(t("tri.settings.dialog.kept"));
  if (!hrOnly && changed && own) lines.push(t("tri.settings.dialog.ownStay"));
  if (!hrOnly && changed && !own) {
    const s = bike ? zoneShift(bikePowerZones(was!), bikePowerZones(value!)) : zoneShift(swimPaceZones(was!), swimPaceZones(value!));
    const [a, b] = [Math.abs(s.min), Math.abs(s.max)];
    if (b) lines.push(t(bike ? (s.max > 0 ? "tri.settings.dialog.shiftUp" : "tri.settings.dialog.shiftDown") : s.max < 0 ? "tri.settings.dialog.shiftFaster" : "tri.settings.dialog.shiftSlower", { n: a === b ? b : `${a}–${b}` }));
  }
  lines.push(t(effect.first ? "tri.settings.dialog.first" : "tri.settings.dialog.before", { date: fmtSince(date, today) }));
  if (effect.next) lines.push(t("tri.settings.dialog.until", { date: fmtSince(effect.next, today) }));
  const bands = !bike && !hrOnly && value != null ? swimBands((own as PaceZoneBounds | null) ?? swimPaceZonesIn(null, value)!.bounds) : null;
  return (
    <div role="status" className="rounded-lg border border-border bg-card px-3.5 py-3">
      <div className="text-xs text-muted-foreground">{shown.label}</div>
      <div className="text-xl leading-7 font-bold tabular-nums">{changed && <span className="font-medium text-muted-foreground">{shown.from} → </span>}{shown.to}</div>
      <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">{lines.join(" ")}</p>
      {bands && (
        <dl className="mt-2 text-sm tabular-nums">
          {[[t("tri.settings.dialog.easy"), t("tri.settings.dialog.andSlower", { v: bare100(bands.easyFrom) })], [t("tri.settings.dialog.nearCss"), `${bare100(bands.fastUnder)}–${bare100(bands.easyFrom)}`], [t("tri.settings.dialog.fast"), t("tri.settings.under", { v: bare100(bands.fastUnder) })]].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-t border-border py-2 last:pb-0"><dt className="font-medium">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      )}
    </div>
  );
}
