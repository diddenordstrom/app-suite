import { useState } from "react";
import { api, useAction } from "./http";
import { BusyButton, Button, Dialog, ErrorText, Field, Input, SegmentedControl, Select } from "./ui";
import { t } from "./i18n";
import { addDays } from "@/shared/dates";
import { AWAY_KINDS, type AwayKind, type AwayPeriod } from "@/shared/away";

/*
 * Known absence in the plan calendar (docs/decisions/fartlek-life-calendar.md): mark days ahead, see them on the days,
 * open one to remove it. The engine reads the periods at once; blocks already made keep their sessions until re-planned.
 */

/** The period a day falls in (the strictest when several overlap, as the engine reads them). */
export function awayOn(periods: AwayPeriod[] | null | undefined, d: string): AwayPeriod | null {
  const on = (periods ?? []).filter((p) => p.from <= d && d <= p.to);
  return on.find((p) => p.kind === "off") ?? on.find((p) => p.kind === "easy") ?? on[0] ?? null;
}

/** What a period's days say: "Semester · Bara lugnt" or the kind alone; a pause says why ("Pausad · sjuk"). */
const kindText = (p: AwayPeriod) => (p.reason ? t(`pause.band.${p.reason}`) : t(`away.kind.${p.kind}`));
const labelText = (p: AwayPeriod) => (p.reason ? t("pause.band") : p.label);
export const awayText = (p: AwayPeriod) => [labelText(p), kindText(p)].filter(Boolean).join(" · ");

/** The day's mark: the period's text on its first day in the row (`first`), the tint alone on the others. */
export function AwayMark({ period, first, onOpen }: { period: AwayPeriod; first: boolean; onOpen: () => void }) {
  if (!first) return null;
  return (
    <button type="button" onClick={onOpen} aria-label={t("away.open", { what: awayText(period) })}
      className="press block w-full rounded bg-card px-1.5 py-1 text-left text-xs leading-tight ring-1 ring-border ring-inset hover:bg-accent">
      {labelText(period) && <span className="block truncate font-medium">{labelText(period)}</span>}
      <span className={labelText(period) ? "block text-muted-foreground" : "block font-medium"}>{kindText(period)}</span>
    </button>
  );
}

/** Mark a new period (from–to, what can be run, a label) or remove one. */
export function AwayDialog({ period, from: f, onClose, onSaved }: { period: AwayPeriod | null; from: string; onClose: () => void; onSaved: () => void }) {
  const [from, setFrom] = useState(period?.from ?? f);
  const [to, setTo] = useState(period?.to ?? addDays(f, 6));
  const [kind, setKind] = useState<AwayKind>(period?.kind ?? "off");
  const [runs, setRuns] = useState(period?.runs != null ? String(period.runs) : "");
  const [label, setLabel] = useState(period?.label ?? "");
  const save = useAction(() => api("/away", { body: { from, to, kind, runs: kind === "easy" && runs ? Number(runs) : null, label: label.trim() || null } }), onSaved);
  const del = useAction(() => api(`/away/${period!.id}`, { method: "DELETE" }), onSaved);
  const readOnly = !!period;
  return (
    <Dialog open onClose={onClose} title={period ? awayText(period) : t("away.mark")}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("common.from")}><Input type="date" value={from} disabled={readOnly} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} /></Field>
          <Field label={t("common.to")}><Input type="date" value={to} min={from} disabled={readOnly} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <Field label={t("away.kind")}>
          {readOnly ? <p className="text-sm">{t(`away.kind.${kind}`)}{kind === "easy" && period?.runs != null ? ` · ${period.runs} ${t("away.runs").toLowerCase()}` : ""}</p> : (
            <SegmentedControl value={kind} onChange={setKind} aria-label={t("away.kind")}
              options={AWAY_KINDS.map((k) => ({ value: k, label: t(`away.kind.${k}`) }))} />
          )}
        </Field>
        <p className="text-sm text-muted-foreground">{t(`away.hint.${kind}`)}</p>
        {kind === "key" && from && to && (Date.parse(to) - Date.parse(from)) / 86400000 + 1 > 14 && <p className="text-sm text-warning">{t("away.keyLong")}</p>}
        {!readOnly && (
          <div className="grid grid-cols-2 gap-3">
            {kind === "easy" && (
              <Field label={t("away.runs")}>
                <Select value={runs} onChange={(e) => setRuns(e.target.value)}>
                  <option value="">{t("away.runsAll")}</option>
                  {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </Field>
            )}
            <Field label={t("away.label")}><Input value={label} maxLength={40} placeholder={t("away.labelHint")} onChange={(e) => setLabel(e.target.value)} /></Field>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("away.blocksKept")}</p>
        <div className="flex gap-2">
          {readOnly
            ? <BusyButton variant="danger" busy={del.busy} onClick={() => del.run()}>{t("common.remove")}</BusyButton>
            : <BusyButton busy={save.busy} disabled={!from || !to || to < from} onClick={() => save.run()}>{t("common.save")}</BusyButton>}
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        </div>
        <ErrorText>{save.error ?? del.error}</ErrorText>
      </div>
    </Dialog>
  );
}
