/** The backgrounds of a kit: every mountain in one palette, or every star sign, laid out as each of them is on its own. */
import type { Mark } from "@/shared/draw";
import type { Motif, Painting } from "@/shared/paint";
import type { Palette } from "@/shared/palettes";
import { countryMarks, MAP_STANDING, parkMarks, PARKS_STANDARD } from "@/shared/parks";
import { SKY_PHONE } from "@/shared/phone";
import { bordersOf, routePoints, WALL, type Place } from "@/shared/places";
import { CREDIT, PAGE, wording } from "@/shared/print";
import { borderMarks, fading, groundMarks, levels, MIDDLE, onPage, trailMarks, walk } from "@/shared/scene";
import { groundFor, groundOf, placed, signMarks, skyWords, type GroundId, type Sign } from "@/shared/sky";
import { loadCountry, loadGlyphs, loadGrid } from "./data";
import { paletteName, underOf } from "./format";
import { t } from "./i18n";
import { painted } from "./painting";

/** One background: its page with what is on it. `painting` is null when nothing is painted. */
export interface Sheet { page: { w: number; h: number }; marks: Mark[]; painting: Painting | null }
export interface Piece { id: string; name: string; /** Where it can be changed. */ to: string; /** `perCm` is how fine it is painted. */ make: (perCm: number) => Promise<Sheet> }
export interface Look { palette: Palette; motif: Motif; /** With names on them. */ worded: boolean }

const none = { title: "", under: "", own: "" };
const note = (palette: Palette) => t("note.standard", { palette: paletteName(palette) });

function mountain(place: Place, { palette, motif, worded }: Look): Piece["make"] {
  return async (perCm) => {
    const [grid, glyphs] = await Promise.all([loadGrid(place.id, "near"), loadGlyphs()]), { view } = place, [route] = place.routes;
    const { painting, dark } = await painted({ ground: place.id, view, motif, palette: palette.id, seed: place.standard, free: false }, grid, perCm), way = walk(grid, routePoints(route.id)).points;
    return {
      page: PAGE, painting: palette.bare ? null : painting,
      marks: [
        ...groundMarks(levels(grid, view, PAGE, MIDDLE, view.step), palette.ink, fading, palette.bare ? null : dark, palette.bare ? 0.9 : 0.6),
        ...borderMarks(bordersOf(place.id).map((b) => onPage(view, b)), palette.ink, dark),
        ...trailMarks(onPage(view, way), "line", palette.trail, palette, dark),
        ...wording(glyphs, worded ? { title: place.name, under: underOf(route), own: "" } : none, palette, note(palette)),
      ],
    };
  };
}
function parks({ palette, motif, worded }: Look): Piece["make"] {
  return async (perCm) => {
    const [country, glyphs] = await Promise.all([loadCountry(), loadGlyphs()]), layout = MAP_STANDING;
    const { painting, dark } = await painted({ ground: "parks-map-standing", view: layout.view, motif, palette: palette.id, seed: PARKS_STANDARD, free: false, page: layout.frame }, country.heights, perCm);
    return {
      page: PAGE, painting: palette.bare ? null : painting,
      marks: [
        ...countryMarks(country.heights, layout, palette, palette.bare ? null : dark), ...parkMarks(country.parks, layout, palette.trail),
        ...wording(glyphs, worded ? { title: t("parks.title"), under: t("parks.under", { count: 31 }), own: "" } : none, palette, note(palette), CREDIT, layout.rows),
      ],
    };
  };
}
const asked = (all: Record<string, string | null>) => new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => !!e[1])).toString();
export function mountains(look: Look, colour: string | null): Piece[] {
  const how = asked({ storlek: "mobil", farg: colour, motiv: look.motif === "splatter" ? look.motif : null });
  return [
    ...WALL.map((place) => ({ id: place.id, name: place.name, to: `/${place.id}?${how}`, make: mountain(place, look) })),
    { id: "nationalparker", name: t("parks.title"), to: `/nationalparker?${how}&toppar=0`, make: parks(look) },
  ];
}

/** The signs, each on a colour of `grounds`, taken in turn. */
export function signs(group: readonly Sign[], grounds: readonly (GroundId | string)[], worded: boolean): Piece[] {
  return group.map((sign, i) => {
    const colour = grounds[i % grounds.length], { hex } = groundOf(colour), name = t(`sign.${sign.id}`);
    return {
      id: sign.id, name, to: `/stjarnbilder/${sign.id}?${asked({ storlek: "mobil", bakgrund: colour })}`,
      make: async () => {
        const page = SKY_PHONE, ground = groundFor(hex, "drawn", "full", page);
        return { page, painting: null, marks: [...ground.marks, ...signMarks(placed(sign, page.mid, page.full), ground.ink, "drawn"), ...(worded ? skyWords(await loadGlyphs(), { title: name, under: "", own: sign.brightest === "Polaris" ? t("sky.polaris") : sign.brightest }, page, ground) : [])] };
      },
    };
  });
}
