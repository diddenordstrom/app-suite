import { useState } from "react";
import { Link } from "react-router-dom";
import { useSettings } from "./prefs";
import { todayIn } from "@/shared/dates";
import { api, useAction, useApi } from "./http";
import { Badge, BusyButton, Button, ErrorText, Field, Input } from "./ui";
import { fmtDay } from "./bits";
import { t } from "./i18n";
import type { ShoeRow } from "./types";

interface Estimate { km: number; runs: number; firstRun: string | null }

/*
 * The runner's shoes, under Inställningar → Utrustning (docs/decisions/fartlek-manual-shoes.md). Garmin's personal API has
 * no gear, so a pair is added here and picked on each run; a pair's km are its starting km plus the runs picked for it.
 */

interface Form { id: string | null; firstUsed: string; name: string; model: string; km: string; limitKm: string; isDefault: boolean; retired: boolean }
const EMPTY: Form = { id: null, firstUsed: "", name: "", model: "", km: "", limitKm: "", isDefault: false, retired: false };
const km = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

export function ShoesSection() {
  const { data, reload } = useApi<ShoeRow[]>("/shoes");
  const [form, setForm] = useState<Form | null>(null);
  const save = useAction(async (f: Form) => {
    const now = km(f.km) ?? 0, limit = km(f.limitKm);
    if (!f.name.trim()) throw new Error(t("shoes.nameNeeded"));
    if (!(now >= 0) || (limit != null && !(limit > 0))) throw new Error(t("shoes.kmInvalid"));
    const body = { name: f.name.trim(), model: f.model.trim() || null, km: now, limitKm: limit, isDefault: f.isDefault, retired: f.retired };
    await (f.id ? api(`/shoes/${encodeURIComponent(f.id)}`, { method: "PUT", body }) : api("/shoes", { body }));
    setForm(null);
    setEstimate(null);
  }, reload);
  const { settings } = useSettings();
  const today = todayIn(settings.timezone);
  const [estimate, setEstimate] = useState<{ from: string; e: Estimate } | null>(null);
  const estimateKm = useAction(async (from: string) => {
    const e = await api<Estimate>(`/shoes/estimate?from=${encodeURIComponent(from)}`);
    setEstimate({ from, e });
    setForm((f) => (f ? { ...f, km: e.km ? String(e.km) : f.km } : f));
  });
  const del = useAction((id: string) => api(`/shoes/${encodeURIComponent(id)}`, { method: "DELETE" }), () => { setForm(null); void reload(); });
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const makeDefault = useAction((s: ShoeRow) => api(`/shoes/${encodeURIComponent(s.id)}`, { method: "PUT", body: { name: s.name, model: s.model, km: s.km, limitKm: s.limitKm, retired: false, isDefault: true } }), reload);
  const currentDefault = data?.find((s) => s.isDefault && s.id !== form?.id) ?? null;
  const edit = (s: ShoeRow) => setForm({ id: s.id, firstUsed: "", name: s.name, model: s.model ?? "", km: s.km ? String(s.km) : "", limitKm: s.limitKm ? String(s.limitKm) : "", isDefault: s.isDefault, retired: s.retired });

  return (
    <div className="space-y-3" id="shoes">
      <h3 className="text-sm font-semibold">{t("shoes.title")}</h3>
      <p className="text-xs text-muted-foreground">{t("shoes.hint")}</p>
      {data && data.length === 0 && !form && <p className="text-sm text-muted-foreground">{t("shoes.none")}</p>}
      {data && data.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {data.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={s.retired ? "text-muted-foreground" : "font-medium"}>{s.name}</span>
                  {s.isDefault && <Badge>{t("shoes.defaultBadge")}</Badge>}
                  {s.retired && <Badge tone="neutral">{t("shoes.retired")}</Badge>}
                </div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {[s.model, s.limitKm ? t("shoes.kmOf", { km: Math.round(s.km), limit: s.limitKm }) : t("shoes.km", { km: Math.round(s.km) }),
                    s.source === "manual" ? t("shoes.runs", { n: s.runs }) : t("shoes.synced"),
                    s.lastUsed ? fmtDay(s.lastUsed, { day: "numeric", month: "short" }) : null].filter(Boolean).join(" · ")}
                </div>
              </div>
              {s.source === "manual" && (
                <div className="flex shrink-0 items-center">
                  {!s.isDefault && !s.retired && <BusyButton variant="ghost" className="h-7 px-2 text-xs" busy={makeDefault.busy} onClick={() => makeDefault.run(s)}>{t("shoes.makeDefault")}</BusyButton>}
                  <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setEstimate(null); edit(s); }}>{t("common.edit")}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {form ? (
        <div className="space-y-3 rounded-md border border-border p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t("shoes.name")}><Input value={form.name} maxLength={60} onChange={(e) => set("name")(e.target.value)} placeholder={t("shoes.namePlaceholder")} /></Field>
            <Field label={t("shoes.model")}><Input value={form.model} maxLength={60} onChange={(e) => set("model")(e.target.value)} placeholder={t("common.optional").toLowerCase()} /></Field>
            <Field label={t("shoes.kmNow")} hint={t(form.id ? "shoes.kmNowEditHint" : "shoes.kmNowHint")}><Input inputMode="decimal" value={form.km} onChange={(e) => set("km")(e.target.value)} placeholder="0" /></Field>
            <Field label={t("shoes.limitKm")} hint={t("shoes.limitKmHint")}><Input inputMode="decimal" value={form.limitKm} onChange={(e) => set("limitKm")(e.target.value)} placeholder={t("common.optional").toLowerCase()} /></Field>
          </div>
          {!form.id && (
            <div className="space-y-2 rounded-md bg-muted p-3">
              <p className="text-xs text-muted-foreground">{t("shoes.estimateHint")}</p>
              <div className="flex flex-wrap items-end gap-2">
                <Field label={t("shoes.firstUsed")}><Input type="date" max={today} value={form.firstUsed} onChange={(e) => { set("firstUsed")(e.target.value); setEstimate(null); }} /></Field>
                <BusyButton variant="outline" busy={estimateKm.busy} disabled={!form.firstUsed} onClick={() => estimateKm.run(form.firstUsed)}>{t("shoes.estimate")}</BusyButton>
              </div>
              {estimate && estimate.from === form.firstUsed && (
                <p className="text-xs">
                  {estimate.e.runs
                    ? t("shoes.estimateResult", { km: Math.round(estimate.e.km), n: estimate.e.runs, date: fmtDay(estimate.from, { day: "numeric", month: "short", year: "numeric" }) })
                    : t("shoes.estimateNone")}
                  {estimate.e.firstRun && estimate.e.firstRun > estimate.from && <> {t("shoes.estimateShort", { date: fmtDay(estimate.e.firstRun, { day: "numeric", month: "short", year: "numeric" }) })}</>}
                </p>
              )}
              <ErrorText>{estimateKm.error}</ErrorText>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isDefault && !form.retired} disabled={form.retired} onChange={(e) => set("isDefault")(e.target.checked)} /> {t("shoes.default")}</label>
          {form.isDefault && !form.retired && currentDefault && <p className="-mt-1 text-xs text-muted-foreground">{t("shoes.replacesDefault", { name: currentDefault.name })}</p>}
          {form.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.retired} onChange={(e) => set("retired")(e.target.checked)} /> {t("shoes.retiredCheck")}</label>}
          <div className="flex flex-wrap items-center gap-2">
            <BusyButton variant="outline" busy={save.busy} onClick={() => save.run(form)}>{t("common.save")}</BusyButton>
            <Button variant="ghost" onClick={() => { setForm(null); setEstimate(null); }}>{t("common.cancel")}</Button>
            {form.id && <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={() => { if (window.confirm(t("shoes.deleteConfirm", { name: form.name }))) del.run(form.id!); }}>{t("common.delete")}</Button>}
          </div>
        </div>
      ) : (
        <Button variant="outline" onClick={() => setForm(EMPTY)}>{t("shoes.add")}</Button>
      )}
      <ErrorText>{save.error ?? del.error ?? makeDefault.error}</ErrorText>
    </div>
  );
}

/** "Skor" on a run: the pair it was done in, picked from the runner's own pairs. */
export function RunShoe({ activityId, shoe, onChange }: { activityId: string; shoe: { id: string | null; options: { id: string; name: string }[] }; onChange: () => void }) {
  const pick = useAction((shoeId: string | null) => api(`/activities/${encodeURIComponent(activityId)}/shoe`, { method: "PUT", body: { shoeId } }), onChange);
  if (!shoe.options.length) {
    return <p className="text-xs text-muted-foreground"><Link className="underline underline-offset-4" to="/settings#equipment">{t("shoes.addInSettings")}</Link></p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{t("shoes.runLabel")}</span>
      <select
        className="h-8 rounded-md border border-border bg-background px-2 text-sm" aria-label={t("shoes.runLabel")} value={shoe.id ?? ""} disabled={pick.busy}
        onChange={(e) => pick.run(e.target.value || null)}
      >
        <option value="">{t("shoes.runNone")}</option>
        {shoe.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <ErrorText>{pick.error}</ErrorText>
    </div>
  );
}
