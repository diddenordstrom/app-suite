import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Mark } from "@/shared/draw";
import type { Frame } from "@/shared/edge";
import type { Grid } from "@/shared/heights";
import { nightOf } from "@/shared/night";
import { nameMarks } from "@/shared/names";
import type { Dark, Painting, Pieces } from "@/shared/paint";
import { isOurs, paletteOf, PALETTES, type Palette } from "@/shared/palettes";
import { BOARD_LYING, BOARD_STANDING, BOARD_VIEW, boardDates, boardMarks, boardNames, coast, countryMarks, dealt, MAP_LYING, MAP_STANDING, parkMarks, PARKS_STANDARD, pinned, piecesOf, unpainted } from "@/shared/parks";
import type { View } from "@/shared/places";
import { CREDIT, wording, type Rows } from "@/shared/print";
import { missing, type Glyphs } from "@/shared/text";
import { Bench, Panel, Part } from "../components/Bench";
import { keptPalette, LinkNote, NamesPart, TextPart, Tray } from "../components/Parts";
import { Dabs } from "../components/Dabs";
import { usePicks } from "../components/picks";
import { loadAlone, loadCountry, loadGlyphs, useLoaded } from "../data";
import { makeFile } from "../files";
import { paletteName, paletteNote } from "../format";
import { locale, t } from "../i18n";
import type { Wish } from "../paint.worker";
import { painted, usePainting } from "../painting";
import { anyNumber } from "../number";
import { cn } from "../ui";
import { useParkTexts, useVisits, useWords } from "../words";

export const PARKS = "/nationalparker";
/** Counts up when the pictures are taken anew, as on the first page. */
const TAKE = "?2";

