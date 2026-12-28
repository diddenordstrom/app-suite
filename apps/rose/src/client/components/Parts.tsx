/** The choices for a print; the same ones on a wide screen's panels and under a phone's tabs. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Mark } from "@/shared/draw";
import { FORMATS, type Format } from "@/shared/files";
import type { Motif } from "@/shared/paint";
import { arranged, coloursIn, isOurs, ownPalette, PALETTES, paletteOf, TRAILS, type Palette, type Way } from "@/shared/palettes";
import type { Track } from "../studio";
import { PHONE } from "@/shared/phone";
import { LONGEST, SIZES, tooSmall, type SizeId, type Words } from "@/shared/print";
import type { Walk } from "@/shared/scene";
import { missing, type Glyphs } from "@/shared/text";
import { sizeName } from "../format";
import { locale, t } from "../i18n";
import { cn } from "../ui";
import { Dabs } from "./Dabs";
import { LockIcon, PlusIcon, UndoIcon, UnlockIcon } from "./icons";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const note = "px-1 text-[0.95rem] leading-snug text-muted-foreground";

export function Tray<T extends string>({ label, value, options, onChange, tight = false }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void; tight?: boolean }) {
  return (
    <div role="group" aria-label={label} className={cn("grid grid-flow-col rounded-[1.3rem_1.6rem_1.4rem_1.7rem] bg-muted p-1", tight ? "auto-cols-auto" : "auto-cols-fr")}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className={cn("min-h-11 rounded-[1.1rem_1.35rem_1.2rem_1.4rem] px-2 whitespace-nowrap", tight && "max-[359px]:px-1 max-[359px]:text-[0.85rem]", ring, o.id === value ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-foreground/6")}>{o.label}</button>
      ))}
    </div>
  );
}

export const MotifPart = ({ value, onChange }: { value: Motif; onChange: (m: Motif) => void }) => <>
  <Tray label={t("tab.motif")} value={value} onChange={onChange} options={[{ id: "height", label: t("motif.height") }, { id: "splatter", label: t("motif.splatter") }]} />
  <p className={cn(note, "max-lg:hidden")}>{t(`motif.${value}.note`)}</p>
</>;

/** The one we picked, or one of its own with a number. A lock keeps a finger from painting over one that has been found. */
export function VersionPart({ note: said, number, locked, before, onNumber, onNew, onBack, onLock }: { note: string; number: number | null; locked: boolean; before: boolean; onNumber: (own: boolean) => void; onNew: () => void; onBack: () => void; onLock: () => void }) {
  const small = cn("inline-flex size-11 shrink-0 items-center justify-center rim disabled:opacity-40", ring);
  return <>
    <Tray label={t("version")} value={number === null ? "standard" : "own"} onChange={(v) => { if ((v === "own") !== (number !== null)) onNumber(v === "own"); }} options={[{ id: "standard", label: t("version.standard") }, { id: "own", label: t("version.own") }]} />
    {number === null ? <p className={note}>{said}</p> : (
      <div className="flex items-center gap-2">
        <span role="status" className="min-w-0 flex-1 pl-1 font-display text-[1.35rem] leading-none font-medium whitespace-nowrap">{t("version.number", { number })}</span>
        <button type="button" disabled={locked || !before} onClick={onBack} aria-label={t("version.back")} title={t("version.back")} className={small}><UndoIcon /></button>
        <button type="button" aria-pressed={locked} onClick={onLock} aria-label={locked ? t("version.unlock") : t("version.lock")} title={locked ? t("version.unlock") : t("version.lock")} className={cn(small, locked && "border-primary bg-primary text-primary-foreground hover:bg-primary")}>{locked ? <LockIcon /> : <UnlockIcon />}</button>
        <button type="button" disabled={locked} onClick={onNew} className={cn("rim min-h-11 px-4 font-semibold whitespace-nowrap disabled:opacity-40", ring)}>{t("version.new")}</button>
      </div>
    )}
  </>;
}

const KEPT = "rose:palette:1";
/** The palette of one's own that was made last, on this device. */
export const keptPalette = () => { try { return ownPalette(localStorage.getItem(KEPT)); } catch { return null; } };
const keep = (id: string) => { try { localStorage.setItem(KEPT, id); } catch { /* no storage: it is in the address */ } };

