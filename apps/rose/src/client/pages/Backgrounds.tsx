import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { nightOf } from "@/shared/night";
import { paletteOf } from "@/shared/palettes";
import { downOf, PAPER, SCREEN } from "@/shared/phone";
import { FIGURES, groundOf, GROUNDS, SIGNS } from "@/shared/sky";
import { Drawing, Paint } from "../components/Drawing";
import { BackIcon } from "../components/icons";
import { ModePart, NamesPart, Tray } from "../components/Parts";
import { usePicks } from "../components/picks";
import { Thanks } from "../components/Thanks";
import { canHand, makeKit, save, type MadeFile } from "../files";
import { t } from "../i18n";
import { mountains, signs, type Piece, type Sheet } from "../kit";
import { useTitle } from "../title";
import { Spinner } from "../ui";
import { Colours, FIGURES_HUNG, HUNG } from "./Sky";

export const KIT = "/bakgrunder";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
/** Fine enough for a picture that is as wide as a stamp. */
const SMALL = 9;

function Screen({ sheet }: { sheet: Sheet | null }) {
  return (
    <span style={{ aspectRatio: `${SCREEN.w} / ${SCREEN.h}`, background: sheet?.paper ?? PAPER }} className="relative block w-full overflow-hidden rounded-[9%/4.15%] shadow-[0_1px_2px_var(--shade),0_14px_34px_var(--shade)]">
      {sheet && <span style={{ top: `${(downOf(sheet.page) / SCREEN.h) * 100}%`, height: `${(sheet.page.h / SCREEN.h) * 100}%` }} className="absolute inset-x-0 block">{sheet.painting && <Paint painting={sheet.painting} night={!!sheet.paper} />}<Drawing marks={sheet.marks} page={sheet.page} /></span>}
    </span>
  );
}
/** Small ones of them all, each shown as soon as it is painted; those before stay until then. */
function useSmall(key: string, pieces: readonly Piece[]) {
  const [sheets, setSheets] = useState<Record<string, Sheet>>({}), [lost, setLost] = useState(false), [round, setRound] = useState(0);
  useEffect(() => {
    let here = true;
    setLost(false);
    const soon = setTimeout(() => {
      void (async () => {
        try {
          for (const p of pieces) { const sheet = await p.make(SMALL); if (!here) return; setSheets((s) => ({ ...s, [p.id]: sheet })); }
        } catch (e) { console.error(e); if (here) setLost(true); }
      })();
    }, 30);
    return () => { here = false; clearTimeout(soon); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says all that is painted
  }, [key, round]);
  return { sheets, lost, again: () => setRound((n) => n + 1) };
}

/** Many backgrounds for a phone at once, in colours of one's own. */
export function Backgrounds() {
  useTitle(t("kit.title"));
  const { query, choose, motif, day, parts } = usePicks({ standardNote: "" }), figures = query.get("kit") === "stjarnbilder", sky = figures || query.get("kit") === "stjarntecken", worded = query.get("text") !== "0", ground = query.get("bakgrund"), night = query.get("lage") === "morkt", palette = night ? nightOf(day) : day;
  const key = JSON.stringify(sky ? ["sky", figures, ground, worded, night] : [palette.id, motif, worded, night]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says all that is chosen
  const pieces = useMemo(() => (sky ? signs(figures ? FIGURES : SIGNS, ground ? [ground] : figures ? FIGURES_HUNG : HUNG, worded, night) : mountains({ palette, motif, worded }, query.get("farg"))), [key]), { sheets, lost, again } = useSmall(key, pieces);
  const [now, setNow] = useState<number | null>(null), [failed, setFailed] = useState(false), [made, setMade] = useState<MadeFile | null>(null);
  const download = async () => {
    setNow(0);
    setFailed(false);
    try {
      const kit = await makeKit(`${t(figures ? "kit.figures" : sky ? "kit.signs" : "kit.mountains")} ${sky ? "" : palette.id.slice(0, 12)}${night ? " morkt" : ""}`, pieces, setNow);
      if (!canHand(kit)) save(kit);
      setMade(kit);
    } catch (e) { console.error(e); setFailed(true); }
    setNow(null);
  };
  const busy = now !== null, head = (said: string) => <h2 className="px-1 font-semibold">{said}</h2>;
  return (
    <main className="mx-auto flex min-h-dvh max-w-[90rem] flex-col px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-16 sm:px-10 sm:pt-6">
      <Link to="/" className={`-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl px-2 font-semibold ${ring}`}><BackIcon />{t("studio.back")}</Link>
      <h1 className="mt-8 font-display text-[2.75rem] leading-none font-medium tracking-[-0.035em] text-balance sm:mt-12 sm:text-[4.5rem]">{t("kit.title")}</h1>
      <p className="mt-5 max-w-[40rem] text-lg leading-snug sm:text-xl">{t("kit.lead")}</p>
      <div className="mt-9 grid items-start gap-x-14 gap-y-10 lg:grid-cols-[22rem_1fr]">
        {/* While it paints, what is painted stays as it was chosen. */}
        <section inert={busy} className="float cut flex flex-col gap-4 p-5 lg:sticky lg:top-6">
          <Tray tight label={t("kit.what")} value={figures ? "figures" : sky ? "signs" : "mountains"} onChange={(v) => choose({ kit: v === "signs" ? "stjarntecken" : v === "figures" ? "stjarnbilder" : null })} options={[{ id: "mountains", label: t("kit.mountains") }, { id: "figures", label: t("kit.figures") }, { id: "signs", label: t("kit.signs") }]} />
          {sky ? <div className="flex flex-col gap-2">{head(t("sky.ground"))}
            <Tray label={t("sky.ground")} value={ground ? "same" : "each"} onChange={(v) => choose({ bakgrund: v === "same" ? GROUNDS[1].id : null })} options={[{ id: "each", label: t("kit.each") }, { id: "same", label: t("kit.same") }]} />
            {ground && <Colours value={groundOf(ground)} onChange={(v) => choose({ bakgrund: v })} />}
          </div> : <>
            <div className="flex flex-col gap-2">{head(t("palette"))}{parts.colours}</div>
            {!palette.bare && <div className="flex flex-col gap-2">{head(t("tab.motif"))}{parts.motif}</div>}
          </>}
          <div className="flex flex-col gap-2">{head(t("mode"))}<ModePart night={night} onChange={(on) => choose({ lage: on ? "morkt" : null })} /></div>
          <div className="flex flex-col gap-2">{head(t("kit.names"))}<NamesPart label={t("kit.names")} value={worded} onChange={(on) => choose({ text: on ? null : "0" })} /></div>
          <button type="button" onClick={() => void download()} disabled={busy} aria-busy={busy} className="dab mt-1 inline-flex min-h-14 w-full items-center justify-center gap-2.5 px-6 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:opacity-60">{busy ? <><Spinner className="border-current border-t-transparent" />{t("kit.busy", { now: Math.min(now + 1, pieces.length), count: pieces.length })}</> : t("kit.download", { count: pieces.length })}</button>
          {failed ? <p role="alert" className="text-center font-semibold text-trail">{t("kit.failed")}</p> : <p className="text-center text-[0.95rem] text-muted-foreground">{t("download.free.phone")}</p>}
        </section>
        <div>
          <p className="mb-5 text-muted-foreground">{t("kit.hint")}</p>
          {lost && <p role="alert" className="mb-5">{t("kit.failed")} <button type="button" onClick={again} className="min-h-11 font-semibold underline underline-offset-3">{t("common.tryAgain")}</button></p>}
          <ul className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 sm:gap-x-9 sm:gap-y-10 xl:grid-cols-4">
            {pieces.map((p) => (
              <li key={p.id}><Link to={p.to} aria-label={t("kit.open", { place: p.name })} className={`block rounded-2xl transition-transform duration-300 motion-safe:hover:-translate-y-1 ${ring}`}><Screen sheet={sheets[p.id] ?? null} /><span className="mt-3 block text-center font-semibold">{p.name}</span></Link></li>
            ))}
          </ul>
        </div>
      </div>
      {made && <Thanks file={made} size="" onClose={() => setMade(null)} />}
    </main>
  );
}

const SHOWN: { colour: string; at: number; night?: boolean }[] = [{ colour: "isbjorn", at: 0, night: true }, { colour: "rav", at: 3 }];
/** On the first page: two mountains and a sign, painted here and now once they are nearly in view. */
export function KitWall({ heading, ring: around }: { heading: string; ring: string }) {
  const [near, setNear] = useState(false), [box, setBox] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!box) return;
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); watch.disconnect(); } }, { rootMargin: "300px" });
    watch.observe(box);
    return () => watch.disconnect();
  }, [box]);
  const pieces = useMemo(() => (near ? [...SHOWN.map(({ colour, at, night }) => mountains({ palette: night ? nightOf(paletteOf(colour)) : paletteOf(colour), motif: "height", worded: true }, colour)[at]), signs(FIGURES, ["terrakotta"], true)[0]] : []), [near]), { sheets } = useSmall(String(near), pieces);
  return (
    <section ref={setBox} className="grid items-center gap-x-16 gap-y-9 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1fr_1.2fr]">
      <div>
        <h2 className={heading}>{t("kit.wall")}</h2>
        <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{t("kit.wallBody")}</p>
        <Link to={KIT} className="dab mt-6 inline-flex min-h-14 items-center px-8 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("kit.start")}</Link>
      </div>
      <Link to={KIT} aria-label={t("kit.title")} className={`mx-auto grid w-full max-w-[34rem] grid-cols-3 gap-4 rounded-2xl sm:gap-8 ${around}`}>{[0, 1, 2].map((i) => <Screen key={i} sheet={(pieces[i] && sheets[pieces[i].id]) ?? null} />)}</Link>
    </section>
  );
}
