import { useMemo, useState, type ReactNode } from "react";
import type { Grid } from "@/shared/heights";
import { nameMarks } from "@/shared/names";
import type { View } from "@/shared/places";
import { PAGE, wording } from "@/shared/print";
import { borderMarks, fading, groundMarks, LAND, land, levels, linesOn, MIDDLE, onPage, trailMarks, walk } from "@/shared/scene";
import { Bench, Panel, Part } from "./Bench";
import { Drawing } from "./Drawing";
import { RoutePart, SamiPart, TextPart } from "./Parts";
import { usePicks } from "./picks";
import { loadGlyphs, useLoaded } from "../data";
import { t } from "../i18n";
import type { Wish } from "../paint.worker";
import { painted, usePainting } from "../painting";
import { makeFile } from "../files";
import { paletteName, paletteNote } from "../format";
import type { Ground, Track } from "../studio";
import { useWords } from "../words";

/** The land around the print, in the same scale as its map, so that the print looks cut out of it. */
export function Terrain({ id, view, load }: { id: string; view: View; load: () => Promise<Grid> }) {
  const far = useLoaded(`${id}-far`, load);
  const marks = useMemo(() => (far.state === "ready" ? land(view, far.value) : null), [far, view]);
  if (!marks) return null;
  return (
    <div aria-hidden="true" className="land pointer-events-none absolute top-[40%] left-1/2 h-[142.86%] w-[320%] -translate-1/2 opacity-[0.17] [mask-image:radial-gradient(closest-side,#000_72%,transparent)]">
      <Drawing marks={marks} page={LAND} />
    </div>
  );
}

type Tab = "crop" | "motif" | "colour" | "route" | "size";
const NO_TRACKS: readonly Track[] = [];

export interface WorkshopProps {
  /** Null while it is being fetched. */
  ground: Ground | null;
  /** Said before the ground is there, and what the words are kept by; the same for every crop of a place. */
  name: string;
  keep: string;
  /** Its Sámi name, when there is one to change to. */
  sami?: string;
  failed: boolean;
  onAgain: () => void;
  land: () => Promise<Grid>;
  /** For a place of one's own: how to change the crop, something to know, and what a drag across the print does (in centimetres of it). */
  crop?: ReactNode;
  notice?: ReactNode;
  trailsNote?: ReactNode;
  /** Why no names of peaks show, when they are asked for. */
  namesNote?: ReactNode;
  /** Under the trails: what else can be done with this place. */
  more?: ReactNode;
  /** Said of the standard version when nobody picked it for this place. */
  standardNote?: string;
  /** Where the heights are from, for the small print. */
  credit?: string;
  onMove?: (x: number, y: number) => boolean;
}