/** What a park is called in the address. */
const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z]+/g, "");
/** What stands under the names instead of the year and size. Without a date there is a line to write it on; without a text the year and size are still there. */
interface Own { texts: readonly string[]; dates: boolean }
/** One way to show the parks: what is painted, and what is drawn on it. */
interface Scene {
  id: string; frame: Frame; rows: Rows; view: View; ground: Grid | Pieces;
  /** Set when they are shown one by one. */
  alone?: { pieces: Pieces; names: readonly string[] };
  /** `each` has a palette for every park, when they are shown one by one. */
  lines: (palette: Palette, dark: Dark | null, each: readonly Palette[]) => Mark[];
  parks: (colour: string) => Mark[];
  names: (glyphs: Glyphs, palette: Palette, painting: Painting | null, own: Own | null) => Mark[];
}
async function loadScene(alone: boolean, lying: boolean): Promise<Scene> {
  const id = `parks-${alone ? "alone" : "map"}-${lying ? "lying" : "standing"}`;
  if (alone) {
    const { parks, grids } = await loadAlone(), board = lying ? BOARD_LYING : BOARD_STANDING, pieces = piecesOf(parks, grids, board);
    return {
      id, frame: board.frame, rows: board.rows, view: BOARD_VIEW, ground: pieces, alone: { pieces, names: parks.map((p) => p.name) }, parks: () => [], lines: (_, dark, each) => boardMarks(pieces, parks, each, dark),
      names: (glyphs, palette, _, own) => [...boardNames(glyphs, parks, pieces, board, palette, (p, i) => own && (own.dates || own.texts[i].trim()) ? null : t("parks.one", { year: String(p.year), size: p.km2.toLocaleString(locale) })), ...(own ? boardDates(glyphs, pieces, board, palette, own.texts, own.dates) : [])],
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
  const { query, choose, motif, palette, day, night, number, trailOn, format, size, phone, parts, sizesFor } = usePicks({ standardNote: t("parks.standard") });
  const alone = query.get("visa") === "alla", lying = !phone && query.get("liggande") === "1", key = `${alone}-${lying}`;
  const loaded = useLoaded(key, () => loadScene(alone, lying)), glyphs = useLoaded("glyphs", loadGlyphs), scene = loaded.state === "ready" ? loaded.value : null;
  // One by one they can have several palettes, and say when one was there or something else.
  const [visits, setVisit] = useVisits(), [texts, setText] = useParkTexts(), list = scene?.alone ?? null, dated = alone && query.get("rad") === "datum", texted = alone && query.get("rad") === "text", seen = dated && query.get("besokta") === "1";
  const been = Object.values(visits).filter((v) => v.trim()).length;
  const mix = useMemo(() => (alone ? (query.get("farger")?.split(",").map(paletteOf) ?? null) : null), [alone, query]), deal = Number(query.get("blanda")) || 1;
  const chosen = useMemo(() => Object.fromEntries((query.get("park") ?? "").split(",").filter(Boolean).map((p) => { const [k, ...id] = p.split("."); return [k, id.join(".")]; })), [query]);
  // One that has been given a palette keeps it, whatever the others have.
  const own = !!list?.names.some((n) => chosen[slug(n)]), many = !!mix || own;
  const palettes = useMemo(() => (list ? (mix ? dealt(list.pieces, mix, deal) : list.names.map(() => day)).map((p, i) => (chosen[slug(list.names[i])] ? paletteOf(chosen[slug(list.names[i])]) : p)) : []), [list, mix, deal, chosen, day]);
  const wet = list?.names.map((n) => !seen || !!visits[n]?.trim()).join() ?? "", each = useMemo(() => palettes.map((p, i) => (wet.split(",")[i] === "true" ? p : unpainted(p))).map((p) => (palette.night ? nightOf(p, palette.night.paper) : p)), [palettes, wet, palette]);
  const name = t("parks.title"), [words, setWord, , ownWords] = useWords("nationalparker", name, dated && been ? t("parks.been", { been, count: 31 }) : t("parks.under", { count: 31 })), [tab, setTab] = useState<"parks" | "list" | "colour" | "motif" | "text" | "size">("parks");
  // Here the names are what one is after, so they are there until taken away.
  const named = query.get("toppar") !== "0", colour = trailOn(palette), paper = lying ? { ...size, w: size.h, h: size.w } : size;

  const wish: Wish | null = scene && { ground: scene.id, view: scene.view, motif, palette: palette.id, seed: number ?? PARKS_STANDARD, free: number !== null, night: palette.night?.paper, page: scene.frame, ...(list && (many || seen) && { each: each.map((p, i) => [p.id, wet.split(",")[i] === "true"] as const) }) };
  const { now, ground, busy, failed: spilled } = usePainting(wish, scene?.ground ?? null);
  // While another way to show them is being painted, the one before isn't drawn on.
  const fits = scene && ground === scene.id ? now : null;
  const drawn = useMemo(() => (scene && fits ? scene.lines(palette, fits.dark, each) : null), [scene, fits, palette, each]);
  const parks = useMemo(() => scene?.parks(colour) ?? null, [scene, colour]);
  const kept = dated ? visits : texted ? texts : null, setKept = dated ? setVisit : setText;
  const rows = useMemo<Own | null>(() => (kept && list ? { texts: list.names.map((n) => kept[n] ?? ""), dates: dated } : null), [kept, list, dated]);
  const names = useMemo(() => (named && scene && fits && glyphs.state === "ready" ? scene.names(glyphs.value, palette, palette.bare && !night ? null : fits.painting, rows) : []), [named, scene, fits, glyphs, palette, night, rows]);
  const note = many ? (number === null ? "Röse" : t("note.several", { motif: t(`motif.${motif}`), number })) : palette.bare || number === null ? t("note.standard", { palette: paletteName(palette) }) : t("note.own", { motif: t(`motif.${motif}`), number, palette: paletteName(palette) });
  const written = useMemo(() => (glyphs.state === "ready" && scene ? wording(glyphs.value, words, palette, note, CREDIT, scene.rows) : null), [glyphs, scene, words, palette, note]);

  const sizes = sizesFor([...names, ...(written ?? [])]);
  const make = async () => {
    const { painting } = await painted(wish!, scene!.ground, size.dots / 50), title = words.title.trim() || name;
    return makeFile(format, { marks: [...drawn!, ...parks!, ...names, ...written!], painting, bare: many ? each.every((p) => p.bare) : !!palette.bare, paper: palette.night?.paper, size: paper, page: scene!.frame, title, name: `${title} ${many ? "" : paletteName(palette)} ${number ?? ""}` });
  };
  const again = () => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (loaded.state === "failed") loaded.again(); };

  const head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;
  const text = (id: string) => <TextPart written={ownWords} id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const shown = <NamesPart label={t("parks.names")} value={named} onChange={(on) => choose({ toppar: on ? null : "0", ...(!on && texted && { rad: null }) })} />;
  const ways = <>
    <Tray label={t("tab.parks")} value={alone ? "alone" : "map"} onChange={(v) => choose({ visa: v === "alone" ? "alla" : null })} options={[{ id: "map", label: t("parks.map") }, { id: "alone", label: t("parks.alone") }]} />
    {!phone && <Tray label={t("photo.way")} value={lying ? "lying" : "upright"} onChange={(v) => choose({ liggande: v === "lying" ? "1" : null })} options={[{ id: "upright", label: t("photo.upright") }, { id: "lying", label: t("photo.lying") }]} />}
  </>;
  const said = "px-1 text-[0.95rem] leading-snug text-muted-foreground", ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
  // Ours, and those of one's own that are on the print or were made last.
  const mine = [...(mix ?? []), ...Object.values(chosen).map(paletteOf), day, keptPalette()].filter((p): p is Palette => !!p && !isOurs(p.id)), choices = [...PALETTES, ...mine.filter((p, i) => mine.findIndex((o) => o.id === p.id) === i)];
  const had = useRef<readonly Palette[] | null>(null);
  const setMix = (next: readonly Palette[]) => choose({ farger: choices.filter((c) => next.some((n) => n.id === c.id)).map((c) => c.id).join(",") });
  const colours = !alone ? parts.colours : <>
    <Tray label={t("several.colours")} value={mix ? "mixed" : "same"} onChange={(v) => { if ((v === "mixed") !== !!mix) { if (v === "mixed") setMix(had.current ?? PALETTES.filter((p) => !p.bare)); else { had.current = mix; choose({ farger: null }); } } }} options={[{ id: "same", label: t("several.same") }, { id: "mixed", label: t("parks.mixed") }]} />
    {!mix ? parts.colours : <>
      <div role="group" aria-label={t("parks.mix")} className="grid auto-cols-fr grid-flow-col gap-0.5">{choices.map((p) => {
        const on = mix.some((m) => m.id === p.id);
        return <button key={p.id} type="button" aria-pressed={on} aria-label={paletteName(p)} title={paletteName(p)} disabled={on && mix.length === 1} onClick={() => setMix(on ? mix.filter((m) => m.id !== p.id) : [...mix, p])} className={cn("inline-flex min-h-12 items-center justify-center rounded-[1rem_1.3rem_1.1rem_1.4rem]", ring, on ? "bg-muted shadow-[inset_0_0_0_2px_var(--primary)]" : "opacity-45 hover:bg-muted hover:opacity-100")}><Dabs palette={p} className="h-8 w-10 max-w-full" /></button>;
      })}</div>
      <div className="flex items-center gap-3"><p className={cn(said, "flex-1")}>{t("parks.mix.note")}</p><button type="button" disabled={mix.length < 2} onClick={() => choose({ blanda: String(anyNumber()) })} className={cn("rim min-h-11 shrink-0 px-4 font-semibold disabled:opacity-40", ring)}>{t("parks.deal")}</button></div>
    </>}
    <p className={said}>{t("parks.each.note")}</p>
  </>;
  const setPark = (k: string, id: string) => choose({ park: Object.entries({ ...chosen, [k]: id }).filter(([, v]) => v).map((e) => e.join(".")).join(",") || null });
  const lost = rows && glyphs.state === "ready" ? missing(glyphs.value, rows.texts.join("")) : [];
  const checklist = (id: string) => alone && <>
    {head(t("parks.row"))}
    {/* It stands with the names, so asking for it asks for them too. */}
    <Tray tight label={t("parks.row")} value={dated ? "dates" : texted ? "text" : "facts"} onChange={(v) => choose({ rad: v === "dates" ? "datum" : v === "text" ? v : null, ...(v !== "dates" && { besokta: null }), ...(v !== "facts" && { toppar: null }) })} options={[{ id: "facts", label: t("parks.row.facts") }, { id: "dates", label: t("parks.row.dates") }, { id: "text", label: t("parks.row.text") }]} />
    {kept && <p className={said}>{t(dated ? "parks.dates.note" : "parks.text.note")}</p>}
    {dated && <Tray label={t("parks.paint")} value={seen ? "seen" : "all"} onChange={(v) => choose({ besokta: v === "seen" ? "1" : null })} options={[{ id: "all", label: t("parks.paint.all") }, { id: "seen", label: t("parks.paint.seen") }]} />}
    {list && <>
      <div className="flex min-h-11 items-center justify-between gap-3">{head(t("parks.palettes"))}{own ? <button type="button" onClick={() => choose({ park: null })} className={cn("min-h-11 rounded-xl px-1 font-semibold underline underline-offset-3", ring)}>{t("parks.reset")}</button> : dated && <span className="px-1 text-[0.95rem] text-muted-foreground">{t("parks.count", { been, count: list.names.length })}</span>}</div>
      <ul className="no-bar -mx-1 flex flex-col gap-1.5 p-1 lg:max-h-[24rem] lg:overflow-y-auto">{list.names.map((n, i) => {
        const field = `${id}-park-${i}`, called = <label htmlFor={field} className={cn("min-w-0 flex-1 pl-1 leading-tight hyphens-auto lg:text-[0.9rem] lg:tracking-tight", kept?.[n]?.trim() && "font-semibold")}>{n}</label>;
        const write = kept && <input id={field} value={kept[n] ?? ""} maxLength={dated ? 18 : 36} autoComplete="off" placeholder={t(dated ? "parks.date.hint" : "parks.text.hint")} onChange={(e) => setKept(n, e.target.value)} className={cn("h-11 rounded-[1rem_1.2rem_1rem_1.3rem] border-[1.5px] border-edge bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus:border-ring focus:shadow-[0_0_0_1px_var(--ring)]", dated ? "w-[8.2rem] shrink-0 lg:w-[7.1rem] lg:px-2 lg:text-sm" : "min-w-0 flex-1 lg:text-[0.95rem]")} />;
        const colour = (
          <span className={cn("relative inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-[1rem_1.2rem_1rem_1.3rem] border-[1.5px] focus-within:outline-2 focus-within:outline-ring hover:bg-muted", chosen[slug(n)] ? "border-primary" : "border-border")}>
            <Dabs palette={palettes[i]} className="h-7 w-9" />
            <select {...(kept ? {} : { id: field })} aria-label={t("several.paletteOf", { place: n })} title={t("several.paletteOf", { place: n })} value={chosen[slug(n)] ?? ""} onChange={(e) => setPark(slug(n), e.target.value)} className="absolute inset-0 size-full cursor-pointer text-base opacity-0"><option value="">{t(mix ? "parks.dealt" : "parks.asAll")}</option>{choices.map((p) => <option key={p.id} value={p.id}>{paletteName(p)}</option>)}</select>
          </span>
        );
        // A text needs more room than a date, so it has a row to itself.
        return <li key={n} className={texted ? "flex flex-col gap-1 pb-1" : "flex items-center gap-2 lg:gap-1"}>{called}{texted ? <span className="flex items-center gap-1.5">{write}{colour}</span> : <>{write}{colour}</>}</li>;
      })}</ul>
      {lost.length > 0 && <p role="status" className="px-1 text-[0.95rem] leading-snug">{t("text.missing", { letters: lost.join(" ") })}</p>}
      {rows?.texts.some((v) => v.trim()) && <LinkNote />}
    </>}
  </>;
  const flat = !many && palette.bare;
  const about = <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{t(alone ? "parks.aboutAlone" : "parks.about")}</p>;
  return (
    <Bench place={name} palette={palette} page={scene?.frame ?? (lying ? MAP_LYING : MAP_STANDING).frame} painting={fits?.painting ?? null} layers={[drawn, parks, names]} written={written}
      busy={busy} ready={!!(drawn && parks && written && !busy)} failed={glyphs.state === "failed" || loaded.state === "failed" || spilled} sorry={t("parks.failed")} onAgain={again}
      fine={() => painted(wish!, scene!.ground, 34).then((p) => p.painting)} make={make} size={paper} tall={alone}
      left={<>
        <Panel><Part large title={t("tab.parks")}>{ways}{about}<Part title={t("parks.names")}>{shown}</Part>{!alone && <Part title={t("parks.colour")}>{parts.trail}</Part>}</Part></Panel>
        {alone && <Panel><Part large title={t("parks.each")}>{checklist("wide")}</Part></Panel>}
        <Panel><Part large title={t("tab.text")}>{text("wide")}</Part></Panel>
      </>}
      right={<>
        <Part title={t("palette")}>{colours}</Part>
        {!flat && <><Part title={t("tab.motif")}>{parts.motif}</Part><Part title={t("version")}>{parts.version}</Part></>}
        <Part title={t("size.title")}>{sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab === "motif" && flat ? "colour" : tab === "list" && !alone ? "parks" : tab} onTab={setTab} tabs={[
        { id: "parks", label: t("tab.parks"), body: <>{ways}{about}{head(t("parks.names"))}{shown}{!alone && <>{head(t("parks.colour"))}{parts.trail}</>}</> },
        ...(alone ? [{ id: "list" as const, label: t("tab.list"), body: checklist("small") }] : []),
        { id: "colour", label: t("tab.colour"), body: <>{colours}{!mix && <p className="text-center text-muted-foreground">{palette.bare ? t("palette.bare") : paletteNote(palette)}</p>}</> },
        ...(flat ? [] : [{ id: "motif" as const, label: t("tab.motif"), body: <>{parts.motif}{parts.version}</> }]),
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
        {([["", "nationalparker"], ["?visa=alla&farger=utter,isbjorn,padda,rav,humla", "nationalparker-alla"]] as const).map(([how, picture]) => <Link key={picture} to={`${PARKS}${how}`} aria-label={`${t("wall.open", { place: t("parks.title") })}: ${t(how ? "parks.alone" : "parks.map")}`} className={`block rounded-sm ${ring}`}><span className="oak block transition-transform duration-300 motion-safe:hover:-translate-y-1.5"><img src={`/wall/${picture}.webp${TAKE}`} alt="" width={700} height={980} loading="lazy" className="block h-auto w-full bg-[#fbf9f5]" /></span></Link>)}
      </div>
    </section>
  );
}
