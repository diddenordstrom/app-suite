import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, useAction, useApi } from "../http";
import { useSettings } from "../prefs";
import { Badge, BusyButton, Button, Card, cn, ErrorText, Field, FieldGroup, Input } from "../ui";
import { PageTitle } from "../pagetitle";
import { fmtDay } from "../bits";
import { gearAmount, GearIcon, PlusIcon } from "../gear";
import { locale, t } from "../i18n";
import { todayIn } from "@/shared/dates";
import { fmtNum } from "@/shared/format";
import { GEAR_KINDS, GEAR_UNITS, gearSportsOn, isSingle, KIND_SPORTS, KIND_UNIT, kindsOn, type GearKind, type GearRow, type GearSport, type GearUnit } from "@/shared/gear";

/*
 * Inställningar → Utrustning (docs/decisions/fartlek-equipment.md): the list, and one form for a thing, new (`?add=<kind>`, a part with
 * `&on=<bike>`) or not (`?edit=<id>`). Each is a step of its own in the history, so the phone's back leads to the list.
 */

const PATH = "/settings/equipment";
const editPath = (id: string) => `${PATH}?edit=${encodeURIComponent(id)}`;
const long = { day: "numeric", month: "short", year: "numeric" } as const;
const sportList = (s: readonly GearSport[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(s.map((x) => t(`gear.sport.${x}`).toLocaleLowerCase(locale)));

export function EquipmentPage() {
  const [params] = useSearchParams();
  const { data, error, reload } = useApi<GearRow[]>("/gear");
  const { settings } = useSettings();
  const add = GEAR_KINDS.find((k) => k === params.get("add")), edit = params.get("edit");
  if (!data) return <div className="mx-auto max-w-3xl space-y-4"><PageTitle back={{ to: "/settings", label: t("settings.title") }} title={t("equip.title")} /><ErrorText>{error}</ErrorText></div>;
  const row = edit ? data.find((g) => g.id === edit && g.source === "manual") : undefined;
  if (add || row) {
    const bike = data.find((g) => g.id === params.get("on") && g.kind === "bike");
    return <GearForm key={row?.id ?? `${add}:${bike?.id}`} row={row} kind={row?.kind ?? add!} host={bike?.id ?? null} all={data} kinds={kindsOn(settings.sports)} sports={gearSportsOn(settings.sports)} reload={reload} />;
  }
  return <GearList all={data} />;
}

const Chevron = () => (
  <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
);

const amountText = (g: GearRow) => (g.limit ? t("gear.amountOf", { n: fmtNum(g.amount, 0, g.unit === "h" ? 1 : 0, locale), limit: gearAmount(g.limit, g.unit) }) : gearAmount(g.amount, g.unit));

/** A thing's line: the whole row opens it. A pair from a sync can't be changed here. */
function GearItem({ g }: { g: GearRow }) {
  const manual = g.source === "manual";
  const meta = [g.model, amountText(g), manual ? g.unit !== "session" && gearAmount(g.sessions, "session") : t("gear.synced"), g.lastUsed && fmtDay(g.lastUsed, { day: "numeric", month: "short" })].filter(Boolean).join(" · ");
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2"><span className={g.retired ? "text-muted-foreground" : "font-medium"}>{g.name}</span>{g.retired && <Badge tone="neutral">{t("gear.retired")}</Badge>}</span>
        <span className="block text-[13px] text-muted-foreground tabular-nums">{meta}</span>
        {g.defaultFor.length > 0 && <span className="block text-[13px] text-accent-foreground">{t("gear.defaultFor", { sports: sportList(g.defaultFor) })}</span>}
      </span>
      {manual && <Chevron />}
    </>
  );
  const cls = "flex min-h-11 items-center gap-3 py-2.5";
  return manual ? <Link to={editPath(g.id)} className={cn(cls, "-mx-2 rounded-md px-2 transition hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-ring")}>{body}</Link> : <div className={cls}>{body}</div>;
}

function PartItem({ g }: { g: GearRow }) {
  return (
    <li>
      <Link to={editPath(g.id)} className="-mx-2 flex min-h-11 items-center gap-3 rounded-md px-2 text-[15px] transition hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-ring">
        <span className={cn("min-w-0 flex-1", g.retired && "text-muted-foreground")}>{g.name}</span>
        <span className="text-[13px] text-muted-foreground tabular-nums">{amountText(g)}</span><Chevron />
      </Link>
    </li>
  );
}

/** The ones out of use, folded: a bike collects worn chains over the years. */
function Retired({ n, children }: { n: number; children: ReactNode }) {
  if (!n) return null;
  return <details className="text-sm"><summary className="flex min-h-11 cursor-pointer items-center text-[13px] text-muted-foreground">{t("gear.retiredList", { n })}</summary><ul>{children}</ul></details>;
}

function GearList({ all }: { all: GearRow[] }) {
  const navigate = useNavigate();
  const partsOf = (bike: GearRow) => {
    const own = all.filter((g) => g.hostId === bike.id), gone = own.filter((g) => g.retired);
    return (
      <div role="group" aria-label={t("gear.partsOf", { name: bike.name })} className="mb-2 ml-1.5 border-l border-border pl-4">
        <ul>{own.filter((g) => !g.retired).map((g) => <PartItem key={g.id} g={g} />)}</ul>
        <Retired n={gone.length}>{gone.map((g) => <PartItem key={g.id} g={g} />)}</Retired>
        {!bike.retired && (
          <Link to={`${PATH}?add=other&on=${encodeURIComponent(bike.id)}`} aria-label={t("gear.addPartTo", { name: bike.name })} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <PlusIcon className="size-4" />{t("gear.addPart")}
          </Link>
        )}
      </div>
    );
  };
  const line = (g: GearRow) => <li key={g.id}><GearItem g={g} />{g.kind === "bike" && partsOf(g)}</li>;
  return (
    <div className="mx-auto max-w-3xl space-y-4" id="equipment">
      <PageTitle back={{ to: "/settings", label: t("settings.title") }} title={t("equip.title")} />
      <p className="text-sm text-muted-foreground">{t(all.length ? "gear.intro" : "gear.none")}</p>
      {GEAR_KINDS.map((k) => {
        const own = all.filter((g) => g.kind === k && !g.hostId), gone = own.filter((g) => g.retired);
        if (!own.length) return null;
        return (
          <Card key={k}>
            <h2 className="flex items-center gap-2.5 text-lg leading-6 font-bold"><GearIcon kind={k} className="size-[22px] text-primary" />{t(`gear.group.${k}`)}</h2>
            <p className="mt-1 mb-2 text-[13px] leading-[18px] text-muted-foreground">{t(`gear.why.${k}`)}</p>
            <ul className="divide-y divide-border border-t border-border">{own.filter((g) => !g.retired).map(line)}</ul>
            <Retired n={gone.length}>{gone.map(line)}</Retired>
          </Card>
        );
      })}
      <Button className="h-13 w-full rounded-full text-base" onClick={() => void navigate(`${PATH}?add=shoes`)}><PlusIcon className="size-5" />{t("gear.add")}</Button>
    </div>
  );
}

function Chips<T extends string>({ label, hint, options, on, name, onPick }: { label: string; hint?: ReactNode; options: readonly T[]; on: (v: T) => boolean; name: (v: T) => string; onPick: (v: T) => void }) {
  return (
    <FieldGroup label={label} hint={hint}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2 py-1">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={on(o)} onClick={() => onPick(o)}
            className={cn("min-h-11 rounded-full border px-4 text-[15px] transition focus-visible:outline-2 focus-visible:outline-ring", on(o) ? "border-primary bg-accent font-semibold text-accent-foreground" : "border-border bg-card hover:bg-accent/60")}>
            {name(o)}
          </button>
        ))}
      </div>
    </FieldGroup>
  );
}

