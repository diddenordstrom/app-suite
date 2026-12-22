import { useState } from "react";
import { BusyButton, Button, Card, CardTitle, Dialog, DialogActions, ErrorText, Input } from "./ui";
import { useSave } from "./usesave";
import { t, type MsgKey } from "./i18n";
import { fmtPace100 } from "@/shared/format";
import { readBounds } from "@/shared/sportsettings";
import { bikePowerZones, swimPaceZones, type ZonesIn } from "@/shared/zonebounds";
import { zonesFromLthr } from "@/shared/zones";
import type { PaceZoneBounds, PowerZoneBounds, SportThreshold, TriSport, ZoneBounds } from "@/shared/types";

/* A sport's zones on its settings page: one table for all it is judged on, and the runner's own bounds (docs/decisions/fartlek-triathlon.md). */

/** A pace per 100 m without its unit, for fields and ranges. */
export const bare100 = (s: number) => fmtPace100(s).split("/")[0];

export interface ZoneColumn { head: string; cells: string[] }
/** Watts or beats: a bound belongs to the zone it ends. */
export const risingColumn = (head: string, b: readonly number[]): ZoneColumn => ({
  head, cells: [t("tri.settings.upTo", { v: b[0] }), ...[0, 1, 2].map((i) => `${b[i] + 1}–${b[i + 1]}`), t("tri.settings.from", { v: b[3] + 1 })],
});
/** Paces, slowest first; `show` writes one without its unit. */
export const paceColumn = (head: string, b: readonly number[], show: (s: number) => string): ZoneColumn => ({
  head, cells: [t("tri.settings.over", { v: show(b[0]) }), ...[0, 1, 2].map((i) => `${show(b[i + 1])}–${show(b[i])}`), t("tri.settings.under", { v: show(b[3]) })],
});

type From = "auto" | "own" | "watch";
/** Where the numbers come from, in one sentence when all of them follow the threshold. */
export function zonesFoot(parts: { what: "watts" | "pace" | "tempo" | "hr"; from: From }[]): string {
  if (parts.every((p) => p.from === "auto")) return t("tri.settings.foot.auto");
  return parts.map((p) => t(`tri.settings.foot.${p.what}.${p.from}` as MsgKey)).join(" ");
}

/** A card title's action as a text button: 44 px to hit without making the card taller. */
export const textButton = "-my-3 inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring";