const SPOTS = ["1", "2", "3", "4", "trail"] as const;
/** The five colours of a palette of one's own, to change one by one or paste all at once. */
function OwnColours({ id, onChange }: { id: string; onChange: (id: string) => void }) {
  // A finger on a colour wheel says many colours a second; only where it stays goes to the print.
  const [now, setNow] = useState(id), [pasted, setPasted] = useState(""), soon = useRef(0), colours = now.split("-").map((c) => `#${c}`), found = coloursIn(pasted);
  useEffect(() => setNow(id), [id]);
  useEffect(() => () => clearTimeout(soon.current), []);
  const put = (next: string) => { setNow(next); clearTimeout(soon.current); soon.current = window.setTimeout(() => onChange(next), 200); };
  const paste = (text: string) => { setPasted(text); const next = arranged(coloursIn(text)); if (next) put(next); };
  return (
    <div className="flex flex-col gap-2.5">
      <div role="group" aria-label={t("palette.own")} className="grid grid-cols-5 gap-1.5">
        {SPOTS.map((k, i) => (
          <label key={k} className="flex min-w-0 flex-col items-center gap-1 text-[0.85rem] leading-tight">
            <input type="color" value={colours[i]} onChange={(e) => put(colours.map((c, n) => (n === i ? e.target.value : c).slice(1)).join("-"))} className={cn("swatch h-11 w-full cursor-pointer rounded-[1rem_1.3rem_1.1rem_1.4rem]", ring)} />
            <span className="truncate">{t(`palette.own.${k}`)}</span>
          </label>
        ))}
      </div>
      <label className="px-1 text-[0.95rem]"><span className="mb-1 block font-semibold">{t("palette.paste")}</span>
        <input value={pasted} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="#e2d5c9, #9c8482, #4d3d40" onChange={(e) => paste(e.target.value)} className="h-11 w-full rounded-[1rem_1.2rem_1rem_1.3rem] border-[1.5px] border-edge bg-card px-3.5 text-base outline-none placeholder:text-muted-foreground focus:border-ring focus:shadow-[0_0_0_1px_var(--ring)]" />
      </label>
      <p role="status" className={note}>{!pasted.trim() ? t("palette.paste.note") : found.length < 2 ? t("palette.paste.few") : t("palette.paste.found", { count: found.length })}</p>
    </div>
  );
}

export function PalettePart({ value, onChange }: { value: string; onChange: (p: string) => void }) {
  const own = !isOurs(value), mine = own ? paletteOf(value) : keptPalette(), change = (id: string) => { keep(id); onChange(id); };
  // One of one's own begins with the colours that are there.
  const start = () => { const { paints, trail } = paletteOf(value); return [...paints, trail].map((c) => c.slice(1)).join("-"); };
  return <>
    <div role="group" aria-label={t("palette")} className="grid grid-cols-[0.95fr_1.1fr_1.05fr_0.8fr_1.1fr_1.4fr] gap-0.5">
      {PALETTES.map((p) => (
        <button key={p.id} type="button" aria-pressed={p.id === value} title={t(`palette.${p.id}.note`)} onClick={() => onChange(p.id)} className={cn("flex min-h-11 flex-col items-center gap-1.5 rounded-[1.2rem_1.5rem_1.3rem_1.6rem] px-0.5 pt-2.5 pb-2 text-[0.82rem] leading-none tracking-tight", ring, p.id === value ? "bg-muted font-semibold shadow-[inset_0_0_0_2px_var(--primary)]" : "hover:bg-muted")}>
          <Dabs palette={p} className="h-8 w-11 max-w-full" />{t(`palette.${p.id}`)}
        </button>
      ))}
    </div>
    <button type="button" aria-pressed={own} onClick={() => { if (!own) change(mine?.id ?? start()); }} className={cn("flex min-h-11 items-center gap-2.5 rounded-[1.2rem_1.5rem_1.3rem_1.6rem] px-3 py-1.5 text-left", ring, own ? "bg-muted font-semibold shadow-[inset_0_0_0_2px_var(--primary)]" : "hover:bg-muted")}>
      {mine ? <Dabs palette={mine} className="h-7 w-10 shrink-0" /> : <PlusIcon className="mx-2 size-6 shrink-0" />}{t(mine ? "palette.own" : "palette.own.make")}
    </button>
    {own && <OwnColours id={value} onChange={change} />}
  </>;
}

