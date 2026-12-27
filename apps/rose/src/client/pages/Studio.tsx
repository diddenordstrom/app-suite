import { useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { placeOf, routePoints, type Motif, type Place, type Route } from "@/shared/places";
import { around, PAGE, rows, SIZES, type SizeId } from "@/shared/print";
import { LAND, land, picture, walk } from "@/shared/scene";
import { Drawing } from "../components/Drawing";
import { Finder } from "../components/Finder";
import { BackIcon } from "../components/icons";
import { Thanks } from "../components/Thanks";
import { MotifPart, ProfilePart, RoutePart, SizePart, TextPart, Tray } from "../components/Parts";
import { loadGlyphs, loadGrid, useLoaded } from "../data";
import { makePdf, save, type MadePdf } from "../pdf";
import { sizeName } from "../format";
import { t } from "../i18n";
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
    <div aria-hidden="true" className="pointer-events-none absolute top-[43.57%] left-1/2 h-[142.86%] w-[320%] -translate-1/2 opacity-35 [mask-image:radial-gradient(closest-side,#000_72%,transparent)] land">
      <Drawing marks={marks} page={LAND} />
    </div>
  );
}

function Panel({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return <section className={cn("float flex flex-col gap-3 rounded-[1.75rem] p-4", className)}>{title && <h2 className="px-1.5 pt-1 font-display text-[1.55rem] leading-tight font-medium tracking-tight">{title}</h2>}{children}</section>;
}

type Tab = "motif" | "route" | "text" | "size";

function Studio({ place }: { place: Place }) {
  const [query, setQuery] = useSearchParams();
  const route: Route = place.routes.find((r) => r.slug === query.get("led")) ?? place.routes[0];
  const motif: Motif = query.get("motiv") === "linjer" ? "lines" : "map", profile = query.get("profil") === "1";
  const size = SIZES.find((s) => s.id === query.get("storlek")) ?? SIZES[1];
  const choose = (key: string, value: string | null) => setQuery((q) => { if (value) q.set(key, value); else q.delete(key); return q; }, { replace: true, preventScrollReset: true });

  const [words, setWord] = useWords(place);
  const [tab, setTab] = useState<Tab>("motif");
  const [work, setWork] = useState<"idle" | "busy" | "failed">("idle"), [made, setMade] = useState<MadePdf | null>(null);

  const glyphs = useLoaded("glyphs", loadGlyphs), near = useLoaded(`${place.id}-near`, () => loadGrid(place.id, "near"));
  const failed = glyphs.state === "failed" || near.state === "failed";
  const drawn = useMemo(() => (glyphs.state === "ready" && near.state === "ready" ? picture(place, route, motif, profile, near.value, glyphs.value) : null), [glyphs, near, place, route, motif, profile]);
  const framed = useMemo(() => (glyphs.state === "ready" ? around(glyphs.value, words) : null), [glyphs, words]);
  const sides = useMemo(() => (near.state === "ready" ? Object.fromEntries(place.routes.map((r) => [r.id, walk(near.value, routePoints(r.id), 60)])) : {}), [near, place]);

  const download = async () => {
    if (!drawn || !framed) return;
    setWork("busy");
    try {
      const pdf = await makePdf([...drawn, ...framed], size, words.title.trim() || place.name);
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

  const routes = <RoutePart routes={place.routes} chosen={route} sides={sides} onChoose={(r) => choose("led", r === place.routes[0] ? null : r.slug)} />;
  const text = (id: string) => <TextPart id={id} words={words} onWord={setWord} glyphs={glyphs.state === "ready" ? glyphs.value : null} />;
  const motifs = <><MotifPart value={motif} onChange={(m) => choose("motiv", m === "lines" ? "linjer" : null)} /><ProfilePart on={profile} onChange={(on) => choose("profil", on ? "1" : null)} /></>;
  const sizes = <SizePart value={size.id} onChange={(s: SizeId) => choose("storlek", s === SIZES[1].id ? null : s)} />;
  const button = (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void download()} disabled={!drawn || !framed || work === "busy"} aria-busy={work === "busy"} className="inline-flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full bg-primary px-6 text-lg font-semibold text-primary-foreground transition duration-100 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 motion-safe:active:scale-[0.98]">{work === "busy" ? t("download.busy") : t("download")}</button>
      {work === "failed" ? <p role="alert" className="text-center font-semibold text-trail">{t("download.failed")}</p> : <p className="text-center text-[0.95rem] text-muted-foreground max-lg:sr-only">{t("download.free")}</p>}
    </div>
  );
  const wordsTop = glyphs.state === "ready" ? Math.min(66, ...rows(glyphs.value, words).rows.map((r) => r.y - r.style.size)) : 56;

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-terrain lg:h-auto lg:min-h-dvh">
      <h1 className="sr-only">{t("studio.preview", { place: place.name })}</h1>
      <header className="relative z-20 flex gap-3 px-3.5 pt-[calc(0.875rem+env(safe-area-inset-top))] lg:px-5 lg:pt-5">
        <Link to="/" className="float hidden h-14 items-center gap-1.5 rounded-full pr-5 pl-3.5 text-[1.05rem] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:inline-flex"><BackIcon />{t("studio.back")}</Link>
        <Finder floating className="flex-1 lg:max-w-[25rem]" before={<Link to="/" aria-label={t("studio.back")} className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring lg:hidden"><BackIcon /></Link>} />
      </header>

      <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(17rem,19rem)_minmax(0,1fr)_minmax(18rem,21rem)] lg:items-center lg:gap-8 lg:p-8 xl:px-14">
        <div className="relative z-10 hidden flex-col gap-4 lg:flex">
          <Panel title={place.routes.length > 1 ? t("route.which") : t("route.one")}>{routes}</Panel>
          <Panel title={t("tab.text")}>{text("wide")}</Panel>
        </div>

        <div className="@container-size flex min-h-0 flex-1 items-center justify-center p-4 lg:h-[calc(100dvh-9rem)] lg:min-h-[34rem] lg:p-0">
          <div className="relative aspect-[5/7] w-[min(100cqw,71.4cqh)] flex-none">
            <Terrain place={place} />
            <div role="img" aria-label={t("studio.preview", { place: place.name })} className="absolute inset-0 bg-white shadow-[0_1px_2px_var(--shade),0_30px_70px_var(--shade)]">
              {drawn && <Drawing marks={drawn} page={PAGE} />}
              {framed && <Drawing marks={framed} page={PAGE} />}
            </div>
            {!drawn && !failed && <p role="status" className="absolute inset-x-0 top-[38%] flex items-center justify-center gap-2.5 text-[#45504d]"><Spinner />{t("studio.loading")}</p>}
            {failed && <div role="alert" className="absolute inset-x-[12%] top-[32%] flex flex-col items-center gap-3 text-center text-[#121014]"><p>{t("studio.failed")}</p><button type="button" onClick={() => { if (glyphs.state === "failed") glyphs.again(); if (near.state === "failed") near.again(); }} className="min-h-11 rounded-full border-[1.5px] border-current px-5 font-semibold">{t("common.tryAgain")}</button></div>}
            {framed && <button type="button" onClick={editText} aria-label={t("text.edit")} title={t("text.edit")} style={{ top: `${((wordsTop - 0.6) / PAGE.h) * 100}%` }} className="absolute inset-x-[7%] bottom-[5%] cursor-text rounded-lg hover:outline-2 hover:outline-[#43309a]/50 focus-visible:outline-2 focus-visible:outline-[#43309a]" />}
          </div>
        </div>

        <Panel className="relative z-10 hidden gap-5 p-5 lg:flex">
          <div className="flex flex-col gap-2"><h2 className="px-0.5 text-[1.06rem] font-bold">{t("tab.motif")}</h2>{motifs}</div>
          <div className="flex flex-col gap-2"><h2 className="px-0.5 text-[1.06rem] font-bold">{t("size.title")}</h2>{sizes}</div>
          {button}
        </Panel>

        <div className="float relative z-10 flex flex-col gap-3 rounded-t-[2rem] px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:hidden">
          <Tray label={t("tab.label")} value={tab} onChange={setTab} options={(["motif", "route", "text", "size"] as const).map((id) => ({ id, label: t(`tab.${id}`) }))} />
          <div className="no-bar flex h-[10.5rem] flex-col gap-2 overflow-y-auto p-0.5 [&>:first-child]:mt-auto [&>:last-child]:mb-auto">
            {tab === "motif" ? motifs : tab === "route" ? routes : tab === "text" ? text("small") : <><h2 className="font-bold">{t("size.title")}</h2>{sizes}<p className="text-[0.95rem] text-muted-foreground">{t("download.free")}</p></>}
          </div>
          {button}
        </div>
      </main>
      {made && <Thanks pdf={made} size={sizeName(size)} onClose={() => setMade(null)} />}
    </div>
  );
}
