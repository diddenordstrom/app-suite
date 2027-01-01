import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { FLAT } from "@/shared/auto";
import { fromFlat } from "@/shared/geo";
import { RANGES, SCALES } from "@/shared/ranges";
import { Workshop } from "../components/Workshop";
import { BackIcon, SearchIcon } from "../components/icons";
import { useLoaded } from "../data";
import { locale, t } from "../i18n";
import type { Ground } from "../studio";
import { useTitle } from "../title";
import { Spinner } from "../ui";
import { ownGround, ownLand, peaks, search, trails, type Found } from "../world";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const Experiment = () => <span className="inline-flex shrink-0 items-center rounded-[0.8rem_1.1rem_0.9rem_1.2rem] bg-signature-soft px-2.5 py-1 font-sans text-sm leading-none font-semibold text-signature-foreground">{t("own.experiment")}</span>;

const address = (p: { name: string; where: string; lat: number; lon: number; scale: number }) => `/egen?${new URLSearchParams({ namn: p.name, om: p.where, lat: p.lat.toFixed(5), lon: p.lon.toFixed(5), skala: String(Math.round(p.scale)) })}`;
const within = (v: string | null, low: number, high: number) => { const n = v === null || v === "" ? NaN : Number(v); return Number.isFinite(n) && n >= low && n <= high ? n : null; };

