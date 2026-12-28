import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { nameMarks } from "@/shared/names";
import { coast, countryMarks, parkMarks, PARKS_STANDARD, PARKS_VIEW, pinned } from "@/shared/parks";
import { PAGE, wording } from "@/shared/print";
import { Bench, Panel, Part } from "../components/Bench";
import { NamesPart, TextPart } from "../components/Parts";
import { usePicks } from "../components/picks";
import { loadCountry, loadGlyphs, useLoaded } from "../data";
import { makeFile } from "../files";
import { paletteName, paletteNote } from "../format";
import { t } from "../i18n";
import type { Wish } from "../paint.worker";
import { painted, usePainting } from "../painting";
import { useWords } from "../words";

export const PARKS = "/nationalparker";
/** Counts up when the picture is taken anew, as on the first page. */
const TAKE = "?1";

/** All of Sweden's national parks on one print. */
export function Parks() {
  const { query, choose, motif, palette, number, trailOn, format, size, parts } = usePicks({ standardNote: t("parks.standard") });
  const country = useLoaded("country", loadCountry), glyphs = useLoaded("glyphs", loadGlyphs), land = country.state === "ready" ? country.value : null;
  const name = t("parks.title"), [words, setWord] = useWords("nationalparker", name, land ? t("parks.under", { count: land.parks.length }) : ""), [tab, setTab] = useState<"colour" | "motif" | "parks" | "text" | "size">("colour");
  // Here the names are what one is after, so they are there until taken away.
  const named = query.get("toppar") !== "0", colour = trailOn(palette);

  const wish: Wish | null = land && { ground: "nationalparker", view: PARKS_VIEW, motif, palette: palette.id, seed: number ?? PARKS_STANDARD, free: number !== null };
  const { now, busy, failed: spilled } = usePainting(wish, land?.heights ?? null);
  const drawn = useMemo(() => (land && now ? countryMarks(land.heights, palette, palette.bare ? null : now.dark) : null), [land, now, palette]);
  const parks = useMemo(() => (land ? parkMarks(land.parks, colour) : null), [land, colour]);
  const names = useMemo(() => (named && land && now && glyphs.state === "ready" ? nameMarks(glyphs.value, pinned(land.parks), palette.bare ? null : now.painting, palette, coast(land.outline), land.parks.length) : []), [named, land, now, glyphs, palette]);
  const note = palette.bare || number === null ? t("note.standard", { palette: paletteName(palette) }) : t("note.own", { motif: t(`motif.${motif}`), number, palette: paletteName(palette) });
  const written = useMemo(() => (glyphs.state === "ready" && land ? wording(glyphs.value, words, palette, note) : null), [glyphs, land, words, palette, note]);

  const make = async () => {
    const { painting } = await painted(wish!, land!.heights, size.dots / PAGE.w), title = words.title.trim() || name;
    return makeFile(format, { marks: [...drawn!, ...parks!, ...names, ...written!], painting, bare: !!palette.bare, size, title, name: `${title} ${paletteName(palette)} ${number ?? ""}` });
  };
  const again = () => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (country.state === "failed") country.again(); };

  const head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;
  const text = (id: string) => <TextPart id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const shown = <NamesPart label={t("parks.names")} value={named} onChange={(on) => choose({ toppar: on ? null : "0" })} />;
  const about = <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{t("parks.about")}</p>;
  return (
    <Bench place={name} palette={palette} painting={now?.painting ?? null} layers={[drawn, parks, names]} written={written}
      busy={busy} ready={!!(drawn && parks && written && !busy)} failed={glyphs.state === "failed" || country.state === "failed" || spilled} sorry={t("parks.failed")} onAgain={again}
      fine={() => painted(wish!, land!.heights, 34).then((p) => p.painting)} make={make} size={size}
      left={<>
        <Panel><Part large title={t("tab.parks")}><Part title={t("parks.names")}>{shown}</Part><Part title={t("parks.colour")}>{parts.trail}</Part>{about}</Part></Panel>
        <Panel><Part large title={t("tab.text")}>{text("wide")}</Part></Panel>
      </>}
      right={<>
        <Part title={t("palette")}>{parts.colours}</Part>
        {!palette.bare && <><Part title={t("tab.motif")}>{parts.motif}</Part><Part title={t("version")}>{parts.version}</Part></>}
        <Part title={t("size.title")}>{parts.sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab === "motif" && palette.bare ? "colour" : tab} onTab={setTab} tabs={[
        { id: "colour", label: t("tab.colour"), body: <>{parts.colours}<p className="text-center text-muted-foreground">{palette.bare ? t("palette.bare") : paletteNote(palette)}</p></> },
        ...(palette.bare ? [] : [{ id: "motif" as const, label: t("tab.motif"), body: <>{parts.motif}{parts.version}</> }]),
        { id: "parks", label: t("tab.parks"), body: <>{head(t("parks.names"))}{shown}{parts.trail}{about}</> },
        { id: "text", label: t("tab.text"), body: text("small") },
        { id: "size", label: t("tab.size"), body: <>{head(t("size.title"))}{parts.sizes}{head(t("format.title"))}{parts.formats}</> },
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
      <Link to={PARKS} aria-label={t("wall.open", { place: t("parks.title") })} className={`mx-auto block w-full max-w-[21rem] rounded-sm ${ring}`}><span className="oak block transition-transform duration-300 motion-safe:hover:-translate-y-1.5"><img src={`/wall/nationalparker.webp${TAKE}`} alt="" width={700} height={980} loading="lazy" className="block h-auto w-full bg-[#fbf9f5]" /></span></Link>
    </section>
  );
}
