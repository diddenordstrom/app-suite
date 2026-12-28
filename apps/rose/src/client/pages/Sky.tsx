import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import type { Mark } from "@/shared/draw";
import type { Painting } from "@/shared/paint";
import { mix, PALETTES, type Palette } from "@/shared/palettes";
import { boardOf, EDGES_OF, groundFor, groundOf, GROUNDS, inkOn, keepOf, placed, roomOf, signMarks, signOf, SIGNS, SKY_LYING, SKY_STANDING, skyWords, strongOn, trailsOf, type Look, type Sign, type SignId, type SkyEdge, type Wash } from "@/shared/sky";
import { SKY_PHONE } from "@/shared/phone";
import { Bench, Panel, Part } from "../components/Bench";
import { Drawing } from "../components/Drawing";
import { BackIcon } from "../components/icons";
import { NamesPart, TextPart, Tray } from "../components/Parts";
import { usePicks } from "../components/picks";
import { loadGlyphs, loadStars, useLoaded } from "../data";
import { makeFile } from "../files";
import { t } from "../i18n";
import { washed } from "../photo";
import { useTitle } from "../title";
import { cn } from "../ui";
import { useWords } from "../words";

export const SKY = "/stjarntecken";
const ALL = "alla", STANDARD = 12;
/** Counts up when the pictures are taken anew, as on the first page. */
const TAKE = "?1";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const LOOKS: Record<string, Look> = { stjarnor: "stars", solen: "sun", spar: "trails" }, EDGES: Record<string, SkyEdge> = { rak: "straight", tonad: "faded", splatter: "splatter" };
const askedAs = <T extends string>(names: Record<string, T>, v: T) => Object.entries(names).find(([, is]) => is === v)?.[0] ?? null;
/** Nothing is painted: the colour is a shape among the others. */
const blank = (page: { w: number; h: number }): Painting => { const width = Math.round(page.w / 10), height = Math.round(page.h / 10); return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) }; };
const signName = (id: SignId) => t(`sign.${id}`);

export function SkyPage() {
  const { sign: id } = useParams(), sign = signOf(id);
  return sign || id === ALL ? <Studio key={id} sign={sign ?? null} /> : <Navigate to={SKY} replace />;
}