/** The colour of the route, or of what else stands out. */
export function TrailPart({ label, colour, palette, onColour }: { label: string; colour: string | null; palette: Palette; onColour: (id: string | null) => void }) {
  const colours = [{ id: null, hex: palette.trail, label: t("trail.own") }, ...TRAILS.filter((c) => c.hex !== palette.trail).map((c) => ({ id: c.id as string, hex: c.hex as string, label: t(`trail.${c.id}`) }))];
  // A colour that is the palette's own already stands first.
  const chosen = colours.find((c) => c.id === colour) ?? colours[0];
  return (
      <div role="group" aria-label={label} className="flex items-center">
        {colours.map((c) => (
          <button key={c.id ?? "own"} type="button" aria-pressed={c === chosen} aria-label={c.label} title={c.label} onClick={() => onColour(c.id)} className={cn("inline-flex h-11 w-9.5 shrink-0 items-center justify-center rounded-full", ring)}>
            <span style={{ background: c.hex }} className={cn("block size-6 rounded-[46%_54%_52%_48%/55%_47%_53%_45%] transition-shadow", c === chosen ? "shadow-[0_0_0_3px_var(--card),0_0_0_5px_var(--foreground)]" : "shadow-[0_0_0_1px_var(--border)]")} />
          </button>
        ))}
        <span className="min-w-0 truncate pl-1 text-[0.95rem] text-muted-foreground">{chosen.label}</span>
      </div>
  );
}
export const WayPart = ({ way, onWay, ...rest }: { way: Way; colour: string | null; palette: Palette; onWay: (w: Way) => void; onColour: (id: string | null) => void }) => <>
  <Tray label={t("way")} value={way} onChange={onWay} options={(["line", "dashed", "none"] as const).map((id) => ({ id, label: t(`way.${id}`) }))} />
  {way !== "none" && <TrailPart label={t("trail")} {...rest} />}
</>;

export type SizeChoice = SizeId | typeof PHONE.id;
export const SizePart = ({ value, onChange }: { value: SizeChoice; onChange: (s: SizeChoice) => void }) =>
  <Tray<SizeChoice> tight label={t("size.title")} value={value} onChange={onChange} options={[...SIZES.map((s) => ({ id: s.id, label: sizeName(s) })), { id: PHONE.id, label: t("size.phone") }]} />;

/** For the light or the dark mode of a phone. */
export const ModePart = ({ night, onChange }: { night: boolean; onChange: (night: boolean) => void }) =>
  <Tray label={t("mode")} value={night ? "dark" : "light"} onChange={(v) => onChange(v === "dark")} options={[{ id: "light", label: t("mode.light") }, { id: "dark", label: t("mode.dark") }]} />;

/** What to say when the words of a print would be too small to read, with the size to go up to. */
export function SizeNote({ marks, size, onChange }: { marks: readonly Mark[]; size: { id: SizeId }; onChange: (s: SizeId) => void }) {
  const small = tooSmall(marks, size);
  if (!small) return null;
  const better = sizeName(small.better), height = small.height.toLocaleString(locale, { maximumFractionDigits: 1 });
  return (
    <div role="status" className="flex flex-col gap-2 px-1 text-[0.95rem] leading-snug">
      <p>{t("size.small", { height, better })}</p>
      <button type="button" onClick={() => onChange(small.better.id)} className={cn("rim min-h-11 self-start px-4 font-semibold", ring)}>{t("size.change", { better })}</button>
    </div>
  );
}

export const FormatPart = ({ value, onChange }: { value: Format; onChange: (f: Format) => void }) => (
  <div className="flex flex-col gap-2">
    <Tray label={t("format.title")} value={value} onChange={onChange} options={FORMATS.map((f) => ({ id: f, label: f.toUpperCase() }))} />
    <p className={note}>{t(`format.${value}`)}</p>
  </div>
);

/** The climb as a small line, so that two ways up can be told apart at a glance. It has the colour of the trail, lighter where the panel is dark. */
function Side({ walk, colour }: { walk?: Walk; colour: string }) {
  if (!walk) return <span className="h-7 w-20 shrink-0" />;
  const low = Math.min(...walk.z), high = Math.max(...walk.z), total = walk.at[walk.at.length - 1];
  return <svg viewBox="0 0 100 34" style={{ color: `light-dark(${colour}, color-mix(in oklab, ${colour} 55%, white))` }} className="h-7 w-20 shrink-0" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={walk.z.map((z, i) => `${i ? "L" : "M"}${(2 + (walk.at[i] / total) * 96).toFixed(1)} ${(31 - ((z - low) / (high - low)) * 28).toFixed(1)}`).join("")} /></svg>;
}