export function ZonesCard({ columns, foot, onOwn }: { columns: ZoneColumn[]; foot: string; onOwn: () => void }) {
  return (
    <Card id="zones" className="scroll-mt-4">
      <CardTitle action={<button type="button" aria-haspopup="dialog" className={textButton} onClick={onOwn}>{t("tri.settings.zones.own")}</button>}>{t("tri.settings.zones")}</CardTitle>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" colSpan={2} className="pb-1 text-left font-normal"><span className="sr-only">{t("tri.settings.zones.zone")}</span></th>
            {columns.map((c) => <th key={c.head} scope="col" className="pb-1 pl-3 text-right font-normal">{c.head}</th>)}
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2, 3, 4].map((i) => (
            <tr key={i} className="border-t border-border">
              <td className="w-px py-2 pr-3 text-muted-foreground">{`Z${i + 1}`}</td>
              <th scope="row" className="py-2 text-left font-medium">{t(`tri.settings.zone${i + 1}` as MsgKey)}</th>
              {columns.map((c) => <td key={c.head} className="py-2 pl-3 text-right whitespace-nowrap">{c.cells[i]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pt-2 text-xs text-muted-foreground">{foot}</p>
    </Card>
  );
}

type Kind = "watts" | "hr" | "pace";
const show = (kind: Kind, b: readonly number[] | null) => (b ? b.map((v) => (kind === "pace" ? bare100(v) : String(v))) : ["", "", "", ""]);

/** Four bounds filled in with the ones in use, so the runner changes a number instead of starting from nothing. */
function BoundsForm({ kind, fields, auto, bad, onChange }: { kind: Kind; fields: string[]; auto: readonly number[] | null; bad: boolean; onChange: (f: string[]) => void }) {
  const [note, setNote] = useState<string | null>(null);
  const isAuto = fields.join() === show(kind, auto).join();
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-semibold">{t(kind === "pace" ? "tri.settings.zones.pace100" : `tri.settings.zones.${kind}`)}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
        {fields.map((v, i) => (
          <label key={i} className="block space-y-1">
            <span className="text-xs text-muted-foreground">{t(kind === "pace" ? "pz.zoneSlower" : "tri.settings.own.top", { n: i + 1 })}</span>
            <Input className="h-11 bg-card" inputMode={kind === "pace" ? "text" : "numeric"} value={v} aria-invalid={bad || undefined}
              onChange={(e) => { setNote(null); onChange(fields.map((x, j) => (j === i ? e.target.value : x))); }} />
          </label>
        ))}
      </div>
      {bad && <p role="alert" className="text-sm font-medium">{t(`tri.settings.own.bad.${kind}`)}</p>}
      {!isAuto && (
        <button type="button" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          onClick={() => { onChange(show(kind, auto)); setNote(t(auto ? "tri.settings.own.filled" : "tri.settings.own.emptied")); }}>{t("tri.settings.own.auto")}</button>
      )}
      <p role="status" className="text-xs text-muted-foreground empty:hidden">{note}</p>
    </fieldset>
  );
}

/** The runner's own bounds for a ride's watts and heart rate, or a swim's pace. The same numbers as the automatic ones stay automatic. */
export function OwnZonesDialog({ sport, threshold, zones, onClose, onSaved }: {
  sport: TriSport; threshold: SportThreshold | null; zones: { power: ZonesIn<PowerZoneBounds> | null; pace: ZonesIn<PaceZoneBounds> | null; hr: ZonesIn<ZoneBounds> | null }; onClose: () => void; onSaved: () => void;
}) {
  const { settings, save, busy, error } = useSave();
  const bike = sport === "bike";
  const kind: Kind = bike ? "watts" : "pace";
  const autoMain = bike ? (threshold?.ftp ? bikePowerZones(threshold.ftp) : null) : threshold?.css ? swimPaceZones(threshold.css) : null;
  const autoHr = threshold?.hr ? zonesFromLthr(threshold.hr) : null;
  const [main, setMain] = useState(() => show(kind, (bike ? zones.power : zones.pace)?.bounds ?? null));
  const [hr, setHr] = useState(() => show("hr", zones.hr?.bounds ?? null));
  const [bad, setBad] = useState<Kind[]>([]);
  const onSave = async () => {
    const m = readBounds(main, autoMain, kind), h = bike ? readBounds(hr, autoHr, "hr") : null;
    setBad([...(m === undefined ? [kind] : []), ...(h === undefined ? ["hr" as const] : [])]);
    if (m === undefined || h === undefined) return;
    if (await save({ sportZones: { ...settings.sportZones, ...(bike ? { bikePower: m, bikeHr: h } : { swimPace: m }) } })) { onSaved(); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} title={t(`tri.settings.own.title.${sport}`)}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void onSave(); }}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("tri.settings.own.hint")}</p>
          <BoundsForm kind={kind} fields={main} auto={autoMain} bad={bad.includes(kind)} onChange={(f) => { setMain(f); setBad(bad.filter((k) => k !== kind)); }} />
          {bike && <BoundsForm kind="hr" fields={hr} auto={autoHr} bad={bad.includes("hr")} onChange={(f) => { setHr(f); setBad(bad.filter((k) => k !== "hr")); }} />}
          <ErrorText>{error}</ErrorText>
        </div>
        <DialogActions className="justify-start">
          <BusyButton type="submit" busy={busy} className="h-11">{t("common.save")}</BusyButton>
          <Button type="button" variant="ghost" className="h-11" onClick={onClose}>{t("common.cancel")}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
