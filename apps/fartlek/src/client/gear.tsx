import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, useAction } from "./http";
import { useFmt } from "./prefs";
import { Card, cn, ErrorText } from "./ui";
import { fmtNum } from "@/shared/format";
import { isSingle, type ActivityGear, type GearKind, type GearOnActivity, type GearOption, type GearSport, type GearUnit } from "@/shared/gear";
import { locale, t, tn } from "./i18n";

/*
 * Equipment on a session (docs/decisions/fartlek-equipment.md): chips under its title, next to the date and type, since what it was
 * done with is a fact about it like they are. A chip is a native select underneath, the phone's own picker.
 */

const PATHS: Record<GearKind, string[]> = {
  shoes: ["M3 17.5V9.2c0-.6.5-1 1.1-.9l2.4.5 1.6-2.3c.3-.4.8-.5 1.2-.2l1.8 1.3 1 2.4 5.4 1.6A3.5 3.5 0 0 1 21 14.9v2.6H3Z", "M3 14.5h18M9.5 8.8l-1 1.4M11.5 10l-1 1.4"],
  goggles: ["M3.5 9.500h6c1 0 1.5.7 1.5 1.7 0 2.4-1.4 4.3-3.8 4.300S3 13.8 3 11.500c0-1 0-2 .5-2Z", "M20.5 9.500h-6c-1 0-1.5.7-1.5 1.7 0 2.4 1.4 4.3 3.8 4.300S21 13.8 21 11.500c0-1 0-2-.5-2Z", "M11 11.300h2M3.2 10 1.5 8.500M20.8 10l1.7-1.5"],
  bike: ["M2 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0", "M15 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0", "M14 5a1 1 0 1 0 2 0a1 1 0 1 0-2 0", "M12 17.5V14l-3-3 4-3 2 3h2"],
  other: ["M4 4h7.500l8.5 8.5-7.5 7.500L4 11.500V4Z", "M8 8h.01"],
};
export const GearIcon = ({ kind, className }: { kind: GearKind; className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {PATHS[kind].map((d) => <path key={d} d={d} />)}
  </svg>
);
export const PlusIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
);

/** `412 km`, `31,5 h`, `14 pass`: whole km, as the odd hundred metres say nothing about wear, but tenths for what one session added. */
export function gearAmount(n: number, unit: GearUnit, digits = unit === "h" ? 1 : 0): string {
  return unit === "session" ? tn("gear.amount.session", n) : t(`gear.amount.${unit}`, { n: fmtNum(n, 0, digits, locale) });
}

const chip = "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium pointer-coarse:min-h-9";
const dashed = "border-dashed border-border text-muted-foreground hover:text-foreground";

function PickChip({ label, busy, className, children, options, onPick, takeOff }: {
  label: string; busy: boolean; className: string; children: ReactNode; options: GearOption[]; onPick: (id: string) => void;
  /** The thing the chip shows, for one that can be changed or taken off. */
  takeOff?: GearOption;
}) {
  const text = (o: GearOption) => `${o.name} (${gearAmount(o.amount, o.unit)})`;
  return (
    <label className={cn(chip, "relative cursor-pointer focus-within:ring-2 focus-within:ring-ring", className, busy && "opacity-60")}>
      {children}
      <select className="absolute inset-0 cursor-pointer appearance-none opacity-0" aria-label={label} value={takeOff?.id ?? ""} disabled={busy} onChange={(e) => onPick(e.target.value)}>
        <option value="" disabled={!takeOff}>{takeOff ? t("gear.takeOff") : label}</option>
        {takeOff && <option value={takeOff.id}>{text(takeOff)}</option>}
        {options.map((o) => <option key={o.id} value={o.id}>{text(o)}</option>)}
      </select>
    </label>
  );
}

