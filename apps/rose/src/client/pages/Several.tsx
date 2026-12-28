import { useEffect, useMemo, useState } from "react";
import { bordersOf, PLACES, routePoints, WALL, type Place, type Route } from "@/shared/places";
import { isOurs, paletteOf, PALETTES, type Palette } from "@/shared/palettes";
import type { Grid } from "@/shared/heights";
import { nameMarks } from "@/shared/names";
import { nightOf } from "@/shared/night";
import type { Painting } from "@/shared/paint";
import { LONGEST, PAGE } from "@/shared/print";
import { borderMarks, fading, groundMarks, levels, linesOn, MIDDLE, onPage, trailMarks, walk } from "@/shared/scene";
import { bolder, FEWEST, MOST, moved, namesUp, severalWords, sparser, spotsFor, together } from "@/shared/several";
import { missing } from "@/shared/text";
import { Bench, Panel, Part } from "../components/Bench";
import { Dabs } from "../components/Dabs";
import { CloseIcon, UpIcon } from "../components/icons";
import { Field, keptPalette, LinkNote, SamiPart, Tray } from "../components/Parts";
import { usePicks } from "../components/picks";
import { Terrain } from "../components/Workshop";
import { loadGlyphs, loadGrid, useLoaded } from "../data";
import { makeFile } from "../files";
import { factsOf, paletteName, underOf } from "../format";
import { locale, t } from "../i18n";
import type { Wish } from "../paint.worker";
import { painted, type Painted } from "../painting";
import { cn } from "../ui";
import { useRows, useWords } from "../words";

interface Walked { place: Place; route: Route }
const keyOf = (w: Walked) => (w.route === w.place.routes[0] ? w.place.id : `${w.place.id}.${w.route.slug}`);
const ALL: readonly Walked[] = PLACES.flatMap((place) => place.routes.map((route) => ({ place, route })));
const PARTS = PLACES.filter((p) => p.part);
export const WHOLE = `/flera?berg=${PARTS.map((p) => p.id).join(",")}&farg=isbjorn`;

/** Those in the address, and more until there are enough. */
function walkedOf(list: string | null): Walked[] {
  const out = (list ?? "").split(",").flatMap((k) => ALL.find((w) => keyOf(w) === k) ?? []).slice(0, MOST);
  for (const w of ALL) { if (out.length >= FEWEST) break; if (!w.place.part && !out.some((o) => o.place === w.place)) out.push(w); }
  return out;
}

