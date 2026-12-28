import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Motif, Painting } from "@/shared/paint";
import { paletteOf, PALETTES, TRAILS, type Way } from "@/shared/palettes";
import { formatOf } from "@/shared/files";
import type { Grid } from "@/shared/heights";
import { nameMarks } from "@/shared/names";
import type { View } from "@/shared/places";
import { PAGE, SIZES, wording } from "@/shared/print";
import { borderMarks, fading, groundMarks, LAND, land, levels, MIDDLE, onPage, trailMarks, walk } from "@/shared/scene";
import { Beta } from "./Beta";
import { Drawing, Paint } from "./Drawing";
import { Finder } from "./Finder";
import { BackIcon } from "./icons";
import { FormatPart, MotifPart, NamesPart, PalettePart, RoutePart, SizePart, TextPart, Tray, VersionPart, WayPart } from "./Parts";
import { Preview } from "./Preview";
import { Thanks } from "./Thanks";
import { loadGlyphs, useLoaded } from "../data";
import { sizeName } from "../format";
import { t } from "../i18n";
import { anyNumber } from "../number";
import type { Wish } from "../paint.worker";
import { painted, usePainting } from "../painting";
import { makeFile, save, type MadeFile } from "../files";
import { cn, Spinner } from "../ui";
import type { Ground, Track } from "../studio";
import { useWords } from "../words";

/** The land around the print, in the same scale as its map, so that the print looks cut out of it. */
function Terrain({ id, view, load }: { id: string; view: View; load: () => Promise<Grid> }) {
  const far = useLoaded(`${id}-far`, load);
  const marks = useMemo(() => (far.state === "ready" ? land(view, far.value) : null), [far, view]);
  if (!marks) return null;
  return (
    <div aria-hidden="true" className="land pointer-events-none absolute top-[40%] left-1/2 h-[142.86%] w-[320%] -translate-1/2 opacity-[0.17] [mask-image:radial-gradient(closest-side,#000_72%,transparent)]">
      <Drawing marks={marks} page={LAND} />
    </div>
  );
}

const Panel = ({ children, className }: { children: ReactNode; className?: string }) => <section className={cn("float cut flex flex-col gap-3 p-5", className)}>{children}</section>;
const Part = ({ title, children, large }: { title: string; children: ReactNode; large?: boolean }) =>
  <div className="flex flex-col gap-2"><h2 className={cn("px-1", large ? "pb-1 font-display text-[1.55rem] leading-tight font-medium tracking-tight" : "font-semibold")}>{title}</h2>{children}</div>;

type Tab = "crop" | "motif" | "colour" | "route" | "text" | "size";
const NO_TRACKS: readonly Track[] = [];
const WAYS: Record<string, Way> = { streckad: "dashed", ingen: "none" };

export interface WorkshopProps {
  /** Null while it is being fetched. */
  ground: Ground | null;
  /** Said before the ground is there, and what the words are kept by; the same for every crop of a place. */
  name: string;
  keep: string;
  failed: boolean;
  onAgain: () => void;
  land: () => Promise<Grid>;
  /** For a place of one's own: how to change the crop, something to know, and what a drag across the print does (in centimetres of it). */
  crop?: ReactNode;
  notice?: ReactNode;
  trailsNote?: ReactNode;
  /** Why no names of peaks show, when they are asked for. */
  namesNote?: ReactNode;
  /** Said of the standard version when nobody picked it for this place. */
  standardNote?: string;
  /** Where the heights are from, for the small print. */
  credit?: string;
  onMove?: (x: number, y: number) => void;
}

