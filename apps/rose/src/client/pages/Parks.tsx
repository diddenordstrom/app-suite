import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Mark } from "@/shared/draw";
import type { Frame } from "@/shared/edge";
import type { Grid } from "@/shared/heights";
import { nameMarks } from "@/shared/names";
import type { Dark, Painting, Pieces } from "@/shared/paint";
import type { Palette } from "@/shared/palettes";
import { BOARD_LYING, BOARD_STANDING, BOARD_VIEW, boardMarks, boardNames, coast, countryMarks, MAP_LYING, MAP_STANDING, parkMarks, PARKS_STANDARD, pinned, piecesOf } from "@/shared/parks";
import type { View } from "@/shared/places";
import { CREDIT, wording, type Rows } from "@/shared/print";
import type { Glyphs } from "@/shared/text";
import { Bench, Panel, Part } from "../components/Bench";
import { NamesPart, TextPart, Tray } from "../components/Parts";
import { usePicks } from "../components/picks";
import { loadAlone, loadCountry, loadGlyphs, useLoaded } from "../data";
import { makeFile } from "../files";
import { paletteName, paletteNote } from "../format";
import { locale, t } from "../i18n";
import type { Wish } from "../paint.worker";
import { painted, usePainting } from "../painting";
import { useWords } from "../words";

export const PARKS = "/nationalparker";
/** Counts up when the pictures are taken anew, as on the first page. */
const TAKE = "?1";

/** One way to show the parks: what is painted, and what is drawn on it. */
interface Scene {
  id: string; frame: Frame; rows: Rows; view: View; ground: Grid | Pieces;
  lines: (palette: Palette, dark: Dark | null) => Mark[];
  parks: (colour: string) => Mark[];
  names: (glyphs: Glyphs, palette: Palette, painting: Painting | null) => Mark[];
}
async function loadScene(alone: boolean, lying: boolean): Promise<Scene> {
  const id = `parks-${alone ? "alone" : "map"}-${lying ? "lying" : "standing"}`;
  if (alone) {
    const { parks, grids } = await loadAlone(), board = lying ? BOARD_LYING : BOARD_STANDING, pieces = piecesOf(parks, grids, board);
    return {
      id, frame: board.frame, rows: board.rows, view: BOARD_VIEW, ground: pieces, parks: () => [], lines: (palette, dark) => boardMarks(pieces, parks, palette, dark),
      names: (glyphs, palette) => boardNames(glyphs, parks, pieces, board, palette, (p) => t("parks.one", { year: String(p.year), size: p.km2.toLocaleString(locale) })),
    };
  }
  const country = await loadCountry(), layout = lying ? MAP_LYING : MAP_STANDING;
  return {
    id, frame: layout.frame, rows: layout.rows, view: layout.view, ground: country.heights, lines: (palette, dark) => countryMarks(country.heights, layout, palette, dark), parks: (colour) => parkMarks(country.parks, layout, colour),
    names: (glyphs, palette, painting) => nameMarks(glyphs, pinned(country.parks, layout), painting, palette, coast(country.outline, layout), country.parks.length, lying ? 0.93 : 1, layout.frame),
  };
}

