import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { oursOf, ownPalette, paletteOf } from "@/shared/palettes";
import type { Painting } from "@/shared/paint";
import { boxOf, CLOSEST, cutOf, LYING, PHOTOS, sharpness, SOFT, UPRIGHT, type Edge, type Hung, type Work } from "@/shared/photo";
import { wording } from "@/shared/print";
import { Bench, Panel, Part } from "../components/Bench";
import { BackIcon, PhotoIcon } from "../components/icons";
import { PalettePart, TextPart, Tray } from "../components/Parts";
import { usePicks } from "../components/picks";
import { loadGlyphs, useLoaded } from "../data";
import { makeFile } from "../files";
import { paletteName, sizeName } from "../format";
import { t } from "../i18n";
import { developed, fetchPhoto, lastMark, ownMark, ownPhoto, readPhoto, setOwnPhoto } from "../photo";
import { useTitle } from "../title";
import { cn, Spinner } from "../ui";
import { useWords } from "../words";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** Counts up when the pictures are taken anew, as on the first page. */
const TAKE = "?1";

/** The button for a photo of one's own. The photo goes no further than to this page. */
export function Pick({ className, before = "" }: { className?: string; /** What was chosen for the photo that was here before, for when the same one is picked again. */ before?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle"), navigate = useNavigate();
  const take = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same one can be picked again.
    e.target.value = "";
    if (!file) return;
    setState("busy");
    try { const same = setOwnPhoto(await readPhoto(file), file); setState("idle"); navigate(`/foto/egen${same ? before : ""}`, { state: { at: Date.now() } }); } catch (err) { console.error(err); setState("failed"); }
  };
  return (
    <div className={className}>
      {/* Types that every browser reads: an iPhone then hands over its own format as one of them. */}
      <label className="dab inline-flex min-h-14 cursor-pointer items-center justify-center gap-2.5 px-7 text-lg font-semibold focus-within:outline-2 focus-within:outline-offset-3 focus-within:outline-ring">
        {state === "busy" ? <Spinner className="border-current border-t-transparent" /> : <PhotoIcon />}{t("photo.pick")}
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void take(e)} disabled={state === "busy"} className="sr-only" />
      </label>
      {state === "failed" ? <p role="alert" className="mt-2.5 font-semibold text-trail">{t("photo.unread")}</p> : <p className="mt-2.5 text-[0.95rem] text-muted-foreground">{t("photo.stays")}</p>}
    </div>
  );
}

export const Hanging = ({ className }: { className?: string }) => (
  <ul className={className}>{PHOTOS.map((p) => (
    <li key={p.id} className="w-full max-w-[21rem]">
      <Link to={`/foto/${p.id}`} aria-label={t("wall.open", { place: t(`photo.${p.id}`) })} className={`group block rounded-sm ${ring}`}>
        <span className="oak block transition-transform duration-300 motion-safe:group-hover:-translate-y-1.5"><img src={`/wall/foto-${p.id}.webp${TAKE}`} alt="" width={700} height={980} loading="lazy" className="block h-auto w-full bg-[#fbf9f5]" /></span>
        <span className="mt-5 block font-display text-[1.5rem] leading-tight font-medium tracking-[-0.01em]">{t(`photo.${p.id}`)}</span>
      </Link>
    </li>
  ))}</ul>
);

/** Ours, and the way to one's own. */
export function Photos() {
  useTitle(t("photo.title"));
  const gone = (useLocation().state as { gone?: string } | null)?.gone;
  return (
    <main className="mx-auto flex min-h-dvh max-w-[72rem] flex-col px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-16 sm:px-10 sm:pt-6">
      <Link to="/" className={`-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl px-2 font-semibold ${ring}`}><BackIcon />{t("studio.back")}</Link>
      <h1 className="mt-8 max-w-[12em] font-display text-[2.75rem] leading-none font-medium tracking-[-0.035em] text-balance sm:mt-12 sm:text-[4.5rem]">{t("photo.title")}</h1>
      <p className="mt-5 max-w-[38rem] text-lg leading-snug sm:text-xl">{t("photo.lead")}</p>
      {gone !== undefined && <p role="status" className="mt-8 max-w-[38rem] rounded-[1.3rem_1.6rem_1.4rem_1.7rem] bg-muted px-5 py-4 leading-snug">{t(lastMark() ? "photo.gone" : "photo.elsewhere")}</p>}
      <Pick className="mt-8" before={gone} />
      <h2 className="mt-14 mb-6 font-display text-[2rem] leading-tight font-medium tracking-tight">{t("photo.ours")}</h2>
      <Hanging className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3" />
    </main>
  );
}