export function Workshop({ ground, name, keep, failed: lost, onAgain, land: loadLand, crop, notice, trailsNote, namesNote, standardNote, credit, onMove }: WorkshopProps) {
  const [query, setQuery] = useSearchParams();
  const tracks = ground?.tracks ?? NO_TRACKS, track: Track | null = tracks.find((r) => r.slug === query.get("led")) ?? tracks[0] ?? null;
  const motif: Motif = query.get("motiv") === "splatter" ? "splatter" : "height", palette = paletteOf(query.get("farg"));
  const asked = Number(query.get("nr")), number = !palette.bare && Number.isInteger(asked) && asked >= 1 && asked <= 9999 ? asked : null, locked = number !== null && query.get("last") === "1";
  const way: Way = WAYS[query.get("vag") ?? ""] ?? "line", trail = TRAILS.find((c) => c.id === query.get("vagfarg")) ?? null, colour = trail?.hex ?? palette.trail;
  const named = query.get("toppar") === "1", format = formatOf(query.get("format"));
  const size = SIZES.find((s) => s.id === query.get("storlek")) ?? SIZES[1];
  const choose = (what: Record<string, string | null>) => setQuery((q) => { for (const [k, v] of Object.entries(what)) if (v) q.set(k, v); else q.delete(k); return q; }, { replace: true, preventScrollReset: true });

  const [words, setWord] = useWords(keep, name, way === "none" || !track ? (ground?.under ?? "") : track.under);
  const [tab, setTab] = useState<Tab>(crop ? "crop" : "colour"), [past, setPast] = useState<number[]>([]);
  const [work, setWork] = useState<"idle" | "busy" | "failed">("idle"), [made, setMade] = useState<MadeFile | null>(null);

  const glyphs = useLoaded("glyphs", loadGlyphs), grid = ground?.grid ?? null, view = ground?.view ?? null;
  const wish: Wish | null = ground && { ground: ground.id, view: ground.view, motif, palette: palette.id, seed: number ?? ground.standard, free: number !== null };
  const { now, busy, failed: spilled } = usePainting(wish, grid);
  const failed = glyphs.state === "failed" || lost || spilled;

  const lines = useMemo(() => (grid && view ? levels(grid, view, PAGE, MIDDLE, view.step) : null), [grid, view]);
  const drawn = useMemo(() => (lines && now && ground && view ? [...groundMarks(lines, palette.ink, fading, palette.bare ? null : now.dark, palette.bare ? 0.9 : 0.6), ...borderMarks(ground.borders.map((b) => onPage(view, b)), palette.ink, now.dark)] : null), [lines, now, palette, ground, view]);
  const gone = useMemo(() => (track && grid && view ? track.lines.map((l) => onPage(view, l.length > 900 || l.length < 200 ? walk(grid, l).points : l)) : []), [track, grid, view]);
  const trails = useMemo(() => (now ? gone.flatMap((l) => trailMarks(l, way, colour, palette, now.dark, gone.length === 1 && !onMove)) : null), [gone, now, way, colour, palette, onMove]);
  const names = useMemo(() => (named && now && view && ground?.peaks && glyphs.state === "ready" ? nameMarks(glyphs.value, ground.peaks.map((p) => ({ name: p.name, at: onPage(view, [[p.x, p.y]])[0] })), palette.bare ? null : now.painting, palette, way === "none" ? [] : gone) : []), [named, now, view, ground, glyphs, palette, way, gone]);
  const note = palette.bare || number === null ? t("note.standard", { palette: t(`palette.${palette.id}`) }) : t("note.own", { motif: t(`motif.${motif}`), number, palette: t(`palette.${palette.id}`) });
  const written = useMemo(() => (glyphs.state === "ready" ? wording(glyphs.value, words, palette, note, credit) : null), [glyphs, words, palette, note, credit]);
  const sides = useMemo(() => (grid ? Object.fromEntries(tracks.filter((r) => r.note && r.lines.length === 1).map((r) => [r.slug, walk(grid, r.lines[0], 60)])) : {}), [grid, tracks]);
  const ready = drawn && trails && written && !busy;

  const download = async () => {
    if (!ready || !grid || !wish) return;
    setWork("busy");
    try {
      const { painting } = await painted(wish, grid, size.dots / PAGE.w);
      const title = words.title.trim() || name, file = await makeFile(format, { marks: [...drawn, ...trails, ...names, ...written], painting, bare: !!palette.bare, size, title, name: `${title} ${t(`palette.${palette.id}`)} ${number ?? ""}` });
      save(file);
      setMade(file);
      setWork("idle");
    } catch (e) {
      console.error(e);
      setWork("failed");
    }
  };
  // A drag moves the picture under the frame; the new ground comes when it is let go.
  const [pull, setPull] = useState<{ x: number; y: number } | null>(null), from = useRef<{ x: number; y: number; wide: number } | null>(null);
  useEffect(() => { if (!from.current) setPull(null); }, [now]);
  const paper = useRef<HTMLDivElement>(null), [lifted, setLifted] = useState(false), [fine, setFine] = useState<Painting | null>(null), moved = useRef(false);
  const lift = () => {
    if (!ready || !grid || !wish) return;
    setFine(null);
    setLifted(true);
    // The large one is painted anew, finer, and takes the place of the small one's paint when it is dry.
    painted(wish, grid, 34).then((p) => setFine(p.painting), () => undefined);
  };
  const place = useCallback(() => paper.current?.getBoundingClientRect() ?? null, []), putDown = useCallback(() => setLifted(false), []);
  const drag = onMove && {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, wide: e.currentTarget.clientWidth }; },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => { if (from.current) setPull({ x: e.clientX - from.current.x, y: e.clientY - from.current.y }); },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      const f = from.current;
      from.current = null;
      if (!f) return;
      const k = PAGE.w / f.wide, x = (e.clientX - f.x) * k, y = (e.clientY - f.y) * k;
      // A tap lifts the print; only a drag moves it.
      moved.current = Math.hypot(e.clientX - f.x, e.clientY - f.y) > 8;
      if (moved.current) onMove(x, y); else setPull(null);
    },
    onPointerCancel: () => { from.current = null; setPull(null); },
  };
  /** The words on the print lead to where they are changed. */
  const editText = () => {
    setTab("text");
    // The panel for wide screens and the one for phones both have the fields; only one of them shows.
    requestAnimationFrame(() => [...document.querySelectorAll<HTMLInputElement>("[data-words] input")].find((i) => i.offsetParent)?.focus());
  };

  const motifs = <MotifPart value={motif} onChange={(m) => choose({ motiv: m === "splatter" ? m : null })} />;
  const version = <VersionPart note={standardNote ?? t("version.standard.note", { place: name })} number={number} locked={locked} before={past.length > 0}
    onNumber={(own) => { choose({ nr: own ? String(past.at(-1) ?? anyNumber()) : null, last: null }); setPast((p) => (own ? p.slice(0, -1) : number === null ? p : [...p, number])); }}
    onNew={() => { if (number !== null) setPast((p) => [...p, number]); choose({ nr: String(anyNumber()) }); }}
    onBack={() => { choose({ nr: String(past.at(-1)) }); setPast((p) => p.slice(0, -1)); }}
    onLock={() => choose({ last: locked ? null : "1" })} />;
  const colours = <PalettePart value={palette.id} onChange={(p) => choose({ farg: p === PALETTES[0].id ? null : p })} />;
  const routes = tracks.length > 0 && way !== "none" && <RoutePart tracks={tracks} chosen={track} sides={sides} onChoose={(r) => choose({ led: r === tracks[0] ? null : r.slug })} />;
  const ways = tracks.length > 0 && <WayPart way={way} colour={trail?.id ?? null} palette={palette} onWay={(w) => choose({ vag: w === "dashed" ? "streckad" : w === "none" ? "ingen" : null })} onColour={(c) => choose({ vagfarg: c })} />;
  const text = (id: string) => <TextPart id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const peaks = <NamesPart value={named} onChange={(on) => choose({ toppar: on ? "1" : null })}>{named && namesNote}</NamesPart>;
  const formats = <FormatPart value={format} onChange={(f) => choose({ format: f === "pdf" ? null : f })} />;
  const sizes = <SizePart value={size.id} onChange={(s) => choose({ storlek: s === SIZES[1].id ? null : s })} />;
  const button = (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void download()} disabled={!ready || work === "busy"} aria-busy={work === "busy"} className="dab inline-flex min-h-14 w-full items-center justify-center gap-2.5 px-6 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:opacity-60">{work === "busy" ? <><Spinner className="border-current border-t-transparent" />{t("download.busy")}</> : t("download")}</button>
      {work === "failed" ? <p role="alert" className="text-center font-semibold text-trail">{t("download.failed")}</p> : <p className="text-center text-[0.95rem] text-muted-foreground max-lg:sr-only">{t("download.free")}</p>}
    </div>
  );

  return (
    <div style={{ "--wall": `light-dark(${palette.wall[0]}, ${palette.wall[1]})` } as CSSProperties} className="relative flex h-dvh flex-col overflow-hidden bg-wall transition-colors duration-700 lg:h-auto lg:min-h-dvh">
      <h1 className="sr-only">{t("studio.preview", { place: name })}</h1>
      <header className="relative z-20 flex items-center gap-3 px-3.5 pt-[calc(0.875rem+env(safe-area-inset-top))] lg:px-5 lg:pt-5">
        <Link to="/" className="float cut hidden h-14 items-center gap-1.5 pr-5 pl-3.5 text-[1.05rem] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:inline-flex"><BackIcon />{t("studio.back")}</Link>
        <Finder floating className="flex-1 lg:max-w-[25rem]" before={<Link to="/" aria-label={t("studio.back")} className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring lg:hidden"><BackIcon /></Link>} />
        <p className="ml-auto hidden items-center gap-2.5 text-[0.95rem] lg:flex"><Beta />{t("beta.studio").replace(/^Beta\. /, "")}</p>
        <Beta className="lg:hidden" />
      </header>

      {notice && <p className="relative z-10 mx-auto mt-3 max-w-[60rem] px-4 text-center text-[0.95rem] leading-snug max-lg:hidden">{notice}</p>}
      <main className={cn("flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(17rem,19.5rem)_minmax(0,1fr)_minmax(20rem,22rem)] lg:gap-8 lg:px-8 lg:py-6 xl:px-12", crop ? "lg:items-start" : "lg:items-center")}>
        <div className="relative z-10 hidden flex-col gap-4 lg:flex">
          {crop && <Panel>{crop}</Panel>}
          <Panel><Part large title={crop ? t("own.trails") : tracks.length > 1 ? t("route.which") : t("route.one")}>{ways}{routes}{(way !== "none" || !tracks.length) && trailsNote}</Part></Panel>
          <Panel><Part large title={t("tab.text")}>{text("wide")}</Part><Part title={t("names")}>{peaks}</Part></Panel>
        </div>

        <div className={cn("@container-size flex min-h-0 flex-1 items-center justify-center p-4 lg:h-[calc(100dvh-8.5rem)] lg:min-h-[36rem] lg:p-0", crop && "lg:sticky lg:top-6 lg:h-[calc(100dvh-10rem)]")}>
          <div className="relative aspect-[5/7] w-[min(100cqw,71.4cqh)] flex-none">
            {ground && <Terrain id={ground.id} view={ground.view} load={loadLand} />}
            <div ref={paper} role="img" data-painted={ready ? "yes" : "no"} aria-label={t("studio.preview", { place: name })} className={cn("absolute inset-0 overflow-hidden bg-[#fbf9f5]", lifted && "invisible", "shadow-[0_1px_2px_var(--shade),0_30px_70px_var(--shade)]")}>
              <div className="absolute inset-0" style={pull ? { transform: `translate(${pull.x}px, ${pull.y}px)` } : undefined}>
              {now && <Paint painting={now.painting} className={cn("transition-opacity duration-300", busy && "opacity-60")} />}
              {drawn && <Drawing marks={drawn} page={PAGE} />}
              {trails && <Drawing marks={trails} page={PAGE} />}
              {names.length > 0 && <Drawing marks={names} page={PAGE} />}
              </div>
              {written && <Drawing marks={written} page={PAGE} />}
            </div>
            {!now && !failed && <p role="status" className="absolute inset-x-0 top-[38%] flex items-center justify-center gap-2.5 text-[#665a5c]"><Spinner />{t("studio.loading")}</p>}
            {failed && <div role="alert" className="absolute inset-x-[12%] top-[32%] flex flex-col items-center gap-3 text-center text-[#2f272a]"><p>{t("studio.failed")}</p><button type="button" onClick={() => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (lost) onAgain(); }} className="min-h-11 rounded-[1.4rem_1.8rem_1.5rem_1.9rem] border-[1.5px] border-current px-5 font-semibold">{t("common.tryAgain")}</button></div>}
            {ready && <button type="button" {...drag} onClick={() => { if (moved.current) moved.current = false; else lift(); }} aria-label={t("studio.lift")} title={t("studio.lift")} className={cn("absolute inset-0 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring", onMove ? "cursor-grab touch-none active:cursor-grabbing" : "cursor-zoom-in")} />}
            {written && <button type="button" onClick={editText} aria-label={t("text.edit")} title={t("text.edit")} className="absolute inset-x-[7%] top-[84%] bottom-[4%] hidden cursor-text lg:block rounded-xl hover:outline-2 hover:outline-[#8a3f2c]/40 focus-visible:outline-2 focus-visible:outline-[#8a3f2c]" />}
          </div>
        </div>

        <Panel className="relative z-10 hidden gap-5 lg:flex">
          <Part title={t("palette")}>{colours}{palette.bare && <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{t("palette.bare")}</p>}</Part>
          {!palette.bare && <><Part title={t("tab.motif")}>{motifs}</Part><Part title={t("version")}>{version}</Part></>}
          <Part title={t("size.title")}>{sizes}</Part>
          <Part title={t("format.title")}>{formats}</Part>
          {button}
        </Panel>

        <div className="float relative z-10 flex flex-col gap-3 rounded-t-[2.2rem_1.7rem] px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:hidden">
          <Tray tight label={t("tab.label")} value={tab} onChange={setTab} options={([...(crop ? ["crop" as const] : []), "colour", ...(palette.bare ? [] : ["motif" as const]), "route", "text", "size"] as const).map((id) => ({ id, label: t(`tab.${id}`) }))} />
          <div className="no-bar flex h-[11.25rem] flex-col gap-2.5 overflow-y-auto p-0.5 [&>:first-child]:mt-auto [&>:last-child]:mb-auto">
            {tab === "crop" ? <>{crop}{notice && <p className="px-1 text-[0.95rem] leading-snug">{notice}</p>}</> : tab === "motif" ? <>{motifs}{version}</> : tab === "colour" ? <>{colours}<p className="text-center text-muted-foreground">{palette.bare ? t("palette.bare") : t(`palette.${palette.id}.note`)}</p></> : tab === "route" ? <>{ways}{routes}{(way !== "none" || !tracks.length) && trailsNote}</> : tab === "text" ? <><h2 className="px-1 font-semibold">{t("names")}</h2>{peaks}{text("small")}</> : <><h2 className="px-1 font-semibold">{t("size.title")}</h2>{sizes}<h2 className="px-1 font-semibold">{t("format.title")}</h2>{formats}</>}
          </div>
          {button}
        </div>
      </main>
      {lifted && now && (
        <Preview from={place} label={t("studio.preview", { place: name })} onDown={putDown}>
          <Paint painting={fine ?? now.painting} />
          {drawn && <Drawing marks={drawn} page={PAGE} />}
          {trails && <Drawing marks={trails} page={PAGE} />}
          {names.length > 0 && <Drawing marks={names} page={PAGE} />}
          {written && <Drawing marks={written} page={PAGE} />}
        </Preview>
      )}
      {made && <Thanks file={made} size={sizeName(size)} onClose={() => setMade(null)} />}
    </div>
  );
}