export function Workshop({ ground, name: swedish, sami, keep, failed: lost, onAgain, land: loadLand, crop, notice, trailsNote, namesNote, more, standardNote, credit, onMove }: WorkshopProps) {
  const { query, choose, motif, palette, night, number, way, trailOn, named, sami: inSami, format, size, parts, sizesFor } = usePicks({ standardNote: standardNote ?? t("version.standard.note", { place: swedish }), namesNote });
  const name = inSami && sami ? sami : swedish;
  const tracks = ground?.tracks ?? NO_TRACKS, track: Track | null = tracks.find((r) => r.slug === query.get("led")) ?? tracks[0] ?? null, colour = trailOn(palette);
  const [words, setWord, resetWord, ownWords] = useWords(keep, name, way === "none" || !track ? (ground?.under ?? "") : track.under), [tab, setTab] = useState<Tab | "text">(crop ? "crop" : "colour");

  const glyphs = useLoaded("glyphs", loadGlyphs), grid = ground?.grid ?? null, view = ground?.view ?? null;
  const wish: Wish | null = ground && { ground: ground.id, view: ground.view, motif, palette: palette.id, seed: number ?? ground.standard, free: number !== null, night: palette.night?.paper };
  const { now, busy, failed: spilled } = usePainting(wish, grid);

  const lines = useMemo(() => (grid && view ? levels(grid, view, PAGE, MIDDLE, view.step) : null), [grid, view]);
  const drawn = useMemo(() => {
    if (!lines || !now || !ground || !view) return null;
    const { ink, dark, strength, pen } = linesOn(palette, now.dark);
    return [...groundMarks(lines, ink, fading, dark, strength, 0.032 * pen), ...borderMarks(ground.borders.map((b) => onPage(view, b)), ink, now.dark)];
  }, [lines, now, palette, ground, view]);
  const gone = useMemo(() => (track && grid && view ? track.lines.map((l) => onPage(view, l.length > 900 || l.length < 200 ? walk(grid, l).points : l)) : []), [track, grid, view]);
  const trails = useMemo(() => (now ? gone.flatMap((l) => trailMarks(l, way, colour, palette, now.dark, gone.length === 1 && !onMove)) : null), [gone, now, way, colour, palette, onMove]);
  const names = useMemo(() => (named && now && view && ground?.peaks && glyphs.state === "ready" ? nameMarks(glyphs.value, ground.peaks.map((p) => ({ name: (inSami && sami && p.sami) || p.name, at: onPage(view, [[p.x, p.y]])[0] })), palette.bare && !night ? null : now.painting, palette, way === "none" ? [] : gone) : []), [named, now, view, ground, glyphs, palette, night, way, gone, inSami, sami]);
  const note = palette.bare || number === null ? t("note.standard", { palette: paletteName(palette) }) : t("note.own", { motif: t(`motif.${motif}`), number, palette: paletteName(palette) });
  const written = useMemo(() => (glyphs.state === "ready" ? wording(glyphs.value, words, palette, note, credit) : null), [glyphs, words, palette, note, credit]);
  const sides = useMemo(() => (grid ? Object.fromEntries(tracks.filter((r) => r.note && r.lines.length === 1).map((r) => [r.slug, walk(grid, r.lines[0], 60)])) : {}), [grid, tracks]);

  const make = async () => {
    const { painting } = await painted(wish!, grid!, size.dots / PAGE.w), title = words.title.trim() || name;
    return makeFile(format, { marks: [...drawn!, ...trails!, ...names, ...written!], painting, bare: !!palette.bare, paper: palette.night?.paper, size, title, name: `${title} ${paletteName(palette)} ${number ?? ""}` });
  };
  const again = () => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (lost) onAgain(); };

  const bare = palette.bare && <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{t("palette.bare")}</p>;
  const routes = <>
    {tracks.length > 0 && parts.ways}
    {tracks.length > 0 && way !== "none" && <RoutePart tracks={tracks} chosen={track} sides={sides} colour={colour} onChoose={(r) => choose({ led: r === tracks[0] ? null : r.slug })} />}
    {(way !== "none" || !tracks.length) && trailsNote}
    {more}
  </>;
  // The name is the title, also when something else was written there before.
  const called = sami && <SamiPart name={swedish} sami={sami} value={inSami} onChange={(on) => { resetWord("title"); choose({ namn: on ? "samiska" : null }); }} />;
  const sizes = sizesFor([...names, ...(written ?? [])]);
  const text = (id: string) => <TextPart written={ownWords} id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;

  return (
    <Bench<Tab> place={name} palette={palette} painting={now?.painting ?? null} layers={[drawn, trails, names]} written={written}
      busy={busy} ready={!!(drawn && trails && written && !busy)} failed={glyphs.state === "failed" || lost || spilled} onAgain={again}
      fine={() => painted(wish!, grid!, 34).then((p) => p.painting)} make={make} size={size}
      terrain={ground && <Terrain id={ground.id} view={ground.view} load={loadLand} />} notice={notice} tall={!!crop} onMove={onMove}
      left={<>
        {crop && <Panel>{crop}</Panel>}
        <Panel><Part large title={crop ? t("own.trails") : tracks.length > 1 ? t("route.which") : t("route.one")}>{routes}</Part></Panel>
        <Panel><Part large title={t("tab.text")}>{called}{text("wide")}</Part><Part title={t("names")}>{parts.names}</Part></Panel>
      </>}
      right={<>
        <Part title={t("palette")}>{parts.colours}{bare}</Part>
        {!palette.bare && <><Part title={t("tab.motif")}>{parts.motif}</Part><Part title={t("version")}>{parts.version}</Part></>}
        <Part title={t("size.title")}>{sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab === "motif" && palette.bare ? "colour" : tab} onTab={setTab} tabs={[
        ...(crop ? [{ id: "crop" as const, label: t("tab.crop"), body: <>{crop}{notice && <p className="px-1 text-[0.95rem] leading-snug">{notice}</p>}</> }] : []),
        { id: "colour", label: t("tab.colour"), body: <>{parts.colours}<p className="text-center text-muted-foreground">{palette.bare ? t("palette.bare") : paletteNote(palette)}</p></> },
        ...(palette.bare ? [] : [{ id: "motif" as const, label: t("tab.motif"), body: <>{parts.motif}{parts.version}</> }]),
        { id: "route", label: t("tab.route"), body: routes },
        { id: "text", label: t("tab.text"), body: <>{called}{head(t("names"))}{parts.names}{text("small")}</> },
        { id: "size", label: t("tab.size"), body: <>{head(t("size.title"))}{sizes}{head(t("format.title"))}{parts.formats}</> },
      ]} />
  );
}