/** All of Sweden's national parks on one print: on a map, or one by one. */
export function Parks() {
  const { query, choose, motif, palette, number, trailOn, format, size, phone, parts, sizesFor } = usePicks({ standardNote: t("parks.standard") });
  const alone = query.get("visa") === "alla", lying = !phone && query.get("liggande") === "1", key = `${alone}-${lying}`;
  const loaded = useLoaded(key, () => loadScene(alone, lying)), glyphs = useLoaded("glyphs", loadGlyphs), scene = loaded.state === "ready" ? loaded.value : null;
  const name = t("parks.title"), [words, setWord] = useWords("nationalparker", name, t("parks.under", { count: 31 })), [tab, setTab] = useState<"parks" | "colour" | "motif" | "text" | "size">("parks");
  // Here the names are what one is after, so they are there until taken away.
  const named = query.get("toppar") !== "0", colour = trailOn(palette), paper = lying ? { ...size, w: size.h, h: size.w } : size;

  const wish: Wish | null = scene && { ground: scene.id, view: scene.view, motif, palette: palette.id, seed: number ?? PARKS_STANDARD, free: number !== null, page: scene.frame };
  const { now, ground, busy, failed: spilled } = usePainting(wish, scene?.ground ?? null);
  // While another way to show them is being painted, the one before isn't drawn on.
  const fits = scene && ground === scene.id ? now : null;
  const drawn = useMemo(() => (scene && fits ? scene.lines(palette, palette.bare ? null : fits.dark) : null), [scene, fits, palette]);
  const parks = useMemo(() => scene?.parks(colour) ?? null, [scene, colour]);
  const names = useMemo(() => (named && scene && fits && glyphs.state === "ready" ? scene.names(glyphs.value, palette, palette.bare ? null : fits.painting) : []), [named, scene, fits, glyphs, palette]);
  const note = palette.bare || number === null ? t("note.standard", { palette: paletteName(palette) }) : t("note.own", { motif: t(`motif.${motif}`), number, palette: paletteName(palette) });
  const written = useMemo(() => (glyphs.state === "ready" && scene ? wording(glyphs.value, words, palette, note, CREDIT, scene.rows) : null), [glyphs, scene, words, palette, note]);

  const sizes = sizesFor([...names, ...(written ?? [])]);
  const make = async () => {
    const { painting } = await painted(wish!, scene!.ground, size.dots / 50), title = words.title.trim() || name;
    return makeFile(format, { marks: [...drawn!, ...parks!, ...names, ...written!], painting, bare: !!palette.bare, size: paper, page: scene!.frame, title, name: `${title} ${paletteName(palette)} ${number ?? ""}` });
  };
  const again = () => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (loaded.state === "failed") loaded.again(); };

  const head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;
  const text = (id: string) => <TextPart id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const shown = <NamesPart label={t("parks.names")} value={named} onChange={(on) => choose({ toppar: on ? null : "0" })} />;
  const ways = <>
    <Tray label={t("tab.parks")} value={alone ? "alone" : "map"} onChange={(v) => choose({ visa: v === "alone" ? "alla" : null })} options={[{ id: "map", label: t("parks.map") }, { id: "alone", label: t("parks.alone") }]} />
    {!phone && <Tray label={t("photo.way")} value={lying ? "lying" : "upright"} onChange={(v) => choose({ liggande: v === "lying" ? "1" : null })} options={[{ id: "upright", label: t("photo.upright") }, { id: "lying", label: t("photo.lying") }]} />}
  </>;
  const about = <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{t(alone ? "parks.aboutAlone" : "parks.about")}</p>;
  return (
    <Bench place={name} palette={palette} page={scene?.frame ?? (lying ? MAP_LYING : MAP_STANDING).frame} painting={fits?.painting ?? null} layers={[drawn, parks, names]} written={written}
      busy={busy} ready={!!(drawn && parks && written && !busy)} failed={glyphs.state === "failed" || loaded.state === "failed" || spilled} sorry={t("parks.failed")} onAgain={again}
      fine={() => painted(wish!, scene!.ground, 34).then((p) => p.painting)} make={make} size={paper}
      left={<>
        <Panel><Part large title={t("tab.parks")}>{ways}{about}<Part title={t("parks.names")}>{shown}</Part>{!alone && <Part title={t("parks.colour")}>{parts.trail}</Part>}</Part></Panel>
        <Panel><Part large title={t("tab.text")}>{text("wide")}</Part></Panel>
      </>}
      right={<>
        <Part title={t("palette")}>{parts.colours}</Part>
        {!palette.bare && <><Part title={t("tab.motif")}>{parts.motif}</Part><Part title={t("version")}>{parts.version}</Part></>}
        <Part title={t("size.title")}>{sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab === "motif" && palette.bare ? "colour" : tab} onTab={setTab} tabs={[
        { id: "parks", label: t("tab.parks"), body: <>{ways}{about}{head(t("parks.names"))}{shown}{!alone && <>{head(t("parks.colour"))}{parts.trail}</>}</> },
        { id: "colour", label: t("tab.colour"), body: <>{parts.colours}<p className="text-center text-muted-foreground">{palette.bare ? t("palette.bare") : paletteNote(palette)}</p></> },
        ...(palette.bare ? [] : [{ id: "motif" as const, label: t("tab.motif"), body: <>{parts.motif}{parts.version}</> }]),
        { id: "text", label: t("tab.text"), body: text("small") },
        { id: "size", label: t("tab.size"), body: <>{head(t("size.title"))}{sizes}{head(t("format.title"))}{parts.formats}</> },
      ]} />
  );
}

/** On the first page. */
export function ParksWall({ heading, ring }: { heading: string; ring: string }) {
  return (
    <section className="grid items-center gap-x-16 gap-y-7 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <h2 className={heading}>{t("parks.wall")}</h2>
        <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{t("parks.wallBody")}</p>
        <Link to={PARKS} className="dab mt-6 inline-flex min-h-14 items-center px-8 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("parks.start")}</Link>
      </div>
      <div className="mx-auto grid w-full max-w-[34rem] grid-cols-2 gap-6 sm:gap-9">
        {([["", "nationalparker"], ["?visa=alla&farg=rav&motiv=splatter", "nationalparker-alla"]] as const).map(([how, picture]) => <Link key={picture} to={`${PARKS}${how}`} aria-label={`${t("wall.open", { place: t("parks.title") })}: ${t(how ? "parks.alone" : "parks.map")}`} className={`block rounded-sm ${ring}`}><span className="oak block transition-transform duration-300 motion-safe:hover:-translate-y-1.5"><img src={`/wall/${picture}.webp${TAKE}`} alt="" width={700} height={980} loading="lazy" className="block h-auto w-full bg-[#fbf9f5]" /></span></Link>)}
      </div>
    </section>
  );
}