const number = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
const typed = (n: number | null) => (n ? String(n).replace(".", locale.startsWith("sv") ? "," : ".") : "");
interface Estimate { amount: number; sessions: number; first: string | null }

function GearForm({ row, kind: startKind, host, all, kinds, sports, reload }: { row?: GearRow; kind: GearKind; host: string | null; all: GearRow[]; kinds: GearKind[]; sports: GearSport[]; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const today = todayIn(settings.timezone);
  // The list is the same page to the router, which leaves the scroll where it was.
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const [f, setF] = useState(() => ({
    kind: startKind, name: row?.name ?? "", model: row?.model ?? "", amount: typed(row?.amount ?? null), limit: typed(row?.limit ?? null),
    unit: (row?.unit ?? (host ? "km" : "session")) as GearUnit, hostId: row ? row.hostId : host, defaultFor: row?.defaultFor ?? [], retired: row?.retired ?? false, from: "",
  }));
  const [estimate, setEstimate] = useState<{ from: string; e: Estimate } | null>(null);
  const set = (v: Partial<typeof f>) => setF((x) => ({ ...x, ...v }));
  const done = async () => { await reload(); void navigate(PATH, { replace: true }); };
  const save = useAction(async () => {
    const amount = number(f.amount) ?? 0, limit = number(f.limit);
    if (!f.name.trim()) throw new Error(t("gear.nameNeeded"));
    if (!(amount >= 0) || (limit != null && !(limit > 0))) throw new Error(t("gear.invalid"));
    const body = { kind: f.kind, unit, name: f.name.trim(), model: f.model.trim() || null, amount, limit, defaultFor: f.hostId ? [] : f.defaultFor, hostId: f.kind === "other" ? f.hostId : null, retired: f.retired };
    await (row ? api(`/gear/${encodeURIComponent(row.id)}`, { method: "PUT", body }) : api("/gear", { body }));
  }, done);
  const del = useAction(() => api(`/gear/${encodeURIComponent(row!.id)}`, { method: "DELETE" }), done);
  const replace = useAction(() => api(`/gear/${encodeURIComponent(row!.id)}/replace`, { method: "POST" }), done);
  const guess = useAction(async (kind: GearKind, from: string) => {
    const e = await api<Estimate>(`/gear/estimate?kind=${kind}&from=${encodeURIComponent(from)}`);
    setEstimate({ from, e });
    if (e.amount) set({ amount: typed(e.amount) });
  });

  const { kind } = f, unit = KIND_UNIT[kind] ?? f.unit, short = t(`gear.short.${unit}`);
  const bikes = kind === "other" ? all.filter((g) => g.kind === "bike" && (!g.retired || g.id === f.hostId)) : [];
  const bike = bikes.find((b) => b.id === f.hostId) ?? null;
  // A sport turned off since stays in the list while it is picked, so saving doesn't drop it unseen.
  const mine = KIND_SPORTS[kind].filter((s) => sports.includes(s) || f.defaultFor.includes(s));
  const loser = !isSingle(kind) || f.retired ? [] : all.filter((g) => g.kind === kind && g.id !== row?.id).map((g) => ({ name: g.name, sports: g.defaultFor.filter((s) => f.defaultFor.includes(s)) })).filter((g) => g.sports.length);
  const why = kind === "other" ? t(`gear.why.unit.${unit}`)
    : [t(`gear.why.${kind}`), kind !== "bike" && sports.includes("swimrun") ? t(`gear.why.swimrun.${kind}`) : null].filter(Boolean).join(" ");
  const busy = save.busy || del.busy || replace.busy;
  const title = row ? t("gear.edit") : bike ? t("gear.addPartTo", { name: bike.name }) : t("gear.add");

  return (
    <form className="mx-auto max-w-xl space-y-4" onSubmit={(e) => { e.preventDefault(); if (!busy) void save.run(); }}>
      <PageTitleHere title={title} />
      <Card className="space-y-5">
        {!row && !host && <Chips label={t("gear.kind")} options={kinds} on={(k) => k === kind} name={(k) => t(`gear.kind.${k}`)} onPick={(k) => { if (k !== kind) { set({ kind: k, defaultFor: [], hostId: null, amount: "", limit: "", from: "" }); setEstimate(null); } }} />}
        <Field label={t("gear.name")} hint={kind === "other" ? t(bikes.length ? "gear.nameHintBike" : "gear.nameHint") : undefined}>
          <Input className="h-11 text-base" value={f.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder={t(`gear.namePh.${kind}`)} />
        </Field>
        <Field label={t("gear.model")}><Input className="h-11 text-base" value={f.model} maxLength={60} onChange={(e) => set({ model: e.target.value })} placeholder={t("common.optional").toLowerCase()} /></Field>
        {bikes.length > 0 && (
          <Chips label={t("gear.host")} options={["", ...bikes.map((b) => b.id)]} on={(id) => id === (f.hostId ?? "")} name={(id) => bikes.find((b) => b.id === id)?.name ?? t("gear.host.none")}
            onPick={(id) => set({ hostId: id || null, ...(id && !row ? { unit: "km" } : {}) })}
            hint={!bike ? t("gear.hostHint") : t(row && row.hostId !== bike.id ? "gear.hostMove" : "gear.hostOn", { name: bike.name })} />
        )}
        {kind === "other" && !row && <Chips label={t("gear.unit")} options={GEAR_UNITS} on={(u) => u === unit} name={(u) => t(`gear.unit.${u}`)} onPick={(u) => set({ unit: u })} />}
        <p className="rounded-inset bg-muted px-3 py-2.5 text-[13px] leading-[18px]">{why}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("gear.now", { unit: short })} hint={t(row ? "gear.nowEditHint" : "gear.nowHint")}><Input className="h-11 text-base" inputMode="decimal" value={f.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="0" /></Field>
          <Field label={t("gear.limit", { unit: short })} hint={t(`gear.limitHint.${kind}`)}><Input className="h-11 text-base" inputMode="decimal" value={f.limit} onChange={(e) => set({ limit: e.target.value })} placeholder={t("common.optional").toLowerCase()} /></Field>
        </div>
        {!row && kind !== "other" && (
          <div className="space-y-2">
            <p className="text-[13px] text-muted-foreground">{t("gear.estimateHint")}</p>
            <div className="flex flex-wrap items-end gap-2">
              <Field label={t("gear.firstUsed")}><Input className="h-11 text-base" type="date" max={today} value={f.from} onChange={(e) => { set({ from: e.target.value }); setEstimate(null); }} /></Field>
              <BusyButton type="button" variant="outline" className="h-11" busy={guess.busy} disabled={!f.from} onClick={() => void guess.run(kind, f.from)}>{t("gear.estimate")}</BusyButton>
            </div>
            {estimate && (
              <p className="text-[13px]" role="status">
                {estimate.e.sessions ? t("gear.estimateResult", { amount: gearAmount(estimate.e.amount, unit), n: estimate.e.sessions, date: fmtDay(estimate.from, long) }) : t("gear.estimateNone")}
                {estimate.e.first && estimate.e.first > estimate.from && <> {t("gear.estimateShort", { date: fmtDay(estimate.e.first, long) })}</>}
              </p>
            )}
            <ErrorText>{guess.error}</ErrorText>
          </div>
        )}
        {!bike && !f.retired && (
          <Chips label={t("gear.default")} options={mine} on={(s) => f.defaultFor.includes(s)} name={(s) => t(`gear.sport.${s}`)}
            onPick={(s) => set({ defaultFor: f.defaultFor.includes(s) ? f.defaultFor.filter((x) => x !== s) : [...f.defaultFor, s] })}
            hint={<>{t(f.defaultFor.length ? "gear.defaultHint" : "gear.defaultNone")}{loser.map((g) => <span key={g.name} className="block">{t("gear.defaultTakes", { name: g.name, sports: sportList(g.sports) })}</span>)}</>} />
        )}
        {row && <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5 accent-primary" checked={f.retired} onChange={(e) => set({ retired: e.target.checked })} />{t("gear.retiredCheck")}</label>}
        {row?.hostId && !row.retired && (
          <div className="space-y-1 border-t border-border pt-4">
            <BusyButton type="button" variant="outline" className="h-11" busy={replace.busy} disabled={busy} onClick={() => void replace.run()}>{t("gear.replace")}</BusyButton>
            <p className="text-[13px] text-muted-foreground">{t("gear.replaceHint", { name: row.name })}</p>
          </div>
        )}
      </Card>
      <ErrorText>{save.error ?? del.error ?? replace.error}</ErrorText>
      <BusyButton type="submit" className="h-13 w-full rounded-full text-base" busy={save.busy} disabled={busy}>{t("common.save")}</BusyButton>
      <div className="flex justify-center gap-2">
        <Button type="button" variant="ghost" className="h-11" onClick={() => void navigate(PATH, { replace: true })}>{t("common.cancel")}</Button>
        {row && <Button type="button" variant="ghost" className="h-11 text-muted-foreground" disabled={busy} onClick={() => { if (window.confirm(t(row.kind === "bike" && all.some((g) => g.hostId === row.id) ? "gear.deleteBikeConfirm" : "gear.deleteConfirm", { name: row.name }))) void del.run(); }}>{t("common.delete")}</Button>}
      </div>
    </form>
  );
}

/** The form's title. `PageTitle`'s arrow leads to the last other page, and the list is this same page. */
function PageTitleHere({ title }: { title: string }) {
  return (
    <header className="-ml-2.5 flex items-center gap-1">
      <Link to={PATH} replace aria-label={t("tri.back", { page: t("equip.title") })} className="press grid size-11 shrink-0 place-items-center rounded-full text-primary hover:bg-accent">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
      </Link>
      <h1 className="min-w-0 break-words font-display text-[26px] leading-8">{title}</h1>
    </header>
  );
}