/** What a session was done with. A bike's parts come along by themselves and have no chip; `GearCounts` names them. */
export function GearChips({ activityId, gear, onChange }: { activityId: string; gear: ActivityGear; onChange: () => void }) {
  const set = useAction((body: { add?: string; remove?: string }) => api(`/activities/${encodeURIComponent(activityId)}/gear`, { method: "PUT", body }), onChange);
  const on = gear.on.filter((g) => !g.via), has = (k: GearKind) => on.some((g) => g.kind === k);
  const free = gear.options.filter((o) => !gear.on.some((g) => g.id === o.id));
  if (!on.length && !free.length) {
    return (
      <Link to="/settings/equipment" title={t("gear.addInSettings")} className={cn(chip, dashed)}>
        {gear.sport === "run" ? <><GearIcon kind="shoes" className="size-3.5" />{t("gear.chipShoes")}</> : <><PlusIcon className="size-3.5" />{t("gear.chip")}</>}
      </Link>
    );
  }
  // A run without shoes asks for them by name; everything else there is to add is behind one chip.
  const shoes = gear.sport === "run" && !has("shoes") ? free.filter((o) => o.kind === "shoes") : [];
  const more = free.filter((o) => !shoes.includes(o) && !(isSingle(o.kind) && has(o.kind)));
  return (
    <>
      {on.map((g) => (
        <PickChip key={g.id} label={t("gear.change", { name: g.name })} busy={set.busy} className="border-border bg-card hover:bg-muted" takeOff={g} options={free.filter((o) => o.kind === g.kind)}
          onPick={(id) => { if (id !== g.id) void set.run(id ? { remove: g.id, add: id } : { remove: g.id }); }}>
          <GearIcon kind={g.kind} className="size-3.5 text-muted-foreground" />
          {g.name}<span className="font-normal text-muted-foreground tabular-nums">{gearAmount(g.amount, g.unit)}</span>
          <svg viewBox="0 0 24 24" className="size-3 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
        </PickChip>
      ))}
      {shoes.length > 0 && <PickChip label={t("gear.pick.shoes")} busy={set.busy} className={dashed} options={shoes} onPick={(id) => void set.run({ add: id })}><GearIcon kind="shoes" className="size-3.5" />{t("gear.pick.shoes")}</PickChip>}
      {more.length > 0 && <PickChip label={t("gear.chipAdd")} busy={set.busy} className={dashed} options={more} onPick={(id) => void set.run({ add: id })}><PlusIcon className="size-3.5" />{t("gear.chip")}</PickChip>}
      <ErrorText>{set.error}</ErrorText>
    </>
  );
}

/** What the number stands for when it isn't the whole session. */
function part(g: GearOnActivity, sport: GearSport): string | null {
  if (g.via) return t("gear.counts.part");
  if (sport !== "swimrun" || g.added == null) return null;
  return g.kind === "shoes" ? t("gear.counts.runLegs") : g.kind === "goggles" ? t("gear.counts.swimLegs") : null;
}

/** "Så räknas passet på utrustningen": folded, and only where the chips don't say it all: not for a run in one pair of shoes, unless it is too old to count. */
export function GearCounts({ gear }: { gear: ActivityGear }) {
  const fmt = useFmt();
  if (gear.on.length < 2 && !gear.on.some((g) => g.before || gear.sport === "swimrun")) return null;
  const added = (g: GearOnActivity) => (g.added == null ? "–" : `+${g.unit === "km" ? fmt.dist(g.added, 1) : gearAmount(g.added, g.unit)}`);
  return (
    <Card>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">{t("gear.counts")}</summary>
        <ul className="mt-2 divide-y divide-border text-sm">
          {gear.on.map((g) => {
            const what = part(g, gear.sport);
            return (
              <li key={g.id} className="py-2.5 last:pb-0">
                <div className="flex justify-between gap-3"><span>{g.name}{what && <span className="text-muted-foreground">, {what}</span>}</span><span className="font-semibold tabular-nums">{added(g)}</span></div>
                {g.added == null && <p className="text-xs text-muted-foreground">{t(g.before ? "gear.counts.before" : "gear.counts.unread")}</p>}
              </li>
            );
          })}
        </ul>
      </details>
    </Card>
  );
}
