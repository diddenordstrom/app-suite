/** The choices for a print; the same ones on a wide screen's panels and under a phone's tabs. */
import type { Motif, Route, RouteId } from "@/shared/places";
import { LONGEST, SIZES, type SizeId, type Words } from "@/shared/print";
import type { Walk } from "@/shared/scene";
import { missing, type Glyphs } from "@/shared/text";
import { factsOf, sizeName } from "../format";
import { t } from "../i18n";
import { cn } from "../ui";

export function Tray<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-[1.35rem] bg-muted p-1">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className={cn("min-h-11 rounded-[1.1rem] px-1.5 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring", o.id === value ? "bg-foreground font-semibold text-background" : "hover:bg-foreground/8")}>{o.label}</button>
      ))}
    </div>
  );
}

export const MotifPart = ({ value, onChange }: { value: Motif; onChange: (m: Motif) => void }) =>
  <Tray label={t("tab.motif")} value={value} onChange={onChange} options={[{ id: "map", label: t("motif.map") }, { id: "lines", label: t("motif.lines") }]} />;

export const SizePart = ({ value, onChange }: { value: SizeId; onChange: (s: SizeId) => void }) =>
  <Tray label={t("size.title")} value={value} onChange={onChange} options={SIZES.map((s) => ({ id: s.id, label: sizeName(s) }))} />;

export function ProfilePart({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-1 text-left font-semibold focus-visible:outline-2 focus-visible:outline-ring">
      {t("profile")}
      <span className={cn("w-12 shrink-0 rounded-full p-[3px] transition-colors", on ? "bg-primary" : "bg-[#72807c]")}><span className={cn("block size-[22px] rounded-full bg-white transition-transform motion-reduce:transition-none", on && "translate-x-5")} /></span>
    </button>
  );
}

/** The climb as a small line, so that two ways up can be told apart at a glance. */
function Side({ walk }: { walk?: Walk }) {
  if (!walk) return <span className="h-7 w-20 shrink-0" />;
  const low = Math.min(...walk.z), high = Math.max(...walk.z), total = walk.at[walk.at.length - 1];
  return <svg viewBox="0 0 100 34" className="h-7 w-20 shrink-0 text-trail" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={walk.z.map((z, i) => `${i ? "L" : "M"}${(2 + (walk.at[i] / total) * 96).toFixed(1)} ${(31 - ((z - low) / (high - low)) * 28).toFixed(1)}`).join("")} /></svg>;
}

export function RoutePart({ routes, chosen, sides, onChoose }: { routes: readonly Route[]; chosen: Route; sides: Partial<Record<RouteId, Walk>>; onChoose: (r: Route) => void }) {
  const only = routes.length === 1;
  return (
    <div className="flex flex-col gap-2">
      {routes.map((r) => {
        const inside = <>
          <span className="flex items-center justify-between gap-3"><span className="text-[1.06rem] font-bold">{t(`route.${r.id}`)}</span><Side walk={sides[r.id]} /></span>
          <span className="block text-[0.95rem]">{factsOf(r)}</span>
          <span className="block text-[0.95rem] leading-snug text-muted-foreground">{t(`route.${r.id}.note`)}</span>
        </>;
        return only ? <div key={r.id} className="px-1.5 pb-1">{inside}</div>
          : <button key={r.id} type="button" aria-pressed={r === chosen} onClick={() => onChoose(r)} className={cn("block w-full rounded-[1.25rem] px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", r === chosen ? "shadow-[inset_0_0_0_2.5px_var(--foreground)]" : "bg-muted hover:brightness-97")}>{inside}</button>;
      })}
    </div>
  );
}

const FIELDS = ["title", "under", "own", "foot"] as const;
export function TextPart({ id, words, onWord, glyphs }: { id: string; words: Words; onWord: (k: keyof Words, v: string) => void; glyphs: Glyphs | null }) {
  const lost = glyphs ? missing(glyphs, FIELDS.map((k) => words[k]).join("")) : [];
  return (
    <div data-words className="grid grid-cols-2 gap-2.5 lg:grid-cols-1 lg:px-1.5 lg:pb-1.5">
      {FIELDS.map((k) => (
        <div key={k} className="min-w-0">
          <label htmlFor={`${id}-${k}`} className="mb-1 block text-[0.95rem] font-semibold">{t(`text.${k}`)}</label>
          <input id={`${id}-${k}`} value={words[k]} maxLength={LONGEST[k]} autoComplete="off" spellCheck={false} placeholder={k === "own" ? t("text.ownHint") : undefined} onChange={(e) => onWord(k, e.target.value)} className="h-11.5 w-full rounded-[0.9rem] border-[1.5px] border-[#72807c] bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus:border-signature focus:shadow-[0_0_0_1px_var(--signature)]" />
        </div>
      ))}
      {lost.length > 0 && <p role="status" className="col-span-full text-[0.95rem] leading-snug">{t("text.missing", { letters: lost.join(" ") })}</p>}
    </div>
  );
}