export function PhotoPage() {
  const { id } = useParams(), { search } = useLocation(), hung = PHOTOS.find((p) => p.id === id);
  if (hung) return <PhotoStudio key={hung.id} hung={hung} />;
  if (id !== "egen") return <Navigate to="/foto" replace />;
  return ownPhoto() ? <PhotoStudio key={ownMark()} hung={null} /> : <Navigate to="/foto" replace state={{ gone: search }} />;
}

type Tab = "crop" | "colour" | "edge" | "size";
const EDGES: Record<string, Edge> = { tonad: "faded", splatter: "splatter" };

function PhotoStudio({ hung }: { hung: Hung | null }) {
  const name = hung ? t(`photo.${hung.id}`) : t("photo.nameless");
  const { query, choose, number, format, size, phone, night, lit, parts, sizesFor } = usePicks({ standardNote: t(hung ? "photo.standard" : "photo.standard.own"), first: hung?.size });
  const lying = !phone && query.get("liggande") === "1", sheet = lying ? LYING : UPRIGHT, edge: Edge = EDGES[query.get("kant") ?? ""] ?? "straight", box = boxOf(sheet, edge);
  const own = !oursOf(query.get("farg")) && !ownPalette(query.get("farg")), day = paletteOf(query.get("farg")), palette = lit(day);
  const loaded = useLoaded(`photo-${hung?.id ?? "egen"}`, () => (hung ? fetchPhoto(hung.id) : Promise.resolve(ownPhoto()!))), again = loaded.again;
  // Another photo can be picked while this page is open.
  const photo = hung ? (loaded.state === "ready" ? loaded.value : null) : ownPhoto();
  const num = (k: string, or: number) => { const v = query.get(k), n = Number(v); return v && Number.isFinite(n) ? n : or; };
  const [mx, my] = hung?.mid ?? [0.5, 0.5], x = num("x", mx), y = num("y", my), zoom = num("zoom", 1);
  const cut = useMemo(() => (photo ? cutOf(photo, box, { x, y, zoom }) : null), [photo, box, x, y, zoom]);
  const seed = number ?? hung?.standard ?? 9;
  const work = (perCm: number): Work => ({ sheet, edge, palette: own ? null : day, seed, perCm, paper: palette.night?.paper });

  const glyphs = useLoaded("glyphs", loadGlyphs), [words, setWord, , ownWords] = useWords(`foto:${hung?.id ?? `egen:${ownMark()}`}`, hung ? name : "", hung ? t(`photo.${hung.id}.under`) : "");
  const [now, setNow] = useState<{ key: string; photo: ImageBitmap; painting: Painting; page: typeof sheet.page } | null>(null), [spilled, setSpilled] = useState(false);
  const key = JSON.stringify([lying, edge, own ? null : palette.id, edge === "straight" ? 0 : seed, cut, night]);
  useEffect(() => {
    if (!photo || !cut) return;
    let here = true;
    const soon = setTimeout(() => { developed(photo, cut, work(18)).then((painting) => here && setNow({ key, photo, painting, page: sheet.page }), (e: unknown) => { console.error(e); if (here) setSpilled(true); }); }, 30);
    return () => { here = false; clearTimeout(soon); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says all that is developed
  }, [key, photo]);

  const written = useMemo(() => (glyphs.state === "ready" ? wording(glyphs.value, words, palette, own ? "Röse" : t("note.standard", { palette: paletteName(palette) }), "", sheet.rows) : null), [glyphs, words, palette, own, sheet]);
  // A page that has been turned has nothing on it until the photo has been developed for it.
  const shown = now && now.page === sheet.page && now.photo === photo ? now.painting : null, busy = now !== null && (now.key !== key || now.photo !== photo), ready = !!(shown && written && !busy);
  const paper = lying ? { ...size, w: size.h, h: size.w } : size, dots = size.dots / 50, soft = !phone && cut && sharpness(cut, box, sheet.page, paper.w) < SOFT;
  const make = async () => {
    const painting = await developed(photo!, cut!, work(dots)), title = words.title.trim() || name;
    return makeFile(format, { marks: written!, painting, bare: false, paper: palette.night?.paper, size: paper, page: sheet.page, title, name: title });
  };
  const goTo = useCallback((c: { x: number; y: number; zoom: number }) => choose({ x: c.x.toFixed(4), y: c.y.toFixed(4), zoom: c.zoom > 1.001 ? c.zoom.toFixed(3) : null }), [choose]);
  const move = (dx: number, dy: number) => {
    if (!photo || !cut) return false;
    const next = cutOf(photo, box, { ...cut.crop, x: cut.crop.x - (dx * cut.w) / box.w / photo.width, y: cut.crop.y - (dy * cut.h) / box.h / photo.height });
    // At the end of the photo there is nothing more to show, and it goes back to where it was.
    if (Math.hypot(next.x - cut.x, next.y - cut.y) < 1) return false;
    goTo(next.crop);
    return true;
  };
  const closer = (by: number) => { if (photo && cut) goTo(cutOf(photo, box, { ...cut.crop, zoom: cut.crop.zoom * by }).crop); };

  const [tab, setTab] = useState<Tab | "text">("crop");
  const small = cn("rim min-h-11 flex-1 px-3 font-semibold disabled:opacity-40", ring);
  const crop = (
    <div className="flex flex-col gap-2.5">
      {!phone && <Tray label={t("photo.way")} value={lying ? "lying" : "upright"} onChange={(v) => choose({ liggande: v === "lying" ? "1" : null })} options={[{ id: "upright", label: t("photo.upright") }, { id: "lying", label: t("photo.lying") }]} />}
      <div className="flex gap-2"><button type="button" onClick={() => closer(1.25)} disabled={!cut || cut.crop.zoom >= CLOSEST} className={small}>{t("own.in")}</button><button type="button" onClick={() => closer(1 / 1.25)} disabled={!cut || cut.crop.zoom <= 1} className={small}>{t("own.out")}</button></div>
      <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{t("own.drag")}<span className="max-lg:hidden"> {t("own.keys")}</span></p>
    </div>
  );
  const edges = <>
    <Tray label={t("photo.edge")} value={edge} onChange={(e) => choose({ kant: e === "faded" ? "tonad" : e === "splatter" ? e : null })} options={(["straight", "faded", "splatter"] as const).map((id) => ({ id, label: t(`photo.edge.${id}`) }))} />
    {edge === "splatter" && parts.version}
  </>;
  const colours = <>
    <Tray label={t("palette")} value={own ? "own" : "mixed"} onChange={(v) => choose({ farg: v === "own" ? null : palette.id })} options={[{ id: "own", label: t("photo.colours.own") }, { id: "mixed", label: t("photo.colours.mixed") }]} />
    {!own && <PalettePart value={palette.id} onChange={(p) => choose({ farg: p })} />}
  </>;
  const text = (id: string) => <TextPart written={ownWords} id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const sizes = <>{sizesFor(written ?? [])}{soft && <p role="status" className="px-1 text-[0.95rem] leading-snug font-semibold">{t("photo.soft", { size: sizeName(paper) })}</p>}</>;
  const head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;

  return (
    <Bench<Tab> place={name} palette={palette} page={sheet.page} painting={shown} layers={[]} written={shown && written} busy={busy} ready={ready} sorry={t("photo.failed")}
      failed={loaded.state === "failed" || glyphs.state === "failed" || spilled} onAgain={() => { if (spilled) location.reload(); if (loaded.state === "failed") again(); if (glyphs.state === "failed") glyphs.again(); }}
      fine={() => developed(photo!, cut!, work(34))} make={make} size={paper} onMove={move}
      left={<>
        <Panel><Part large title={t("own.crop")}>{crop}</Part></Panel>
        <Panel><Part large title={t("tab.text")}>{text("wide")}</Part></Panel>
      </>}
      right={<>
        <Part title={t("photo.colours")}>{colours}</Part>
        <Part title={t("photo.edge")}>{edges}</Part>
        <Part title={t("size.title")}>{sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab} onTab={setTab} tabs={[
        { id: "crop", label: t("tab.crop"), body: crop },
        { id: "colour", label: t("tab.colour"), body: colours },
        { id: "edge", label: t("photo.edge"), body: edges },
        { id: "text", label: t("tab.text"), body: text("small") },
        { id: "size", label: t("tab.size"), body: <>{head(t("size.title"))}{sizes}{head(t("format.title"))}{parts.formats}</> },
      ]} />
  );
}