export function RoutePart({ tracks, chosen, sides, colour, onChoose }: { colour: string; tracks: readonly Track[]; chosen: Track | null; sides: Record<string, Walk>; onChoose: (t: Track) => void }) {
  const only = tracks.length === 1;
  return (
    <div className="no-bar -m-1 flex flex-col gap-2 p-1 lg:max-h-[17rem] lg:overflow-y-auto">
      {tracks.map((r) => {
        const inside = <>
          <span className="flex items-center justify-between gap-3"><span className="min-w-0 text-[1.06rem] leading-tight font-semibold">{r.title}</span>{r.lines.length === 1 && r.note && <Side walk={sides[r.slug]} colour={colour} />}</span>
          <span className="block text-[0.95rem]">{r.facts}</span>
          {r.note && <span className="block text-[0.95rem] leading-snug text-muted-foreground">{r.note}</span>}
        </>;
        return only ? <div key={r.slug} className="px-1">{inside}</div>
          : <button key={r.slug} type="button" aria-pressed={r === chosen} onClick={() => onChoose(r)} className={cn("block w-full rounded-[1.3rem_1.6rem_1.4rem_1.7rem] px-3.5 py-2 text-left", ring, r === chosen ? "bg-muted shadow-[inset_0_0_0_2px_var(--primary)]" : "hover:bg-muted")}>{inside}</button>;
      })}
    </div>
  );
}

/** Yes or no to the names of the peaks. */
export const NamesPart = ({ label = t("names"), value, onChange, children }: { label?: string; value: boolean; onChange: (on: boolean) => void; children?: ReactNode }) => (
  <div className="flex flex-col gap-2">
    <Tray label={label} value={value ? "yes" : "no"} onChange={(v) => onChange(v === "yes")} options={[{ id: "no", label: t("names.no") }, { id: "yes", label: t("names.yes") }]} />
    {children && <p className={note}>{children}</p>}
  </div>
);

/** The name we know a mountain by, or the one it had first. */
export const SamiPart = ({ name, sami, value, onChange }: { name: string; sami: string; value: boolean; onChange: (on: boolean) => void }) =>
  <Tray label={t("sami")} value={value ? "sami" : "swedish"} onChange={(v) => onChange(v === "sami")} options={[{ id: "swedish", label: name }, { id: "sami", label: sami }]} />;

export const Field = ({ id, label, value, most, hint, onChange }: { id: string; label: string; value: string; most: number; hint?: string; onChange: (v: string) => void }) => (
  <div className="min-w-0">
    <label htmlFor={id} className="mb-1 block px-1 text-[0.95rem] font-semibold">{label}</label>
    <input id={id} value={value} maxLength={most} autoComplete="off" spellCheck={false} placeholder={hint} onChange={(e) => onChange(e.target.value)} className="h-11 w-full rounded-[1rem_1.2rem_1rem_1.3rem] border-[1.5px] border-edge bg-card px-3.5 text-base outline-none placeholder:text-muted-foreground focus:border-ring focus:shadow-[0_0_0_1px_var(--ring)]" />
  </div>
);

const FIELDS = ["title", "under", "own"] as const;
/** Said once something is written: a link to the print doesn't carry it. */
export const LinkNote = () => <p className={cn(note, "col-span-full")}>{t("text.link")}</p>;

export function TextPart({ id, words, onWord, glyphs, written }: { /** Something of one's own is written. */ written: boolean; id: string; words: Words; onWord: (k: keyof Words, v: string) => void; glyphs: Glyphs | null }) {
  const lost = glyphs ? missing(glyphs, FIELDS.map((k) => words[k]).join("")) : [];
  return (
    <div data-words className="grid grid-cols-2 gap-2.5 lg:grid-cols-1">
      {FIELDS.map((k) => (
        <div key={k} className="min-w-0 first:col-span-full">
          <Field id={`${id}-${k}`} label={t(`text.${k}`)} value={words[k]} most={LONGEST[k]} hint={k === "own" ? t("text.ownHint") : undefined} onChange={(v) => onWord(k, v)} />
        </div>
      ))}
      {lost.length > 0 && <p role="status" className="col-span-full text-[0.95rem] leading-snug">{t("text.missing", { letters: lost.join(" ") })}</p>}
      {written && <LinkNote />}
    </div>
  );
}
