/** The choices that every print has, kept in the address so that it can be linked to, and what one makes them with. */
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import type { Mark } from "@/shared/draw";
import { formatOf } from "@/shared/files";
import type { Motif } from "@/shared/paint";
import { nightOf, trailAt } from "@/shared/night";
import { PHONE } from "@/shared/phone";
import { paletteOf, PALETTES, TRAILS, type Palette, type Way } from "@/shared/palettes";
import { SIZES } from "@/shared/print";
import { t } from "../i18n";
import { anyNumber } from "../number";
import type { SizeChoice } from "./Parts";
import { FormatPart, ModePart, MotifPart, NamesPart, PalettePart, SizeNote, SizePart, TrailPart, VersionPart, WayPart } from "./Parts";

const WAYS: Record<string, Way> = { streckad: "dashed", ingen: "none" };

export function usePicks({ standardNote, namesNote, first = SIZES[1].id }: { standardNote: string; namesNote?: ReactNode; /** The size before another is chosen. */ first?: SizeChoice }) {
  const [query, setQuery] = useSearchParams(), [past, setPast] = useState<number[]>([]);
  const motif: Motif = query.get("motiv") === "splatter" ? "splatter" : "height", day = paletteOf(query.get("farg"));
  // Only the screen of a phone can be dark; paper is what it is.
  const night = query.get("storlek") === PHONE.id && query.get("lage") === "morkt", lit = (p: Palette) => (night ? nightOf(p) : p), palette = lit(day);
  const asked = Number(query.get("nr")), number = !palette.bare && Number.isInteger(asked) && asked >= 1 && asked <= 9999 ? asked : null, locked = number !== null && query.get("last") === "1";
  const way: Way = WAYS[query.get("vag") ?? ""] ?? "line", trail = TRAILS.find((c) => c.id === query.get("vagfarg")) ?? null;
  const named = query.get("toppar") === "1", phone = query.get("storlek") === PHONE.id, format = formatOf(query.get("format")), size = phone ? PHONE : SIZES.find((s) => s.id === query.get("storlek")) ?? SIZES.find((s) => s.id === first)!;
  const choose = (what: Record<string, string | null>) => setQuery((q) => { for (const [k, v] of Object.entries(what)) if (v) q.set(k, v); else q.delete(k); return q; }, { replace: true, preventScrollReset: true });
  const setSize = (s: SizeChoice) => choose({ storlek: s === first ? null : s });
  return {
    query, choose, motif, palette, number, way, named, format, size,
    /** It is for the screen of a phone, not for paper. */
    phone,
    /** It is for the dark mode of a phone, and what a palette is then. `day` is the one that was picked. */
    night, lit, day,
    /** The Sámi names are asked for. */
    sami: query.get("namn") === "samiska",
    /** The colour of the trail on a palette: its own, when no other is chosen. */
    trailOn: (p: Palette) => (trail ? (p.night ? trailAt(trail.hex, p.night.paper) : trail.hex) : p.trail),
    parts: {
      motif: <MotifPart value={motif} onChange={(m) => choose({ motiv: m === "splatter" ? m : null })} />,
      version: <VersionPart note={standardNote} number={number} locked={locked} before={past.length > 0}
        onNumber={(own) => { choose({ nr: own ? String(past.at(-1) ?? anyNumber()) : null, last: null }); setPast((p) => (own ? p.slice(0, -1) : number === null ? p : [...p, number])); }}
        onNew={() => { if (number !== null) setPast((p) => [...p, number]); choose({ nr: String(anyNumber()) }); }}
        onBack={() => { choose({ nr: String(past.at(-1)) }); setPast((p) => p.slice(0, -1)); }}
        onLock={() => choose({ last: locked ? null : "1" })} />,
      colours: <PalettePart value={palette.id} onChange={(p) => choose({ farg: p === PALETTES[0].id ? null : p })} />,
      ways: <WayPart way={way} colour={trail?.id ?? null} palette={day} onWay={(w) => choose({ vag: w === "dashed" ? "streckad" : w === "none" ? "ingen" : null })} onColour={(c) => choose({ vagfarg: c })} />,
      trail: <TrailPart label={t("parks.colour")} colour={trail?.id ?? null} palette={day} onColour={(c) => choose({ vagfarg: c })} />,
      names: <NamesPart value={named} onChange={(on) => choose({ toppar: on ? "1" : null })}>{named && namesNote}</NamesPart>,
      formats: phone ? <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{t("format.phone")}</p> : <FormatPart value={format} onChange={(f) => choose({ format: f === "pdf" ? null : f })} />,
    },
    /** The sizes, and a word about it when what is written becomes too small on the one chosen. */
    sizesFor: (marks: readonly Mark[]) => <><SizePart value={size.id} onChange={setSize} />{phone && <ModePart night={night} onChange={(on) => choose({ lage: on ? "morkt" : null })} />}{size.id !== PHONE.id && <SizeNote marks={marks} size={size} onChange={setSize} />}</>,
  };
}
