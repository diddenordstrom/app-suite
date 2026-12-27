import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import type { Motif } from "@/shared/paint";
import { paletteOf, PALETTES, TRAILS, type Way } from "@/shared/palettes";
import { bordersOf, placeOf, routePoints, type Place, type Route } from "@/shared/places";
import { PAGE, SIZES, wording } from "@/shared/print";
import { borderMarks, fading, groundMarks, LAND, land, levels, MIDDLE, onPage, trailMarks, walk } from "@/shared/scene";
import { Beta } from "../components/Beta";
import { Drawing, Paint } from "../components/Drawing";
import { Finder } from "../components/Finder";
import { BackIcon } from "../components/icons";
import { MotifPart, PalettePart, RoutePart, SizePart, TextPart, Tray, VersionPart, WayPart } from "../components/Parts";
import { Thanks } from "../components/Thanks";
import { loadGlyphs, loadGrid, useLoaded } from "../data";
import { sizeName } from "../format";
import { t } from "../i18n";
import { anyNumber } from "../number";
import type { Wish } from "../paint.worker";
import { painted, usePainting } from "../painting";
import { makePdf, save, type MadePdf } from "../pdf";
import { cn, Spinner } from "../ui";
import { useWords } from "../words";

export function StudioPage() {
  const place = placeOf(useParams().place);
  // A new place is a new page, so nothing of the one before stays.
  return place ? <Studio key={place.id} place={place} /> : <Navigate to="/" replace />;
}