type Tab = "sign" | "colour" | "size";
/** A print of one sign, or of all twelve. */
function Studio({ sign }: { sign: Sign | null }) {
  const { query, choose, number, format, size, phone, parts, sizesFor } = usePicks({ standardNote: t("sky.standard") }), navigate = useNavigate();
  const lying = !phone && query.get("liggande") === "1", page = phone ? SKY_PHONE : lying ? SKY_LYING : SKY_STANDING, paper = lying ? { ...size, w: size.h, h: size.w } : size;
  const asked = LOOKS[query.get("stil") ?? ""] ?? "drawn", look: Look = sign || asked === "stars" ? asked : "drawn", wanted = EDGES[query.get("kant") ?? ""] ?? "full", edge = sign && EDGES_OF[look].includes(wanted) ? wanted : "full";
  const picked = groundOf(query.get("bakgrund")), { hex } = picked, painted = edge === "faded" || edge === "splatter", named = query.get("namn") !== "0";
  const name = sign ? signName(sign.id) : t("sky.all"), [words, setWord, , ownWords] = useWords(`sky:${sign?.id ?? ALL}`, sign ? name : "", sign && look === "sun" ? t(`sign.${sign.id}.when`) : "", sign?.brightest ?? ""), [tab, setTab] = useState<Tab | "text">("sign");
  const glyphs = useLoaded("glyphs", loadGlyphs), stars = useLoaded(look === "trails" ? "stars" : "no stars", () => (look === "trails" ? loadStars() : Promise.resolve([])));

  const ground = useMemo(() => groundFor(hex, look, edge, page), [hex, look, edge, page]), at = useMemo(() => (sign ? placed(sign, look === "sun" ? page.mid : [page.mid[0] - (look === "trails" ? 1 : 0), page.mid[1]], roomOf(page, look, edge)) : null), [sign, look, edge, page]);
  const wish = (perCm: number): Wash | null => (at && painted ? { hex, edge: edge as Wash["edge"], page, seed: number ?? STANDARD, perCm, keep: keepOf(at) } : null);
  const key = JSON.stringify(painted ? [hex, edge, lying, phone, number, sign?.id] : [lying, phone]), [made, setMade] = useState<{ key: string; painting: Painting } | null>(null), [spilled, setSpilled] = useState(false);
  useEffect(() => {
    if (!painted) return;
    let here = true;
    const soon = setTimeout(() => { washed(wish(18)!).then((painting) => here && setMade({ key, painting }), (e: unknown) => { console.error(e); if (here) setSpilled(true); }); }, 60);
    return () => { here = false; clearTimeout(soon); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says all that is painted
  }, [key]);
  const paint = useMemo(() => blank(page), [page]), painting = painted ? (made?.painting ?? null) : paint, busy = painted && made?.key !== key;

  const drawn = useMemo((): Mark[] | null => {
    if (!at) return glyphs.state === "ready" ? boardOf(glyphs.value, page, ground.ink, look, named ? signName : null, !!(words.title + words.under + words.own).trim()) : null;
    if (stars.state !== "ready") return null;
    return [...(look === "trails" ? trailsOf(at, stars.value, page, edge, ground.ink, strongOn(hex)) : []), ...signMarks(at, ground.ink, look, look === "sun" ? 0.85 : edge === "full" ? 1 : 0.9)];
  }, [at, glyphs, page, ground, look, named, words, stars, edge, hex]);
  const written = useMemo(() => (glyphs.state === "ready" ? skyWords(glyphs.value, words, page, ground) : null), [glyphs, words, page, ground]);
  // The light around the print is that of its colour.
  const palette = useMemo((): Palette => ({ ...PALETTES[0], wall: [mix(hex, "#ede5da", 0.8), mix(hex, "#1c1a1b", 0.75)] }), [hex]);

  const make = async () => {
    const wet = wish(size.dots / 50), title = words.title.trim() || name;
    return makeFile(format, { marks: [...ground.marks, ...drawn!, ...written!], painting: wet ? await washed(wet) : paint, bare: !wet, size: paper, page, title, name: title, bleed: ground.full && hex !== "#ffffff" ? 0.3 : 0 });
  };
  const again = () => { if (spilled) location.reload(); if (glyphs.state === "failed") glyphs.again(); if (stars.state === "failed") stars.again(); };

  const note = (said: string) => <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{said}</p>, head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;
  const chooser = (id: string) => (
    <div>
      <label htmlFor={`${id}-sign`} className="sr-only">{t("sky.which")}</label>
      <select id={`${id}-sign`} value={sign?.id ?? ALL} onChange={(e) => navigate(`${SKY}/${e.target.value}?${query.toString()}`, { replace: true, preventScrollReset: true })} className="h-11 w-full rounded-[1rem_1.2rem_1rem_1.3rem] border-[1.5px] border-edge bg-card px-3 text-base font-semibold outline-none focus:border-ring focus:shadow-[0_0_0_1px_var(--ring)]">
        {SIGNS.map((s) => <option key={s.id} value={s.id}>{signName(s.id)}</option>)}
        <option value={ALL}>{t("sky.all")}</option>
      </select>
    </div>
  );
  const looks = <Tray tight label={t("sky.look")} value={look} onChange={(v) => choose({ stil: askedAs(LOOKS, v) })} options={(sign ? (["drawn", "stars", "sun", "trails"] as const) : (["drawn", "stars"] as const)).map((id) => ({ id, label: t(`sky.look.${id}`) }))} />;
  const ways = !phone && <Tray label={t("photo.way")} value={lying ? "lying" : "upright"} onChange={(v) => choose({ liggande: v === "lying" ? "1" : null })} options={[{ id: "upright", label: t("photo.upright") }, { id: "lying", label: t("photo.lying") }]} />;
  const shown = !sign && <NamesPart label={t("sky.names")} value={named} onChange={(on) => choose({ namn: on ? null : "0" })} />;
  const colours = <Colours value={picked} onChange={(v) => choose({ bakgrund: v === GROUNDS[1].id ? null : v })} />;
  const edges = sign && EDGES_OF[look].length > 1 && <>
    <Tray label={t("photo.edge")} value={edge} onChange={(v) => choose({ kant: askedAs(EDGES, v) })} options={EDGES_OF[look].map((id) => ({ id, label: t(id === "full" ? "sky.edge.full" : `photo.edge.${id}`) }))} />
    {painted && parts.version}
  </>;
  const text = (id: string) => <TextPart written={ownWords} id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />, sizes = sizesFor([...(written ?? []), ...(sign ? [] : (drawn ?? []))]);
  return (
    <Bench<Tab> place={name} palette={palette} page={page} painting={painting} layers={[ground.marks, drawn]} written={written} busy={busy} ready={!!(painting && drawn && written && !busy)}
      failed={glyphs.state === "failed" || stars.state === "failed" || spilled} sorry={t("sky.failed")} onAgain={again} fine={() => { const wet = wish(34); return wet ? washed(wet) : Promise.resolve(paint); }} make={make} size={paper}
      left={<>
        <Panel><Part large title={t("sky.which")}>{chooser("wide")}{looks}{note(t(`sky.look.${look}.note`))}{shown && <Part title={t("sky.names")}>{shown}</Part>}{ways}</Part></Panel>
        <Panel><Part large title={t("tab.text")}>{note(t(sign ? "sky.words" : "sky.words.all"))}{text("wide")}</Part></Panel>
      </>}
      right={<>
        <Part title={t("sky.ground")}>{colours}</Part>
        {edges && <Part title={t("photo.edge")}>{edges}</Part>}
        <Part title={t("size.title")}>{sizes}</Part>
        <Part title={t("format.title")}>{parts.formats}</Part>
      </>}
      tab={tab} onTab={setTab} tabs={[
        { id: "sign", label: t("tab.sign"), body: <>{chooser("small")}{looks}{ways}{shown && <>{head(t("sky.names"))}{shown}</>}</> },
        { id: "colour", label: t("tab.colour"), body: <>{colours}{edges}</> },
        { id: "text", label: t("tab.text"), body: <>{text("small")}{note(t(sign ? "sky.words" : "sky.words.all"))}</> },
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
/** All twelve, each on a colour of its own, drawn here and now. */
export function Signs() {
  useTitle(t("sky.title"));
  const glyphs = useLoaded("glyphs", loadGlyphs);
  const prints = useMemo(() => {
    if (glyphs.state !== "ready") return null;
    const page = SKY_STANDING;
    return SIGNS.map((sign, i) => {
      const id = HUNG[i], { hex } = groundOf(id), ground = groundFor(hex, "drawn", "full", page);
      return { id: sign.id, ground: id, marks: [...ground.marks, ...signMarks(placed(sign, page.mid, page.full), inkOn(hex), "drawn"), ...skyWords(glyphs.value, { title: signName(sign.id), under: "", own: sign.brightest }, page, ground)] };
    });
  }, [glyphs]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[90rem] flex-col px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-16 sm:px-10 sm:pt-6">
      <Link to="/" className={`-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl px-2 font-semibold ${ring}`}><BackIcon />{t("studio.back")}</Link>
      <h1 className="mt-8 font-display text-[2.75rem] leading-none font-medium tracking-[-0.035em] text-balance sm:mt-12 sm:text-[4.5rem]">{t("sky.title")}</h1>
      <p className="mt-5 max-w-[40rem] text-lg leading-snug sm:text-xl">{t("sky.lead")}</p>
      <Link to={`${SKY}/${ALL}?bakgrund=salvia`} className="rim mt-7 inline-flex min-h-14 items-center self-start px-6 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("sky.together")}</Link>
      <ul className="mt-12 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 sm:gap-x-10 sm:gap-y-14 lg:grid-cols-4 lg:gap-x-14">
        {SIGNS.map((s, i) => (
          <li key={s.id}>
            <Link to={`${SKY}/${s.id}${HUNG[i] === "sand" ? "" : `?bakgrund=${HUNG[i]}`}`} aria-label={t("wall.open", { place: signName(s.id) })} className={`group block rounded-sm ${ring}`}>
              <span className="oak block transition-transform duration-300 motion-safe:group-hover:-translate-y-1.5"><span className="relative block aspect-[5/7] w-full bg-[#fbf9f5]">{prints && <Drawing marks={prints[i].marks} page={SKY_STANDING} />}</span></span>
              <span className="mt-4 block font-display text-[1.35rem] leading-tight font-medium">{signName(s.id)}</span>
              <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{t(`sign.${s.id}.when`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {glyphs.state === "failed" && <p role="alert" className="mt-8">{t("sky.failed")} <button type="button" onClick={glyphs.again} className="min-h-11 font-semibold underline underline-offset-3">{t("common.tryAgain")}</button></p>}
      <p className="mt-16 max-w-[62ch] text-lg leading-relaxed text-muted-foreground">{t("sky.how")}</p>
    </main>
  );
}

const SHOWN = [["skorpionen", "terrakotta"], ["lejonet", ""], ["tvillingarna", "midnatt"]] as const;
/** On the first page. */
export function SkyWall({ heading, ring: around }: { heading: string; ring: string }) {
  return (
    <section className="grid items-center gap-x-16 gap-y-9 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1.6fr_1fr]">
      <div className="mx-auto grid w-full max-w-[50rem] grid-cols-3 gap-4 max-lg:order-last sm:gap-9">
        {SHOWN.map(([id, colour]) => <Link key={id} to={`${SKY}/${id}${colour && `?bakgrund=${colour}`}`} aria-label={t("wall.open", { place: signName(id) })} className={`block rounded-sm ${around}`}><span className="oak block transition-transform duration-300 motion-safe:hover:-translate-y-1.5"><img src={`/wall/${id}.webp${TAKE}`} alt="" width={700} height={980} loading="lazy" className="block h-auto w-full bg-[#fbf9f5]" /></span></Link>)}
      </div>
      <div>
        <h2 className={heading}>{t("sky.title")}</h2>
        <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{t("sky.wallBody")}</p>
        <Link to={SKY} className="dab mt-6 inline-flex min-h-14 items-center px-8 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("sky.start")}</Link>
      </div>
    </section>
  );
}
