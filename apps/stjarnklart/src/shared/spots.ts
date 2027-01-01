import { type Item, ITEMS } from "./items";
import { ease, faintest, lightIndex } from "./light";
import { best, longest, type Night, type Spell } from "./night";
import { hereId } from "./places";

/*
 * Places to go to for a darker sky: those somebody has saved, and which way it gets darker from where they are.
 */
/** A place of one's own. Kept exactly, unlike where one lives, or there would be no finding the way back to it. */
export interface Spot { id: string; name: string; lat: number; lon: number }
export const MAX_SPOTS = 30;
export const MAX_SPOT_NAME = 40;

/** Coordinates as they are pasted from a map: "(57.845244, 13.92335)", "57,845 13,923", or a link with them in it. */
export function parseCoords(text: string): { lat: number; lon: number } | null {
  const s = decodeURIComponent(text.replace(/%(?![0-9a-f]{2})/gi, "")).trim();
  // Both with a decimal comma, as on a Swedish keyboard.
  const comma = /^\(?\s*(\d{1,2}),(\d+)\s*[;, ]\s*(\d{1,3}),(\d+)\s*\)?$/.exec(s);
  const m = comma ? [`${comma[1]}.${comma[2]}`, `${comma[3]}.${comma[4]}`] : /(\d{1,2}\.\d+)\s*°?\s*N?\s*[,;/ ]\s*(\d{1,3}\.\d+)/i.exec(s)?.slice(1);
  if (!m) return null;
  const lat = Number(m[0]), lon = Number(m[1]);
  return hereId(lat, lon) ? { lat, lon } : null;
}

/** What goes from hard to fine with a darker sky, the best first. */
export function opens(from: number | null, to: number | null): Item[] {
  if (from === null || to === null) return [];
  const fine = (x: Item, limit: number) => { const e = ease(x, limit); return e === "easy" || e === "fair"; };
  const worth = (x: Item) => (x.id === "MW" ? 0 : x.kind === "galaxy" ? 1 : x.kind === "fuzzy" ? 2 : 3);
  return ITEMS.filter((x) => x.mag !== undefined && fine(x, to) && !fine(x, from)).sort((a, b) => worth(a) - worth(b));
}

/** How bright it is so many kilometres off, in the direction where it is darkest, over land. `az`: that direction. */
export interface Ring { km: number; az: number; ratio: number }
/** `new`: what can be seen there and not from the step before. None: it is darker, but nothing is won by it. */
export interface Step extends Ring { new: Item[] }
/** The trips that pay: the nearest that opens something, then farther ones that open more. Then one that doesn't, so one knows to stop. */
export function darker(home: number, rings: readonly Ring[]): Step[] {
  const out: Step[] = [];
  let at = home;
  for (const r of rings) {
    if (lightIndex(r.ratio) >= lightIndex(at)) continue;
    const gain = opens(faintest(at), faintest(r.ratio));
    if (!gain.length && !out.length) continue;
    out.push({ ...r, new: gain });
    if (!gain.length || out.length === 3) break;
    at = r.ratio;
  }
  // From a large city three steps don't get as far as the Milky Way, which is what most people go for.
  const milky = (from: number, to: number) => opens(faintest(from), faintest(to)).some((x) => x.id === "MW"), far = rings.find((r) => milky(home, r.ratio)), before = out.at(-2)?.ratio ?? home;
  if (out.length === 3 && far && far.km > out[2]!.km && !milky(home, out[2]!.ratio)) out[2] = { ...far, new: opens(faintest(before), faintest(far.ratio)) };
  return out;
}

export interface SpotNight { spot: Spot; ratio: number | null; night: Night }
/** Is there a place worth going to tonight? What is up in a clear spell there, not found yet, and hard from home. */
export function trip(all: readonly SpotNight[], home: number | null, found: ReadonlySet<string>, within?: Spell): { spot: Spot; items: Item[]; spell: Spell } | null {
  let top: { spot: Spot; items: Item[]; spell: Spell; ratio: number } | null = null;
  for (const { spot, ratio, night } of all) {
    const spell = longest(night.spells);
    if (ratio === null || !night.known || !spell) continue;
    const span = within ? { from: Math.max(spell.from, within.from), to: Math.min(spell.to, within.to) } : spell;
    const items = opens(home, faintest(ratio)).filter((x) => !found.has(x.id) && best(x, night, span));
    if (items.length && (!top || items.length > top.items.length || (items.length === top.items.length && ratio < top.ratio))) top = { spot, items, spell: span, ratio };
  }
  return top && { spot: top.spot, items: top.items, spell: top.spell };
}
/** The darkest of the saved ones, if it is darker than home. */
export const darkest = (all: readonly { spot: Spot; ratio: number | null }[], home: number | null): Spot | null => {
  const known = all.filter((s): s is { spot: Spot; ratio: number } => s.ratio !== null).sort((a, b) => a.ratio - b.ratio)[0];
  return known && home !== null && lightIndex(known.ratio) < lightIndex(home) ? known.spot : null;
};
