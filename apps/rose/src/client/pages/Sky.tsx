import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { Mark } from "@/shared/draw";
import type { Painting } from "@/shared/paint";
import { mix, PALETTES, type Palette } from "@/shared/palettes";
import { boardOf, EDGES_OF, fieldOf, FIGURES, groundFor, groundOf, GROUNDS, inkOn, isFigure, keepOf, placed, roomOf, signMarks, signOf, SIGNS, SKY_EDGES, SKY_LYING, SKY_STANDING, skyWords, STANDS_OUT, standsOut, strongOn, trailsOf, type GroundId, type Look, type Sign, type SkyEdge, type SkyId, type Wash } from "@/shared/sky";
import { SKY_PHONE } from "@/shared/phone";
import { Bench, Panel, Part } from "../components/Bench";
import { Drawing } from "../components/Drawing";
import { BackIcon } from "../components/icons";
import { NamesPart, TextPart, Tray } from "../components/Parts";
import { usePicks } from "../components/picks";
import { loadAround, loadGlyphs, loadStars, useLoaded } from "../data";
import { makeFile } from "../files";
import { t } from "../i18n";
import { washed } from "../photo";
import { useTitle } from "../title";
import { cn } from "../ui";
import { useWords } from "../words";

export const SKY = "/stjarnbilder";
/** Where they were when there were only star signs. */
export const SKY_BEFORE = "/stjarntecken";
/** Twelve on one print. */
const GROUPS: Record<string, readonly Sign[]> = { alla: SIGNS, "alla-stjarnbilder": FIGURES }, STANDARD = 12;
/** Counts up when the pictures are taken anew, as on the first page. */
const TAKE = "?2";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const LOOKS: Record<string, Look> = { stjarnor: "stars", solen: "sun", spar: "trails" }, EDGES: Record<string, SkyEdge> = { rak: "straight", tonad: "faded", splatter: "splatter" };
const askedAs = <T extends string>(names: Record<string, T>, v: T) => Object.entries(names).find(([, is]) => is === v)?.[0] ?? null;
/** Nothing is painted: the colour is a shape among the others. */
const blank = (page: { w: number; h: number }, paper = "#ffffff"): Painting => { const width = Math.round(page.w / 10), height = Math.round(page.h / 10), dot = [...[1, 3, 5].map((i) => parseInt(paper.slice(i, i + 2), 16)), 255]; return { width, height, data: new Uint8ClampedArray(width * height * 4).map((_, i) => dot[i % 4]) }; };
const signName = (id: SkyId) => t(`sign.${id}`), starName = (sign: Sign) => (sign.brightest === "Polaris" ? t("sky.polaris") : sign.brightest);

export function SkyPage() {
  const { sign: id } = useParams(), sign = signOf(id);
  return sign || (id && GROUPS[id]) ? <Studio key={id} id={id!} sign={sign ?? null} /> : <Navigate to={SKY} replace />;
}
export function SkyBefore() {
  const { sign } = useParams(), { search } = useLocation();
  return <Navigate to={`${SKY}${sign ? `/${sign}` : ""}${search}`} replace />;
}