const Ranges = ({ className }: { className: string }) => (
  <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${className}`}>{RANGES.map((r) => (
        <li key={r.id}><Link to={address({ name: t(`range.${r.id}`), where: t(`range.${r.id}.in`), lat: r.lat, lon: r.lon, scale: r.scale })} className={`rim flex h-full flex-col justify-center px-5 py-4 ${ring}`}><span className="font-display text-[1.35rem] leading-tight font-medium">{t(`range.${r.id}`)}</span><span className="text-[0.95rem] leading-snug text-muted-foreground">{t(`range.${r.id}.in`)}</span></Link></li>
      ))}</ul>
);
/** On the first page. */
export const RangesWall = ({ heading }: { heading: string }) => (
  <section className="px-5 pt-16 sm:px-10 sm:pt-24">
    <h2 className={heading}>{t("ranges.wall")}</h2>
    <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{t("ranges.wallBody")}</p>
    <Ranges className="mt-7" />
  </section>
);

export function Own() {
  const [query] = useSearchParams();
  const lat = within(query.get("lat"), -80, 80), lon = within(query.get("lon"), -180, 180), scale = within(query.get("skala"), SCALES.least, SCALES.most), name = (query.get("namn") ?? "").slice(0, 60);
  return lat !== null && lon !== null && scale !== null ? <OwnStudio key={name} name={name || t("own.nameless")} where={(query.get("om") ?? "").slice(0, 60)} lat={lat} lon={lon} scale={scale} /> : <Choose first={query.get("sok") ?? ""} />;
}

/** Where to: a search in all the world, or a whole range. */
function Choose({ first }: { first: string }) {
  useTitle(t("own.title"));
  const [text, setText] = useState(first), [state, setState] = useState<"idle" | "busy" | "failed">("idle"), [found, setFound] = useState<Found[] | null>(null);
  const navigate = useNavigate();
  const look = useCallback(async (q: string) => {
    if (!q.trim()) return;
    setState("busy");
    try { setFound(await search(q.trim())); setState("idle"); } catch (e) { console.error(e); setFound(null); setState("failed"); }
  }, []);
  useEffect(() => { if (first) void look(first); }, [first, look]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[72rem] flex-col px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-16 sm:px-10 sm:pt-6">
      <Link to="/" className={`-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl px-2 font-semibold ${ring}`}><BackIcon />{t("studio.back")}</Link>
      <div className="mt-8 sm:mt-12"><Experiment /></div>
      <h1 className="mt-4 max-w-[12em] font-display text-[2.75rem] leading-none font-medium tracking-[-0.035em] text-balance sm:text-[4.5rem]">{t("own.title")}</h1>
      <p className="mt-5 max-w-[38rem] text-lg leading-snug sm:text-xl">{t("own.lead")}</p>
      <form role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); void look(text); }} className="mt-8 flex max-w-[38rem] flex-wrap gap-3">
        <label htmlFor="own" className="sr-only">{t("own.search")}</label>
        <div className="cut flex h-14 min-w-0 flex-[1_1_16rem] items-center gap-2.5 border-[1.5px] border-edge bg-card px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring"><SearchIcon /><input id="own" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("own.placeholder")} autoComplete="off" enterKeyHint="search" className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground" /></div>
        <button type="submit" disabled={state === "busy" || !text.trim()} className={`dab inline-flex min-h-14 items-center justify-center gap-2 px-7 text-lg font-semibold disabled:opacity-60 ${ring}`}>{state === "busy" && <Spinner className="border-current border-t-transparent" />}{t("own.go")}</button>
      </form>
      <div className="mt-4 max-w-[38rem]">
        {state === "failed" && <p role="alert" className="font-semibold text-trail">{t("own.searchFailed")}</p>}
        {found && !found.length && <p role="status">{t("own.none")}</p>}
        {found && found.length > 0 && (
          <ul className="float cut p-2">{found.map((f) => (
            <li key={f.key}><button type="button" onClick={() => navigate(address(f))} className={`flex min-h-13 w-full flex-wrap items-baseline justify-between gap-x-3 rounded-[1.2rem] px-3 py-2.5 text-left hover:bg-muted ${ring}`}><span className="font-display text-[1.3rem] leading-tight font-medium">{f.name}</span><span className="text-[0.95rem] text-muted-foreground">{f.where}</span></button></li>
          ))}</ul>
        )}
      </div>
      <h2 className="mt-12 font-display text-[2rem] leading-tight font-medium tracking-tight">{t("own.ranges")}</h2>
      <Ranges className="mt-5" />
      <p className="mt-10 max-w-[46rem] leading-relaxed text-muted-foreground">{t("own.about")}</p>
    </main>
  );
}

/** A print of any place. The settings that were made by eye for the wall are worked out from the heights. */
function OwnStudio({ name, where, lat, lon, scale }: { name: string; where: string; lat: number; lon: number; scale: number }) {
  const [query, setQuery] = useSearchParams(), named = query.get("toppar") === "1";
  const mid = useMemo(() => ({ lat, lon }), [lat, lon]), id = `egen:${lat},${lon},${scale}`, close = scale <= SCALES.trails;
  const near = useLoaded(`${id}-near`, () => ownGround(mid, scale)), ways = useLoaded(`${id}-trails`, () => (close ? trails(mid, scale) : Promise.resolve([])));
  // Asked for only when they are wanted, for the servers are run by volunteers.
  const tops = useLoaded(`${id}-peaks-${named}`, () => (close && named ? peaks(mid, scale) : Promise.resolve([]))), topsFound = tops.state === "ready" ? tops.value : null;
  const found = ways.state === "ready" ? ways.value : null;
  const ground = useMemo<Ground | null>(() => near.state === "ready" ? {
    id, name, under: where, view: near.value.view, grid: near.value.grid, borders: [], standard: 23, peaks: topsFound,
    tracks: (found ?? []).map((r) => { const km = r.km.toLocaleString(locale, { maximumFractionDigits: 1 }); return { slug: r.slug, title: r.name, facts: t("own.facts", { km }), under: r.name, lines: r.lines }; }),
  } : null, [near, found, topsFound, id, name, where]);
  const first = found?.[0]?.slug;
  const to = useCallback((what: { lat: number; lon: number; scale: number }) => setQuery((q) => { q.set("lat", what.lat.toFixed(5)); q.set("lon", what.lon.toFixed(5)); q.set("skala", String(Math.round(what.scale)));
    // Another crop puts the trails in another order, and the one that is drawn should stay.
    if (first && !q.get("led")) q.set("led", first);
    return q;
  }, { replace: true, preventScrollReset: true }), [setQuery, first]);
  const move = useCallback((x: number, y: number) => { to({ ...fromFlat(mid, -x * scale, y * scale), scale }); return true; }, [mid, scale, to]);
  const zoom = (by: number) => to({ ...mid, scale: Math.min(SCALES.most, Math.max(SCALES.least, scale * by)) });
  const land = useCallback(() => ownLand(mid, scale), [mid, scale]);
  const wide = (scale * 50) / 1000, small = `rim min-h-11 flex-1 px-3 font-semibold disabled:opacity-40 ${ring}`;
  const crop = (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3 px-1"><h2 className="font-semibold">{t("own.crop")}</h2><span className="text-[0.95rem] text-muted-foreground">{t("own.wide", { km: wide.toLocaleString(locale, { maximumFractionDigits: wide < 20 ? 1 : 0 }) })}</span></div>
      <div className="flex gap-2"><button type="button" onClick={() => zoom(1 / 1.35)} disabled={scale <= SCALES.least} className={small}>{t("own.in")}</button><button type="button" onClick={() => zoom(1.35)} disabled={scale >= SCALES.most} className={small}>{t("own.out")}</button></div>
      <p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{near.state === "ready" && near.value.relief < FLAT ? t("own.flat") : <>{t("own.drag")}<span className="max-lg:hidden"> {t("own.keys")}</span></>}</p>
    </div>
  );
  const note = !close ? t("own.trailsFar") : ways.state === "loading" ? t("own.trailsLooking") : ways.state === "failed" ? t("own.trailsFailed") : found!.length ? t("own.trailsSome") : t("own.trailsNone");
  return <Workshop ground={ground} name={name} keep={`egen:${name}`} failed={near.state === "failed"} onAgain={near.again} land={land} crop={crop} onMove={move} standardNote={t("own.standard")} credit="© OpenStreetMap contributors · Terrain Tiles"
    notice={<><Experiment /> <span className="ml-1.5">{t("own.notice")}</span></>}
    namesNote={!close ? t("names.far") : tops.state === "loading" ? t("names.looking") : tops.state === "failed" ? <>{t("names.failed")} <button type="button" onClick={tops.again} className="min-h-11 font-semibold underline underline-offset-3">{t("common.tryAgain")}</button></> : tops.value.length ? null : t("names.none")}
    trailsNote={<p className="px-1 text-[0.95rem] leading-snug text-muted-foreground">{note}{ways.state === "failed" && <> <button type="button" onClick={ways.again} className="min-h-11 font-semibold underline underline-offset-3">{t("common.tryAgain")}</button></>}</p>} />;
}