/** The land around the print, in the same scale as its map, so that the print looks cut out of it. */
function Terrain({ place }: { place: Place }) {
  const far = useLoaded(`${place.id}-far`, () => loadGrid(place.id, "far"));
  const marks = useMemo(() => (far.state === "ready" ? land(place, far.value) : null), [far, place]);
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

type Tab = "motif" | "colour" | "route" | "text" | "size";
const WAYS: Record<string, Way> = { streckad: "dashed", ingen: "none" };

function Studio({ place }: { place: Place }) {
  const [query, setQuery] = useSearchParams();
  const route: Route = place.routes.find((r) => r.slug === query.get("led")) ?? place.routes[0];
  const motif: Motif = query.get("motiv") === "splatter" ? "splatter" : "height", palette = paletteOf(query.get("farg"));
  const asked = Number(query.get("nr")), number = Number.isInteger(asked) && asked >= 1 && asked <= 9999 ? asked : null, locked = number !== null && query.get("last") === "1";
  const way: Way = WAYS[query.get("vag") ?? ""] ?? "line", trail = TRAILS.find((c) => c.id === query.get("vagfarg")) ?? null, colour = trail?.hex ?? palette.trail;
  const size = SIZES.find((s) => s.id === query.get("storlek")) ?? SIZES[1];
  const choose = (what: Record<string, string | null>) => setQuery((q) => { for (const [k, v] of Object.entries(what)) if (v) q.set(k, v); else q.delete(k); return q; }, { replace: true, preventScrollReset: true });

  const [words, setWord] = useWords(place, route);
  const [tab, setTab] = useState<Tab>("motif"), [past, setPast] = useState<number[]>([]);
  const [work, setWork] = useState<"idle" | "busy" | "failed">("idle"), [made, setMade] = useState<MadePdf | null>(null);

  const glyphs = useLoaded("glyphs", loadGlyphs), near = useLoaded(`${place.id}-near`, () => loadGrid(place.id, "near")), grid = near.state === "ready" ? near.value : null;
  const wish: Wish = { place: place.id, motif, palette: palette.id, seed: number ?? place.standard, free: number !== null };
  const { now, busy, failed: spilled } = usePainting(wish, grid);
  const failed = glyphs.state === "failed" || near.state === "failed" || spilled;

  const lines = useMemo(() => (grid ? levels(grid, place.view, PAGE, MIDDLE, place.view.step) : null), [grid, place]);
  const drawn = useMemo(() => (lines && now ? [...groundMarks(lines, palette.ink, fading, now.dark), ...borderMarks(bordersOf(place.id).map((b) => onPage(place, b)), palette.ink, now.dark)] : null), [lines, now, palette, place]);
  const gone = useMemo(() => (grid ? onPage(place, walk(grid, routePoints(route.id)).points) : null), [grid, place, route]);
  const trails = useMemo(() => (gone && now ? trailMarks(gone, way, colour, palette, now.dark) : null), [gone, now, way, colour, palette]);
  const note = number === null ? t("note.standard", { palette: t(`palette.${palette.id}`) }) : t("note.own", { motif: t(`motif.${motif}`), number, palette: t(`palette.${palette.id}`) });
  const written = useMemo(() => (glyphs.state === "ready" ? wording(glyphs.value, words, palette, note) : null), [glyphs, words, palette, note]);
  const sides = useMemo(() => (grid ? Object.fromEntries(place.routes.map((r) => [r.id, walk(grid, routePoints(r.id), 60)])) : {}), [grid, place]);
  const ready = drawn && trails && written && !busy;

  const download = async () => {
    if (!ready || !grid) return;
    setWork("busy");
    try {
      const { painting } = await painted(wish, grid, size.dots / PAGE.w);
      const pdf = await makePdf([...drawn, ...trails, ...written], painting, size, words.title.trim() || place.name, `${words.title.trim() || place.name} ${t(`palette.${palette.id}`)} ${number ?? ""}`);
      save(pdf);
      setMade(pdf);
      setWork("idle");
    } catch (e) {
      console.error(e);
      setWork("failed");
    }
  };
  /** The words on the print lead to where they are changed. */
  const editText = () => {
    setTab("text");
    // The panel for wide screens and the one for phones both have the fields; only one of them shows.
    requestAnimationFrame(() => [...document.querySelectorAll<HTMLInputElement>("[data-words] input")].find((i) => i.offsetParent)?.focus());
  };

  const motifs = <MotifPart value={motif} onChange={(m) => choose({ motiv: m === "splatter" ? m : null })} />;
  const version = <VersionPart place={place} number={number} locked={locked} before={past.length > 0}
    onNumber={(own) => { choose({ nr: own ? String(past.at(-1) ?? anyNumber()) : null, last: null }); setPast((p) => (own ? p.slice(0, -1) : number === null ? p : [...p, number])); }}
    onNew={() => { if (number !== null) setPast((p) => [...p, number]); choose({ nr: String(anyNumber()) }); }}
    onBack={() => { choose({ nr: String(past.at(-1)) }); setPast((p) => p.slice(0, -1)); }}
    onLock={() => choose({ last: locked ? null : "1" })} />;
  const colours = <PalettePart value={palette.id} onChange={(p) => choose({ farg: p === PALETTES[0].id ? null : p })} />;
  const routes = <RoutePart routes={place.routes} chosen={route} sides={sides} onChoose={(r) => choose({ led: r === place.routes[0] ? null : r.slug })} />;
  const ways = <WayPart way={way} colour={trail?.id ?? null} palette={palette} onWay={(w) => choose({ vag: w === "dashed" ? "streckad" : w === "none" ? "ingen" : null })} onColour={(c) => choose({ vagfarg: c })} />;
  const text = (id: string) => <TextPart id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const sizes = <SizePart value={size.id} onChange={(s) => choose({ storlek: s === SIZES[1].id ? null : s })} />;
  const button = (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void download()} disabled={!ready || work === "busy"} aria-busy={work === "busy"} className="dab inline-flex min-h-14 w-full items-center justify-center gap-2.5 px-6 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:opacity-60">{work === "busy" ? <><Spinner className="border-current border-t-transparent" />{t("download.busy")}</> : t("download")}</button>
      {work === "failed" ? <p role="alert" className="text-center font-semibold text-trail">{t("download.failed")}</p> : <p className="text-center text-[0.95rem] text-muted-foreground max-lg:sr-only">{t("download.free")}</p>}
    </div>
  );

  return (
    <div style={{ "--wall": `light-dark(${palette.wall[0]}, ${palette.wall[1]})` } as CSSProperties} className="relative flex h-dvh flex-col overflow-hidden bg-wall transition-colors duration-700 lg:h-auto lg:min-h-dvh">
      <h1 className="sr-only">{t("studio.preview", { place: place.name })}</h1>
      <header className="relative z-20 flex items-center gap-3 px-3.5 pt-[calc(0.875rem+env(safe-area-inset-top))] lg:px-5 lg:pt-5">
        <Link to="/" className="float cut hidden h-14 items-center gap-1.5 pr-5 pl-3.5 text-[1.05rem] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:inline-flex"><BackIcon />{t("studio.back")}</Link>
        <Finder floating className="flex-1 lg:max-w-[25rem]" before={<Link to="/" aria-label={t("studio.back")} className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring lg:hidden"><BackIcon /></Link>} />
        <p className="ml-auto hidden items-center gap-2.5 text-[0.95rem] lg:flex"><Beta />{t("beta.studio").replace(/^Beta\. /, "")}</p>
        <Beta className="lg:hidden" />
      </header>

      <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(17rem,19.5rem)_minmax(0,1fr)_minmax(20rem,22rem)] lg:items-center lg:gap-8 lg:px-8 lg:py-6 xl:px-12">
        <div className="relative z-10 hidden flex-col gap-4 lg:flex">
          <Panel><Part large title={place.routes.length > 1 ? t("route.which") : t("route.one")}>{routes}{ways}</Part></Panel>
          <Panel><Part large title={t("tab.text")}>{text("wide")}</Part></Panel>
        </div>

        <div className="@container-size flex min-h-0 flex-1 items-center justify-center p-4 lg:h-[calc(100dvh-8.5rem)] lg:min-h-[36rem] lg:p-0">
          <div className="relative aspect-[5/7] w-[min(100cqw,71.4cqh)] flex-none">
            <Terrain place={place} />
            <div role="img" data-painted={ready ? "yes" : "no"} aria-label={t("studio.preview", { place: place.name })} className="absolute inset-0 bg-[#fbf9f5] shadow-[0_1px_2px_var(--shade),0_30px_70px_var(--shade)]">
              {now && <Paint painting={now.painting} className={cn("transition-opacity duration-300", busy && "opacity-60")} />}
              {drawn && <Drawing marks={drawn} page={PAGE} />}
              {trails && <Drawing marks={trails} page={PAGE} />}
              {written && <Drawing marks={written} page={PAGE} />}
            </div>
            {!now && !failed && <p role="status" className="absolute inset-x-0 top-[38%] flex items-center justify-center gap-2.5 text-[#665a5c]"><Spinner />{t("studio.loading")}</p>}
            {failed && <div role="alert" className="absolute inset-x-[12%] top-[32%] flex flex-col items-center gap-3 text-center text-[#2f272a]"><p>{t("studio.failed")}</p><button type="button" onClick={() => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (near.state === "failed") near.again(); }} className="min-h-11 rounded-[1.4rem_1.8rem_1.5rem_1.9rem] border-[1.5px] border-current px-5 font-semibold">{t("common.tryAgain")}</button></div>}
            {written && <button type="button" onClick={editText} aria-label={t("text.edit")} title={t("text.edit")} className="absolute inset-x-[7%] top-[84%] bottom-[4%] cursor-text rounded-xl hover:outline-2 hover:outline-[#8a3f2c]/40 focus-visible:outline-2 focus-visible:outline-[#8a3f2c]" />}
          </div>
        </div>

        <Panel className="relative z-10 hidden gap-5 lg:flex">
          <Part title={t("tab.motif")}>{motifs}</Part>
          <Part title={t("palette")}>{colours}</Part>
          <Part title={t("version")}>{version}</Part>
          <Part title={t("size.title")}>{sizes}</Part>
          {button}
        </Panel>

        <div className="float relative z-10 flex flex-col gap-3 rounded-t-[2.2rem_1.7rem] px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:hidden">
          <Tray tight label={t("tab.label")} value={tab} onChange={setTab} options={(["motif", "colour", "route", "text", "size"] as const).map((id) => ({ id, label: t(`tab.${id}`) }))} />
          <div className="no-bar flex h-[11.25rem] flex-col gap-2.5 overflow-y-auto p-0.5 [&>:first-child]:mt-auto [&>:last-child]:mb-auto">
            {tab === "motif" ? <>{motifs}{version}</> : tab === "colour" ? <>{colours}<p className="text-center text-muted-foreground">{t(`palette.${palette.id}.note`)}</p></> : tab === "route" ? <>{ways}{routes}</> : tab === "text" ? text("small") : <><h2 className="px-1 font-semibold">{t("size.title")}</h2>{sizes}<p className="px-1 text-[0.95rem] text-muted-foreground">{t("download.free")}</p></>}
          </div>
          {button}
        </div>
      </main>
      {made && <Thanks pdf={made} size={sizeName(size)} onClose={() => setMade(null)} />}
    </div>
  );
}
