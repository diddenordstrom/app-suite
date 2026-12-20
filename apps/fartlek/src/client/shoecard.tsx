import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useFmt, useSettings } from "./prefs";
import { todayIn } from "@/shared/dates";
import { api, useAction, useApi } from "./http";
import { setData } from "./cache";
import { Badge, BusyButton, Button, cn, ErrorText, Field, Input } from "./ui";
import { fmtDay } from "./bits";
import { t } from "./i18n";
import type { ActivityDetail, ShoeRow } from "./types";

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
  // A run's "Skor" chip links to /settings/equipment#equipment: scroll there once the pairs are in, so the cards above have their height.
  const loaded = data != null;
  useEffect(() => { if (loaded && location.hash === "#equipment") document.getElementById("equipment")?.scrollIntoView({ block: "start" }); }, [loaded]);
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
  // One pair at most is the default: turning one on turns the others off (the server does the same), off leaves none.
  const setDefault = useAction(async (s: ShoeRow, on: boolean) => {
    setData<ShoeRow[]>("/shoes", (prev) => (prev ?? []).map((x) => ({ ...x, isDefault: on ? x.id === s.id : x.isDefault && x.id !== s.id })));
    await api(`/shoes/${encodeURIComponent(s.id)}`, { method: "PUT", body: { name: s.name, model: s.model, km: s.km, limitKm: s.limitKm, retired: false, isDefault: on } });
  }, reload);
  const currentDefault = data?.find((s) => s.isDefault && s.id !== form?.id) ?? null;
  const edit = (s: ShoeRow) => setForm({ id: s.id, firstUsed: "", name: s.name, model: s.model ?? "", km: s.km ? String(s.km) : "", limitKm: s.limitKm ? String(s.limitKm) : "", isDefault: s.isDefault, retired: s.retired });

  const formEl = form && (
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
  );

  return (
    <div className="space-y-3" id="shoes">
      <h3 className="text-sm font-semibold">{t("shoes.title")}</h3>
      <p className="text-xs text-muted-foreground">{t("shoes.hint")}</p>
      {data && data.length === 0 && !form && <p className="text-sm text-muted-foreground">{t("shoes.none")}</p>}
      {data && data.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {data.map((s) => form?.id === s.id ? <li key={s.id} className="py-2">{formEl}</li> : (
            <li key={s.id} className="relative flex items-center gap-3 py-2.5">
              {/* A manual pair's whole row opens it; the switch sits above that button so it stays its own target. */}
              {s.source === "manual" && (
                <button type="button" aria-label={t("shoes.editPair", { name: s.name })} onClick={() => { setEstimate(null); edit(s); }}
                  className="absolute -inset-x-2 inset-y-0.5 rounded-md transition hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-ring" />
              )}
              <div className="pointer-events-none relative min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={s.retired ? "text-muted-foreground" : "font-medium"}>{s.name}</span>
                  {s.retired && <Badge tone="neutral">{t("shoes.retired")}</Badge>}
                </div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {[s.model, s.limitKm ? t("shoes.kmOf", { km: Math.round(s.km), limit: s.limitKm }) : t("shoes.km", { km: Math.round(s.km) }),
                    s.source === "manual" ? t("shoes.runs", { n: s.runs }) : t("shoes.synced"),
                    s.lastUsed ? fmtDay(s.lastUsed, { day: "numeric", month: "short" }) : null].filter(Boolean).join(" · ")}
                </div>
              </div>
              {s.source === "manual" && (
                <>
                  {!s.retired && <div className="relative"><DefaultSwitch on={s.isDefault} name={s.name} busy={setDefault.busy} onChange={(on) => setDefault.run(s, on)} /></div>}
                  <svg viewBox="0 0 24 24" className="pointer-events-none relative size-4 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {form && !form.id && formEl}
      {!form && <Button variant="outline" onClick={() => setForm(EMPTY)}>{t("shoes.add")}</Button>}
      <ErrorText>{save.error ?? del.error ?? setDefault.error}</ErrorText>
    </div>
  );
}

/** The default toggle on a pair's row: on means new runs get this pair. */
function DefaultSwitch({ on, name, busy, onChange }: { on: boolean; name: string; busy: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={t("shoes.defaultFor", { name })} title={t("shoes.default")} disabled={busy}
      onClick={() => onChange(!on)}
      className={cn("inline-flex h-7 items-center gap-2 rounded-full px-2 text-xs font-medium transition hover:bg-accent",
        on ? "text-foreground" : "text-muted-foreground")}
    >
      <span aria-hidden className={cn("relative h-4 w-7 rounded-full transition", on ? "bg-primary" : "bg-muted ring-1 ring-inset ring-border")}>
        <span className={cn("absolute top-0.5 size-3 rounded-full bg-card shadow-control transition-all", on ? "left-[14px]" : "left-0.5")} />
      </span>
      {t("shoes.defaultBadge")}
    </button>
  );
}

/** A shoe in outline, for the pair chip on a run. */
function ShoeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 17.5V9.2c0-.6.5-1 1.1-.9l2.4.5 1.6-2.3c.3-.4.8-.5 1.2-.2l1.8 1.3 1 2.4 5.4 1.6A3.5 3.5 0 0 1 21 14.9v2.6H3Z" />
      <path d="M3 14.5h18M9.5 8.8l-1 1.4M11.5 10l-1 1.4" />
    </svg>
  );
}

const chip = "inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium";

/**
 * "Skor" on a run: a chip under the title, next to the date and type, since the pair is a fact about the run like they are.
 * The chip is a native select underneath (the phone's own picker), showing the pair and its km; without a pair it asks
 * for one, and with no pairs at all it is a quiet link to the settings.
 */
export function RunShoe({ activityId, shoe, onChange }: { activityId: string; shoe: ActivityDetail["shoe"]; onChange: () => void }) {
  const fmt = useFmt();
  const pick = useAction((shoeId: string | null) => api(`/activities/${encodeURIComponent(activityId)}/shoe`, { method: "PUT", body: { shoeId } }), onChange);
  if (!shoe.options.length) {
    return (
      <Link to="/settings/equipment#equipment" title={t("shoes.addInSettings")} className={cn(chip, "border-dashed border-border text-muted-foreground hover:text-foreground")}>
        <ShoeIcon className="size-3.5" />{t("shoes.runAdd")}
      </Link>
    );
  }
  const current = shoe.options.find((o) => o.id === shoe.id) ?? null;
  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <label
        className={cn(chip, "relative cursor-pointer focus-within:ring-2 focus-within:ring-ring",
          current ? "border-border bg-card hover:bg-muted" : "border-dashed border-border text-muted-foreground hover:text-foreground",
          pick.busy && "opacity-60")}
      >
        <ShoeIcon className="size-3.5 text-muted-foreground" />
        {current ? <>{current.name}<span className="font-normal text-muted-foreground tabular-nums">{fmt.dist(current.km, 0)}</span></> : t("shoes.runPick")}
        <svg viewBox="0 0 24 24" className="size-3 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
        <select
          className="absolute inset-0 cursor-pointer appearance-none opacity-0" aria-label={t("shoes.runLabel")} value={shoe.id ?? ""} disabled={pick.busy}
          onChange={(e) => pick.run(e.target.value || null)}
        >
          <option value="">{t("shoes.runNone")}</option>
          {shoe.options.map((o) => <option key={o.id} value={o.id}>{o.name} ({fmt.dist(o.km, 0)})</option>)}
        </select>
      </label>
      <ErrorText>{pick.error}</ErrorText>
    </div>
  );
}