type Tab = "walks" | "colour" | "motif" | "route" | "size";
/** What is on the paper now, with all it was made of, so that nothing is mixed up while the next is being painted. */
interface Now { key: string; walks: Walked[]; palettes: Palette[]; grids: Grid[]; done: Painted[]; whole: Painting }
const COUNTS = { 2: "several.2", 3: "several.3", 4: "several.4" } as const;
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function Several() {
  const { query, choose, motif, day: palette, lit, number, way, trailOn, named, sami, format, size, parts, sizesFor } = usePicks({ standardNote: t("several.standard") });
  const list = query.get("berg"), walks = useMemo(() => walkedOf(list), [list]), keys = walks.map(keyOf);
  const own = query.get("farger")?.split(",") ?? null, palettes = walks.map((_, i) => (own ? paletteOf(own[i] ?? null) : palette)), mixed = own !== null, paper = lit(palettes[0]).night?.paper;
  const setWalks = (next: Walked[], colours: readonly Palette[] = palettes) => choose({ berg: next.map(keyOf).join(","), ...(mixed && { farger: colours.map((p) => p.id).join(",") }) });

  // The parts of a long trail, one after another, are that trail.
  const inRow = walks.every((w, i) => w.place.part && (!i || PARTS.indexOf(w.place) === PARTS.indexOf(walks[i - 1].place) + 1));
  const [from] = walks[0].place.name.split(" – "), to = walks[walks.length - 1].place.name.split(" – ").at(-1);
  const title = inRow ? "Kungsleden" : t(COUNTS[walks.length as 2 | 3 | 4]), km = Math.round(walks.reduce((sum, w) => sum + w.route.km, 0));
  const under = inRow ? t("words.under", { route: `${from} – ${to}`, km: km.toLocaleString(locale) }) : "";
  const [words, setWord, , ownWords] = useWords(`flera:${inRow ? "kungsleden" : "egna"}`, title, under), [rows, setRow] = useRows();
  const [tab, setTab] = useState<Tab | "text">("walks");

  const glyphs = useLoaded("glyphs", loadGlyphs), ids = walks.map((w) => w.place.id), heights = useLoaded(ids.join(), () => Promise.all(ids.map((id) => loadGrid(id, "near"))));
  const wishes = walks.map((w, i): Wish => ({ ground: w.place.id, view: w.place.view, motif, palette: palettes[i].id, seed: number === null ? w.place.standard : ((number + i * 2417 - 1) % 9999) + 1, free: number !== null, night: paper }));
  /** All of them painted, `perCm` dots to a centimetre of the whole page. */
  const paintAll = async (grids: readonly Grid[], perCm: number) => {
    const spots = spotsFor(wishes.length), done = await Promise.all(wishes.map((w, i) => painted(w, grids[i], perCm * spots[i].s)));
    return { done, whole: together(done.map(({ painting }, i) => ({ painting, spot: spots[i] })), perCm, paper) };
  };
  const [now, setNow] = useState<Now | null>(null), [spilled, setSpilled] = useState(false), key = JSON.stringify([keys, wishes]);
  useEffect(() => {
    if (heights.state !== "ready") return;
    let here = true;
    const grids = heights.value, soon = setTimeout(() => {
      paintAll(grids, 20).then((made) => here && setNow({ key, walks, palettes: palettes.map((p) => (paper ? nightOf(p, paper) : p)), grids, ...made }), (e: unknown) => { console.error(e); if (here) setSpilled(true); });
    }, 30);
    return () => { here = false; clearTimeout(soon); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says all that is painted
  }, [key, heights.state]);

  const drawn = useMemo(() => now && now.walks.map(({ place, route }, i) => {
    const spot = spotsFor(now.walks.length)[i], view = place.view, paint = now.palettes[i], { dark } = now.done[i], up = bolder(spot.s), by = linesOn(paint, dark);
    const lines = groundMarks(levels(now.grids[i], view, PAGE, MIDDLE, view.step * sparser(spot.s)), by.ink, fading, by.dark, by.strength, 0.032 * up * by.pen);
    const borders = borderMarks(bordersOf(place.id).map((b) => onPage(view, b)), by.ink, dark, up);
    return { ground: moved([...lines, ...borders], spot), gone: onPage(view, walk(now.grids[i], routePoints(route.id)).points), spot, up };
  }), [now]);
  const ground = useMemo(() => drawn?.flatMap((d) => d.ground) ?? null, [drawn]);
  const trails = now && drawn && drawn.flatMap((d, i) => moved(trailMarks(d.gone, way, trailOn(now.palettes[i]), now.palettes[i], now.done[i].dark, true, d.up), d.spot));
  const names = now && drawn && named && glyphs.state === "ready" ? drawn.flatMap((d, i) => {
    const { place } = now.walks[i], paint = now.palettes[i];
    return moved(nameMarks(glyphs.value, place.peaks.map((p) => ({ name: (sami && p.sami) || p.name, at: onPage(place.view, [[p.x, p.y]])[0] })), paint.bare && !paint.night ? null : now.done[i].painting, paint, way === "none" ? [] : [d.gone], 4, namesUp(d.spot.s)), d.spot);
  }) : [];
  const same = !mixed || palettes.every((p) => p.id === palettes[0].id);
  const note = [number === null || palettes.every((p) => p.bare) ? "Röse" : t("note.several", { motif: t(`motif.${motif}`), number }), same && paletteName(palettes[0])].filter(Boolean).join(" · ");
  const written = now && glyphs.state === "ready" ? severalWords(glyphs.value, words.title, words.under, now.walks.map((w, i) => ({ name: (sami && w.place.sami) || w.place.name, under: way === "none" ? "" : w.place.part ? factsOf(w.route) : underOf(w.route), own: rows[keyOf(w)] ?? "", palette: now.palettes[i] })), note) : null;
  const busy = now !== null && now.key !== key, ready = !!(now && drawn && written && !busy);

  const sizes = sizesFor([...names, ...(written ?? [])]);
  const make = async () => {
    const { whole } = await paintAll(now!.grids, size.dots / PAGE.w), name = words.title.trim() || title;
    return makeFile(format, { marks: [...ground!, ...trails!, ...names, ...written!], painting: whole, bare: palettes.every((p) => p.bare), paper, size, title: name, name: `${name} ${same ? paletteName(palettes[0]) : ""} ${number ?? ""}` });
  };
  const again = () => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (heights.state === "failed") heights.again(); };

  const swap = <T,>(all: readonly T[], i: number) => { const out = [...all]; [out[i - 1], out[i]] = [out[i], out[i - 1]]; return out; };
  const small = cn("inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30", ring);
  const chooser = (id: string) => (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">{walks.map((w, i) => (
        <li key={i} className="flex items-start gap-1">
          <label htmlFor={`${id}-${i}`} className="sr-only">{t("several.walk", { number: i + 1 })}</label>
          <div className="min-w-0 flex-1">
          <select id={`${id}-${i}`} value={keyOf(w)} onChange={(e) => setWalks(walks.map((o, k) => (k === i ? ALL.find((a) => keyOf(a) === e.target.value)! : o)))} className="h-11 w-full rounded-[1rem_1.2rem_1rem_1.3rem] border-[1.5px] border-edge bg-card px-3 text-base font-semibold text-ellipsis outline-none focus:border-ring focus:shadow-[0_0_0_1px_var(--ring)]">
            <optgroup label={t("several.walks")}>{WALL.flatMap((place) => place.routes.map((route) => <option key={route.id} value={keyOf({ place, route })}>{place.name}{place.routes.length > 1 ? `, ${t(`route.${route.id}`)}` : ""}</option>))}</optgroup>
            <optgroup label={t("several.parts")}>{PARTS.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</optgroup>
          </select>
          {/* The panel is too narrow for both names, and it is the trail that tells two of them apart. */}
          {(w.place.part || w.place.routes.length > 1) && <p className="mt-0.5 px-1 text-[0.9rem] leading-snug text-muted-foreground max-lg:hidden">{w.place.part ? w.place.name : underOf(w.route)}</p>}
          </div>
          <button type="button" disabled={!i} onClick={() => setWalks(swap(walks, i), swap(palettes, i))} aria-label={t("several.up", { place: w.place.name })} title={t("several.up", { place: w.place.name })} className={small}><UpIcon /></button>
          <button type="button" disabled={walks.length <= FEWEST} onClick={() => setWalks(walks.filter((_, k) => k !== i), palettes.filter((_, k) => k !== i))} aria-label={t("several.remove", { place: w.place.name })} title={t("several.remove", { place: w.place.name })} className={small}><CloseIcon /></button>
        </li>
      ))}</ol>
      {walks.length < MOST && <button type="button" onClick={() => setWalks([...walks, ALL.find((a) => !walks.some((w) => w.place === a.place)) ?? ALL[0]], [...palettes, palettes[palettes.length - 1]])} className={cn("rim min-h-11 px-4 font-semibold", ring)}>{t("several.add")}</button>}
      {!(inRow && walks.length === MOST) && <button type="button" onClick={() => choose({ berg: PARTS.map((p) => p.id).join(","), farger: null, ...(mixed && { farg: palettes[0].id }) })} className={cn("min-h-11 px-1 text-left font-semibold underline underline-offset-3", ring)}>{t("several.whole")}</button>}
    </div>
  );
  // Ours, and those of one's own that are on the print or were made last.
  const mine = [...palettes, keptPalette()].filter((p): p is Palette => !!p && !isOurs(p.id)), choices = [...PALETTES, ...mine.filter((p, i) => mine.findIndex((o) => o.id === p.id) === i)];
  const colours = <>
    <Tray label={t("several.colours")} value={mixed ? "each" : "same"} onChange={(v) => { if ((v === "each") !== mixed) choose(v === "each" ? { farger: walks.map((_, i) => (i ? PALETTES[(Math.max(0, PALETTES.findIndex((p) => p.id === palette.id)) + i) % (PALETTES.length - 1)] : palette).id).join(",") } : { farger: null, farg: palettes[0] === PALETTES[0] ? null : palettes[0].id }); }} options={[{ id: "same", label: t("several.same") }, { id: "each", label: t("several.each") }]} />
    {!mixed ? parts.colours : walks.map((w, i) => (
      <div key={i} role="group" aria-label={t("several.paletteOf", { place: w.place.name })} className="flex flex-col">
        <span className="px-1 text-[0.95rem] font-semibold">{w.place.name}</span>
        <div className="grid auto-cols-fr grid-flow-col gap-0.5">{choices.map((p) => <button key={p.id} type="button" aria-pressed={p.id === palettes[i].id} aria-label={paletteName(p)} title={paletteName(p)} onClick={() => choose({ farger: palettes.map((o, k) => (k === i ? p.id : o.id)).join(",") })} className={cn("inline-flex min-h-11 items-center justify-center rounded-[1rem_1.3rem_1.1rem_1.4rem]", ring, p.id === palettes[i].id ? "bg-muted shadow-[inset_0_0_0_2px_var(--primary)]" : "hover:bg-muted")}><Dabs palette={p} className="h-8 w-11" /></button>)}</div>
      </div>
    ))}
  </>;
  const bare = palettes.every((p) => p.bare);
  const lost = glyphs.state === "ready" ? missing(glyphs.value, [words.title, words.under, ...keys.map((k) => rows[k] ?? "")].join("")) : [];
  const text = (id: string) => (
    <div data-words className="flex flex-col gap-2.5">
      {walks.map((w) => w.place).filter((p, i, all) => p.sami && all.indexOf(p) === i).map((p) => <SamiPart key={p.id} name={p.name} sami={p.sami!} value={sami} onChange={(on) => choose({ namn: on ? "samiska" : null })} />)}
      <Field id={`${id}-title`} label={t("text.title")} value={words.title} most={LONGEST.title} onChange={(v) => setWord("title", v)} />
      <Field id={`${id}-under`} label={t("text.under")} value={words.under} most={LONGEST.under} onChange={(v) => setWord("under", v)} />
      {walks.map((w, i) => <Field key={i} id={`${id}-row-${i}`} label={t("several.row", { place: w.place.routes.length > 1 ? `${w.place.name}, ${t(`route.${w.route.id}`)}` : w.place.name })} hint={t("text.ownHint")} value={rows[keyOf(w)] ?? ""} most={32} onChange={(v) => setRow(keyOf(w), v)} />)}
      {lost.length > 0 && <p role="status" className="text-[0.95rem] leading-snug">{t("text.missing", { letters: lost.join(" ") })}</p>}
      {(ownWords || keys.some((k) => rows[k]?.trim())) && <LinkNote />}
    </div>
  );
  const head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>, loadLand = () => loadGrid(ids[0], "far");

  return (
    <Bench<Tab> place={walks.map((w) => w.place.name).join(", ")} palette={lit(palettes[0])} painting={now?.whole ?? null} layers={[ground, trails, names]} written={written}
      busy={busy} ready={ready} failed={glyphs.state === "failed" || heights.state === "failed" || spilled} onAgain={again}
      fine={() => paintAll(now!.grids, 34).then((p) => p.whole)} make={make} size={size} tall
      terrain={<Terrain id={ids[0]} view={walks[0].place.view} load={loadLand} />}
      left={<>
        <Panel><Part large title={t("several.title")}>{chooser("wide")}<p className="px-1 text-[0.95rem] text-muted-foreground">{t("several.sum", { km: km.toLocaleString(locale) })}</p></Part></Panel>
        <Panel><Part large title={t("tab.text")}>{text("wide")}</Part><Part title={t("names")}>{parts.names}</Part></Panel>
      </>}
      right={<>
        <Part title={t("palette")}>{colours}</Part>
        {!bare && <><Part title={t("tab.motif")}>{parts.motif}</Part><Part title={t("version")}>{parts.version}</Part></>}
        <Part title={t("way")}>{parts.ways}</Part>
        <Part title={t("size.title")}>{sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab === "motif" && bare ? "colour" : tab} onTab={setTab} tabs={[
        { id: "walks", label: t("tab.walks"), body: chooser("small") },
        { id: "colour", label: t("tab.colour"), body: <div className="flex flex-col gap-2.5">{colours}</div> },
        ...(bare ? [] : [{ id: "motif" as const, label: t("tab.motif"), body: <>{parts.motif}{parts.version}</> }]),
        { id: "route", label: t("tab.route"), body: parts.ways },
        { id: "text", label: t("tab.text"), body: <>{head(t("names"))}{parts.names}{text("small")}</> },
        { id: "size", label: t("tab.size"), body: <>{head(t("size.title"))}{sizes}{head(t("format.title"))}{parts.formats}</> },
      ]} />
  );
}