type Tab = "sign" | "colour" | "size";
/** A print of one, or of twelve. */
function Studio({ id: which, sign }: { id: string; sign: Sign | null }) {
  const { query, choose, number, format, size, phone, night, parts, sizesFor } = usePicks({ standardNote: t("sky.standard") }), navigate = useNavigate();
  const lying = !phone && query.get("liggande") === "1", page = phone ? SKY_PHONE : lying ? SKY_LYING : SKY_STANDING, paper = lying ? { ...size, w: size.h, h: size.w } : size;
  const asked = LOOKS[query.get("stil") ?? ""] ?? "drawn", look: Look = sign || asked === "stars" ? asked : "drawn", wanted = EDGES[query.get("kant") ?? ""] ?? "full", skied = !!sign && (look === "drawn" || look === "stars") && query.get("himmel") === "1", edgesOf = skied ? SKY_EDGES : EDGES_OF[look], edge = sign && edgesOf.includes(wanted) ? wanted : "full", figure = !!sign && isFigure(sign), group = GROUPS[which] ?? SIGNS;
  const picked = groundOf(query.get("bakgrund")), painted = edge === "faded" || edge === "splatter", named = query.get("namn") !== "0";
  const name = sign ? signName(sign.id) : t(group === FIGURES ? "sky.all.figures" : "sky.all.signs"), [words, setWord, , ownWords] = useWords(`sky:${which}`, sign ? name : "", sign && look === "sun" && !figure ? t(`sign.${sign.id}.when`) : "", sign ? starName(sign) : ""), [tab, setTab] = useState<Tab | "text">("sign");
  const glyphs = useLoaded("glyphs", loadGlyphs), starry = look === "trails" || skied, stars = useLoaded(skied ? `sky-${which}` : starry ? "stars" : "no stars", async () => (skied ? (await loadAround())(which) : starry ? loadStars() : []));

  const ground = useMemo(() => groundFor(picked.hex, look, edge, page, night), [picked.hex, look, edge, page, night]), at = useMemo(() => (sign ? placed(sign, look === "sun" ? page.mid : [page.mid[0] - (look === "trails" ? 1 : 0), page.mid[1]], roomOf(page, look, edge)) : null), [sign, look, edge, page]);
  const wish = (perCm: number): Wash | null => (at && painted ? { hex: ground.hex, paper: ground.paper, edge: edge as Wash["edge"], page, seed: number ?? STANDARD, perCm, keep: keepOf(at) } : null);
  const key = JSON.stringify(painted ? [ground.hex, edge, lying, phone, number, sign?.id] : [lying, phone]), [made, setMade] = useState<{ key: string; painting: Painting } | null>(null), [spilled, setSpilled] = useState(false);
  useEffect(() => {
    if (!painted) return;
    let here = true;
    const soon = setTimeout(() => { washed(wish(18)!).then((painting) => here && setMade({ key, painting }), (e: unknown) => { console.error(e); if (here) setSpilled(true); }); }, 60);
    return () => { here = false; clearTimeout(soon); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says all that is painted
  }, [key]);
  const paint = useMemo(() => blank(page, ground.paper), [page, ground.paper]), painting = painted ? (made?.painting ?? null) : paint, busy = painted && made?.key !== key;

  const drawn = useMemo((): Mark[] | null => {
    if (!at) return glyphs.state === "ready" ? boardOf(glyphs.value, page, ground.ink, look, named ? signName : null, !!(words.title + words.under + words.own).trim(), group) : null;
    if (stars.state !== "ready") return null;
    const big = look === "sun" ? 0.85 : edge === "full" ? 1 : 0.9;
    if (skied) return [...fieldOf(at, stars.value, page, edge, ground.ink), ...signMarks(standsOut(at), ground.ink, look, big * STANDS_OUT)];
    return [...(look === "trails" ? trailsOf(at, stars.value, page, edge, ground.ink, strongOn(ground.hex)) : []), ...signMarks(at, ground.ink, look, big)];
  }, [at, glyphs, page, ground, look, named, words, stars, edge, skied, group]);
  const written = useMemo(() => (glyphs.state === "ready" ? skyWords(glyphs.value, words, page, ground) : null), [glyphs, words, page, ground]);
  // The light around the print is that of its colour.
  const palette = useMemo((): Palette => ({ ...PALETTES[0], wall: [mix(picked.hex, "#ede5da", 0.8), mix(picked.hex, "#1c1a1b", 0.75)], ...(ground.paper && { night: { paper: ground.paper, pen: ground.ink } }) }), [picked.hex, ground]);

  const make = async () => {
    const wet = wish(size.dots / 50), title = words.title.trim() || name;
    return makeFile(format, { marks: [...ground.marks, ...drawn!, ...written!], painting: wet ? await washed(wet) : paint, bare: !wet, paper: ground.paper, size: paper, page, title, name: title, bleed: ground.full && ground.hex !== "#ffffff" ? 0.3 : 0 });
  };
  const again = () => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (stars.state === "failed") stars.again(); };

  const note = (said: string) => <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{said}</p>, head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;
  const chooser = (id: string) => (
    <div>
      <label htmlFor={`${id}-sign`} className="sr-only">{t("sky.which")}</label>
      <select id={`${id}-sign`} value={which} onChange={(e) => navigate(`${SKY}/${e.target.value}?${query.toString()}`, { replace: true, preventScrollReset: true })} className="h-11 w-full rounded-[1rem_1.2rem_1rem_1.3rem] border-[1.5px] border-edge bg-card px-3 text-base font-semibold outline-none focus:border-ring focus:shadow-[0_0_0_1px_var(--ring)]">
        {([["sky.title", FIGURES, "alla-stjarnbilder", "sky.all.figures"], ["sky.zodiac", SIGNS, "alla", "sky.all.signs"]] as const).map(([label, of, all, every]) => <optgroup key={label} label={t(label)}>{of.map((s) => <option key={s.id} value={s.id}>{signName(s.id)}</option>)}<option value={all}>{t(every)}</option></optgroup>)}
      </select>
    </div>
  );
  const looks = <Tray tight label={t("sky.look")} value={look} onChange={(v) => choose({ stil: askedAs(LOOKS, v) })} options={(sign ? (["drawn", "stars", "sun", "trails"] as const) : (["drawn", "stars"] as const)).map((id) => ({ id, label: t(figure && id === "sun" ? "sky.look.circle" : `sky.look.${id}`) }))} />;
  const around = sign && (look === "drawn" || look === "stars") && <NamesPart label={t("sky.around")} value={skied} onChange={(on) => choose({ himmel: on ? "1" : null })} />;
  const ways = !phone && <Tray label={t("photo.way")} value={lying ? "lying" : "upright"} onChange={(v) => choose({ liggande: v === "lying" ? "1" : null })} options={[{ id: "upright", label: t("photo.upright") }, { id: "lying", label: t("photo.lying") }]} />;
  const shown = !sign && <NamesPart label={t("sky.names")} value={named} onChange={(on) => choose({ namn: on ? null : "0" })} />;
  const colours = <Colours value={picked} onChange={(v) => choose({ bakgrund: v === GROUNDS[1].id ? null : v })} />;
  const edges = sign && edgesOf.length > 1 && <>
    <Tray label={t("photo.edge")} value={edge} onChange={(v) => choose({ kant: askedAs(EDGES, v) })} options={edgesOf.map((id) => ({ id, label: t(id === "full" ? "sky.edge.full" : `photo.edge.${id}`) }))} />
    {painted && parts.version}
  </>;
  const text = (id: string) => <TextPart written={ownWords} id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />, sizes = sizesFor([...(written ?? []), ...(sign ? [] : (drawn ?? []))]);
  return (
    <Bench<Tab> place={name} palette={palette} page={page} painting={painting} layers={[ground.marks, drawn]} written={written} busy={busy} ready={!!(painting && drawn && written && !busy)}
      failed={glyphs.state === "failed" || stars.state === "failed" || spilled} sorry={t("sky.failed")} onAgain={again} fine={() => { const wet = wish(34); return wet ? washed(wet) : Promise.resolve(paint); }} make={make} size={paper}
      left={<>
        <Panel><Part large title={t("sky.which")}>{chooser("wide")}{looks}{note(t(figure && look === "sun" ? "sky.look.circle.note" : `sky.look.${look}.note`))}{around && <Part title={t("sky.around")}>{around}</Part>}{shown && <Part title={t("sky.names")}>{shown}</Part>}{ways}</Part></Panel>
        <Panel><Part large title={t("tab.text")}>{note(t(!sign ? "sky.words.all" : figure ? "sky.words.figure" : "sky.words"))}{text("wide")}</Part></Panel>
      </>}
      right={<>
        <Part title={t("sky.ground")}>{colours}</Part>
        {edges && <Part title={t("photo.edge")}>{edges}</Part>}
        <Part title={t("size.title")}>{sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab} onTab={setTab} tabs={[
        { id: "sign", label: t("tab.sign"), body: <>{chooser("small")}{looks}{around && <>{head(t("sky.around"))}{around}</>}{ways}{shown && <>{head(t("sky.names"))}{shown}</>}</> },
        { id: "colour", label: t("tab.colour"), body: <>{colours}{edges}</> },
        { id: "text", label: t("tab.text"), body: <>{text("small")}{note(t(!sign ? "sky.words.all" : figure ? "sky.words.figure" : "sky.words"))}</> },
        { id: "size", label: t("tab.size"), body: <>{head(t("size.title"))}{sizes}{head(t("format.title"))}{parts.formats}</> },
      ]} />
  );
}

/** Ours, and any other. */
export function Colours({ value, onChange }: { value: { id: string | null; hex: string }; onChange: (v: string) => void }) {
  const [now, setNow] = useState(value.hex);
  useEffect(() => setNow(value.hex), [value.hex]);
  // Only where a finger stays on the colour wheel goes to the print.
  useEffect(() => { if (now === value.hex) return; const soon = setTimeout(() => onChange(now.slice(1)), 200); return () => clearTimeout(soon); }, [now, value.hex, onChange]);
  const shape = "h-11 w-full rounded-[1rem_1.3rem_1.1rem_1.4rem]", chosen = "shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--foreground)]";
  return (
    <div role="group" aria-label={t("sky.ground")} className="grid grid-cols-7 gap-1.5 p-1">
      {GROUNDS.map((g) => (
        <button key={g.id} type="button" aria-pressed={g.id === value.id} onClick={() => onChange(g.id)} className={cn("flex min-w-0 flex-col items-center gap-1.5 rounded-xl text-[0.8rem] leading-tight", ring)}>
          <span style={{ background: g.hex }} className={cn("border-[1.5px] border-edge", shape, g.id === value.id && chosen)} /><span className="max-w-full truncate">{t(`ground.${g.id}`)}</span>
        </button>
      ))}
      <label className="flex min-w-0 flex-col items-center gap-1.5 text-[0.8rem] leading-tight">
        <span style={{ background: value.id === null ? now : "conic-gradient(from 210deg, #a4492f, #c9923f, #8c9a80, #3f6f7a, #1f2c3d, #6b4a5e, #a4492f)" }} className={cn("relative border-[1.5px] border-edge focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring", shape, value.id === null && chosen)}><input type="color" value={now} onChange={(e) => setNow(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" /></span>{t("palette.own")}</label>
    </div>
  );
}

/** The colour that each sign hangs on. */
export const HUNG = ["terrakotta", "sand", "midnatt", "salvia", "vit", "ockra", "sand", "midnatt", "vit", "ockra", "salvia", "terrakotta"] as const;
export const FIGURES_HUNG = ["terrakotta", "midnatt", "sand", "salvia", "ockra", "midnatt", "vit", "midnatt", "terrakotta", "salvia", "sand", "ockra"] as const;
/** Twelve, each on a colour of its own, drawn here and now. */
function Hung({ group, on, sky }: { group: readonly Sign[]; on: readonly GroundId[]; /** Shows the stars around them, once they are there. */ sky: Awaited<ReturnType<typeof loadAround>> | null }) {
  const glyphs = useLoaded("glyphs", loadGlyphs);
  const prints = useMemo(() => {
    if (glyphs.state !== "ready") return null;
    const page = SKY_STANDING;
    return group.map((sign, i) => {
      const { hex } = groundOf(on[i]), ground = groundFor(hex, "drawn", "full", page), at = placed(sign, page.mid, page.full), ink = inkOn(hex);
      return [...ground.marks, ...(sky ? [...fieldOf(at, sky(sign.id), page, "full", ink), ...signMarks(standsOut(at), ink, "drawn", STANDS_OUT)] : signMarks(at, ink, "drawn")), ...skyWords(glyphs.value, { title: signName(sign.id), under: "", own: starName(sign) }, page, ground)];
    });
  }, [glyphs, group, on, sky]);
  return <>
    <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 sm:gap-x-10 sm:gap-y-14 lg:grid-cols-4 lg:gap-x-14">
      {group.map((s, i) => {
        const how = new URLSearchParams({ ...(on[i] !== "sand" && { bakgrund: on[i] }), ...(sky && { himmel: "1" }) }).toString();
        return (
          <li key={s.id}>
            <Link to={`${SKY}/${s.id}${how && `?${how}`}`} aria-label={t("wall.open", { place: signName(s.id) })} className={`group block rounded-sm ${ring}`}>
              <span className="oak block transition-transform duration-300 motion-safe:group-hover:-translate-y-1.5"><span className="relative block aspect-[5/7] w-full bg-[#fbf9f5]">{prints && <Drawing marks={prints[i]} page={SKY_STANDING} />}</span></span>
              <span className="mt-4 block font-display text-[1.35rem] leading-tight font-medium">{signName(s.id)}</span>
              <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{t(`sign.${s.id}.when`)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
    {glyphs.state === "failed" && <p role="alert" className="mt-8">{t("sky.failed")} <button type="button" onClick={glyphs.again} className="min-h-11 font-semibold underline underline-offset-3">{t("common.tryAgain")}</button></p>}
  </>;
}
export function Signs() {
  useTitle(t("sky.title"));
  const [query, setQuery] = useSearchParams(), skied = query.get("himmel") === "1", stars = useLoaded(skied ? "around" : "no stars", () => (skied ? loadAround() : Promise.resolve(null)));
  const sky = skied && stars.state === "ready" ? stars.value : null, together = "rim inline-flex min-h-13 items-center px-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring", title = "font-display text-[2rem] leading-tight font-medium tracking-tight sm:text-[2.75rem]";
  return (
    <main className="mx-auto flex min-h-dvh max-w-[90rem] flex-col px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-16 sm:px-10 sm:pt-6">
      <Link to="/" className={`-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl px-2 font-semibold ${ring}`}><BackIcon />{t("studio.back")}</Link>
      <h1 className="mt-8 font-display text-[2.75rem] leading-none font-medium tracking-[-0.035em] text-balance sm:mt-12 sm:text-[4.5rem]">{t("sky.title")}</h1>
      <p className="mt-5 max-w-[40rem] text-lg leading-snug sm:text-xl">{t("sky.lead")}</p>
      <div className="mt-7 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="w-56"><p className="mb-2 px-1 font-semibold">{t("sky.around")}</p><NamesPart label={t("sky.around")} value={skied} onChange={(on) => setQuery((q) => { if (on) q.set("himmel", "1"); else q.delete("himmel"); return q; }, { replace: true, preventScrollReset: true })} /></div>
        <Link to={`${SKY}/alla-stjarnbilder?bakgrund=midnatt`} className={together}>{t("sky.together")}</Link>
      </div>
      {stars.state === "failed" && <p role="alert" className="mt-6">{t("sky.failed")} <button type="button" onClick={stars.again} className="min-h-11 font-semibold underline underline-offset-3">{t("common.tryAgain")}</button></p>}
      <Hung group={FIGURES} on={FIGURES_HUNG} sky={sky} />
      <h2 id="stjarntecken" className={`mt-20 sm:mt-28 ${title}`}>{t("sky.zodiac")}</h2>
      <p className="mt-3 max-w-[40rem] text-lg leading-snug">{t("sky.zodiac.lead")}</p>
      <Link to={`${SKY}/alla?bakgrund=salvia`} className={`mt-6 self-start ${together}`}>{t("sky.together")}</Link>
      <Hung group={SIGNS} on={HUNG} sky={sky} />
      <p className="mt-16 max-w-[62ch] text-lg leading-relaxed text-muted-foreground">{t("sky.how")}</p>
    </main>
  );
}

const SHOWN = [["karlavagnen", "?bakgrund=terrakotta"], ["orion", "?bakgrund=midnatt&himmel=1"], ["lejonet", ""]] as const;
/** On the first page. */
export function SkyWall({ heading, ring: around }: { heading: string; ring: string }) {
  return (
    <section className="grid items-center gap-x-16 gap-y-9 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1.6fr_1fr]">
      <div className="mx-auto grid w-full max-w-[50rem] grid-cols-3 gap-4 max-lg:order-last sm:gap-9">
        {SHOWN.map(([id, how]) => <Link key={id} to={`${SKY}/${id}${how}`} aria-label={t("wall.open", { place: signName(id) })} className={`block rounded-sm ${around}`}><span className="oak block transition-transform duration-300 motion-safe:hover:-translate-y-1.5"><img src={`/wall/${id}.webp${TAKE}`} alt="" width={700} height={980} loading="lazy" className="block h-auto w-full bg-[#fbf9f5]" /></span></Link>)}
      </div>
      <div>
        <h2 className={heading}>{t("sky.title")}</h2>
        <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{t("sky.wallBody")}</p>
        <Link to={SKY} className="dab mt-6 inline-flex min-h-14 items-center px-8 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("sky.start")}</Link>
      </div>
    </section>
  );
}
