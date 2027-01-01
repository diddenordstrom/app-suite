/** Where a print is made: the print in the middle, what can be changed around it or under tabs, and how it is lifted, dragged and downloaded. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Mark } from "@/shared/draw";
import type { Painting } from "@/shared/paint";
import type { Palette } from "@/shared/palettes";
import { downOf, PAPER, PHONE, SCREEN } from "@/shared/phone";
import { PAGE } from "@/shared/print";
import { inkOn } from "@/shared/sky";
import { Beta } from "./Beta";
import { Drawing, Paint } from "./Drawing";
import { Finder } from "./Finder";
import { BackIcon } from "./icons";
import { Tray } from "./Parts";
import { Preview } from "./Preview";
import { Thanks } from "./Thanks";
import { canHand, save, type MadeFile } from "../files";
import { sizeName } from "../format";
import { t } from "../i18n";
import { useTitle } from "../title";
import { cn, Spinner } from "../ui";

export const Panel = ({ children, className }: { children: ReactNode; className?: string }) => <section className={cn("float cut flex flex-col gap-3 p-5", className)}>{children}</section>;
export const Part = ({ title, children, large }: { title: string; children: ReactNode; large?: boolean }) =>
  <div className="flex flex-col gap-2"><h2 className={cn("px-1", large ? "pb-1 font-display text-[1.55rem] leading-tight font-medium tracking-tight" : "font-semibold")}>{title}</h2>{children}</div>;


export interface Tab<T extends string> { id: T; label: string; body: ReactNode }
export interface BenchProps<T extends string> {
  /** What the print is of. */
  place: string;
  palette: Palette;
  /** The paint, once there is any, the drawings that lie on it, and the words. */
  painting: Painting | null;
  layers: readonly (readonly Mark[] | null)[];
  written: readonly Mark[] | null;
  /** A new painting is on its way. */
  busy: boolean;
  ready: boolean;
  failed: boolean;
  onAgain: () => void;
  /** The same painting, finer. */
  fine: () => Promise<Painting>;
  make: () => Promise<MadeFile>;
  size: { id: string; w: number; h: number };
  /** What the print is laid out on, when that isn't an upright 50 × 70. */
  page?: { w: number; h: number };
  /** What to say when it can't be shown. */
  sorry?: string;
  terrain?: ReactNode;
  notice?: ReactNode;
  /** The panels are higher than the screen, so the print follows along. */
  tall?: boolean;
  left: ReactNode;
  right: ReactNode;
  tabs: readonly Tab<T | "text">[];
  tab: T | "text";
  onTab: (t: T | "text") => void;
  /** What a drag across the print does, in centimetres of it. It answers false when the picture couldn't be moved any further. */
  onMove?: (x: number, y: number) => boolean;
}

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** How far an arrow moves the picture, in centimetres of the print. */
const STEP = 2;

/** Where the clock of a phone will be, so that the empty space explains itself; it isn't in the picture. */
const Clock = ({ on, paper }: { on?: Mark; paper: string }) => <span aria-hidden="true" style={{ color: inkOn(on?.fill && on.path[1] < 0 ? on.fill : paper) }} className="absolute inset-x-0 top-[8%] text-center text-[clamp(2rem,9cqh,5.5rem)] leading-none font-medium tracking-tight opacity-25">9:41</span>;

export function Bench<T extends string>({ place, palette, painting, layers, written, busy, ready, failed, onAgain, fine: paintFine, make, size, terrain, notice, tall, left, right, tabs, tab, onTab, onMove, page = PAGE, sorry }: BenchProps<T>) {
  useTitle(place);
  const [work, setWork] = useState<"idle" | "busy" | "failed">("idle"), [made, setMade] = useState<MadeFile | null>(null), last = useRef<string | null>(null);
  const download = async () => {
    if (!ready) return;
    setWork("busy");
    try {
      const file = await make();
      if (!canHand(file)) save(file);
      // A TIFF can be a hundred megabytes, so the one before is let go of.
      if (last.current) URL.revokeObjectURL(last.current);
      last.current = file.url;
      setMade(file);
      setWork("idle");
    } catch (e) {
      console.error(e);
      setWork("failed");
    }
  };
  // A drag moves the picture under the frame; the new ground comes when it is let go.
  const [pull, setPull] = useState<{ x: number; y: number } | null>(null), from = useRef<{ x: number; y: number; wide: number } | null>(null);
  useEffect(() => { if (!from.current) setPull(null); }, [painting]);
  const paper = useRef<HTMLDivElement>(null), [lifted, setLifted] = useState(false), [fine, setFine] = useState<Painting | null>(null), moved = useRef(false);
  const lift = () => {
    if (!ready) return;
    setFine(null);
    setLifted(true);
    // The large one is painted anew, finer, and takes the place of the small one's paint when it is dry.
    paintFine().then(setFine, () => undefined);
  };
  const hangs = useCallback(() => paper.current?.getBoundingClientRect() ?? null, []), putDown = useCallback(() => setLifted(false), []);
  const drag = onMove && {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => { if (!ready) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, wide: e.currentTarget.clientWidth }; },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => { if (from.current) setPull({ x: e.clientX - from.current.x, y: e.clientY - from.current.y }); },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      const f = from.current;
      from.current = null;
      if (!f) return;
      const k = page.w / f.wide, x = (e.clientX - f.x) * k, y = (e.clientY - f.y) * k;
      // A tap lifts the print; only a drag moves it.
      moved.current = Math.hypot(e.clientX - f.x, e.clientY - f.y) > 8;
      if (!moved.current || !onMove(x, y)) setPull(null);
    },
    onPointerCancel: () => { from.current = null; setPull(null); },
    // The arrows do what a drag that way does.
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      const way = ARROWS[e.key];
      if (!way || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      if (ready) onMove(way[0] * STEP, way[1] * STEP);
    },
    "aria-keyshortcuts": Object.keys(ARROWS).join(" "),
  };
  // On a phone the page lies on a taller screen, a bit down.
  const night = !!palette.night, paperHex = palette.night?.paper ?? PAPER, phone = size.id === PHONE.id, frame = phone ? SCREEN : page, lies = phone ? { top: `${(downOf(page) / SCREEN.h) * 100}%`, height: `${(page.h / SCREEN.h) * 100}%` } : { top: 0, height: "100%" };
  /** The words on the print lead to where they are changed. */
  const editText = () => {
    onTab("text");
    // The panel for wide screens and the one for phones both have the fields; only one of them shows.
    requestAnimationFrame(() => [...document.querySelectorAll<HTMLInputElement>("[data-words] input")].find((i) => i.offsetParent)?.focus());
  };

  const button = (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void download()} disabled={!ready || work === "busy"} aria-busy={work === "busy"} className="dab inline-flex min-h-14 w-full items-center justify-center gap-2.5 px-6 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:opacity-60">{work === "busy" ? <><Spinner className="border-current border-t-transparent" />{t("download.busy")}</> : t("download")}</button>
      {work === "failed" ? <p role="alert" className="text-center font-semibold text-trail">{t("download.failed")}</p> : <p className="text-center text-[0.95rem] text-muted-foreground max-lg:sr-only">{t(phone ? "download.free.phone" : "download.free")}</p>}
    </div>
  );

  return (
    <div style={{ "--wall": `light-dark(${palette.wall[0]}, ${palette.wall[1]})` } as CSSProperties} className="relative flex h-dvh flex-col overflow-hidden bg-wall transition-colors duration-700 lg:h-auto lg:overflow-clip lg:min-h-dvh">
      <h1 className="sr-only">{t("studio.preview", { place })}</h1>
      <header className="relative z-20 flex items-center gap-3 px-3.5 pt-[calc(0.875rem+env(safe-area-inset-top))] lg:px-5 lg:pt-5">
        <Link to="/" className="float cut hidden h-14 items-center gap-1.5 pr-5 pl-3.5 text-[1.05rem] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:inline-flex"><BackIcon />{t("studio.back")}</Link>
        <Finder floating className="flex-1 lg:max-w-[25rem]" before={<Link to="/" aria-label={t("studio.back")} className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring lg:hidden"><BackIcon /></Link>} />
        <p className="ml-auto hidden items-center gap-2.5 text-[0.95rem] lg:flex"><Beta />{t("beta.studio").replace(/^Beta\. /, "")}</p>
        <Beta className="lg:hidden" />
      </header>

      {notice && <p className="relative z-10 mx-auto mt-3 max-w-[60rem] px-4 text-center text-[0.95rem] leading-snug max-lg:hidden">{notice}</p>}
      <main className={cn("flex min-h-0 flex-1 flex-col flat:flex-row lg:grid lg:grid-cols-[minmax(17rem,19.5rem)_minmax(0,1fr)_minmax(20rem,22rem)] lg:gap-8 lg:px-8 lg:py-6 xl:px-12", tall ? "lg:items-start" : "lg:items-center")}>
        <div className="relative z-10 hidden flex-col gap-4 lg:flex">
          {left}
        </div>

        <div className={cn("@container-size flex min-h-0 flex-1 items-center justify-center p-4 lg:sticky lg:top-6 lg:h-[calc(100dvh-8.5rem)] lg:min-h-[36rem] lg:self-start lg:p-0", tall && "lg:h-[calc(100dvh-10rem)]")}>
          <div style={{ aspectRatio: `${frame.w} / ${frame.h}`, width: `min(100cqw, ${(frame.w / frame.h) * 100}cqh)` }} className="relative flex-none">
            {terrain && <div style={lies} className="absolute inset-x-0">{terrain}</div>}
            <div ref={paper} style={{ background: paperHex }} role="img" data-painted={ready ? "yes" : "no"} aria-label={t("studio.preview", { place })} className={cn("absolute inset-0 overflow-hidden", lifted && "invisible", phone && "rounded-[9%/4.15%]", "shadow-[0_1px_2px_var(--shade),0_30px_70px_var(--shade)]")}>
              <div style={lies} className="absolute inset-x-0">
              <div className="absolute inset-0" style={pull ? { transform: `translate(${pull.x}px, ${pull.y}px)` } : undefined}>
              {painting && <Paint painting={painting} night={night} className={cn("transition-opacity duration-300", busy && "opacity-60")} />}
              {layers.map((marks, i) => marks && marks.length > 0 && <Drawing key={i} marks={marks} page={page} />)}
              </div>
              {written && <Drawing marks={written} page={page} />}
              </div>
              {phone && <Clock on={layers[0]?.[0]} paper={paperHex} />}
            </div>
            {!painting && !failed && <p role="status" className={cn("absolute inset-x-0 top-[38%] flex items-center justify-center gap-2.5", night ? "text-[#cfc6c0]" : "text-[#665a5c]")}><Spinner />{t("studio.loading")}</p>}
            {failed && <div role="alert" className={cn("absolute inset-x-[12%] top-[32%] flex flex-col items-center gap-3 text-center", night ? "text-[#f3ece4]" : "text-[#2f272a]")}><p>{sorry ?? t("studio.failed")}</p><button type="button" onClick={onAgain} className="min-h-11 rounded-[1.4rem_1.8rem_1.5rem_1.9rem] border-[1.5px] border-current px-5 font-semibold">{t("common.tryAgain")}</button></div>}
            {/* It stays while the next is being painted, or the keyboard would lose its place. */}
            {painting && !failed && <button type="button" aria-disabled={!ready} {...drag} onClick={() => { if (moved.current) moved.current = false; else lift(); }} aria-label={t("studio.lift")} title={t("studio.lift")} className={cn("absolute inset-0 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring", onMove ? "cursor-grab touch-none active:cursor-grabbing" : "cursor-zoom-in")} />}
            {written && <div style={lies} className="pointer-events-none absolute inset-x-0"><button type="button" onClick={editText} aria-label={t("text.edit")} title={t("text.edit")} className="absolute inset-x-[7%] top-[84%] bottom-[4%] pointer-events-auto hidden cursor-text lg:block rounded-xl hover:outline-2 hover:outline-[#8a3f2c]/40 focus-visible:outline-2 focus-visible:outline-[#8a3f2c]" /></div>}
          </div>
        </div>

        {/* In the middle of the screen when there is room, and otherwise from the top, so that the button is as high up as it can be. */}
        <div className={cn("relative z-10 hidden flex-col justify-center self-start lg:flex", !tall && "min-h-[calc(100dvh-8.5rem)]")}>
          <Panel className="gap-5">
            {right}
            {button}
          </Panel>
        </div>

        <div className="float relative z-10 flex flex-col gap-3 rounded-t-[2.2rem_1.7rem] px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] flat:w-[min(24rem,58%)] flat:rounded-tr-none flat:pr-[calc(1rem+env(safe-area-inset-right))] lg:hidden">
          <Tray tight label={t("tab.label")} value={tab} onChange={onTab} options={tabs} />
          <div className="no-bar flex h-[11.25rem] flat:h-auto flat:min-h-0 flat:flex-1 flex-col gap-2.5 overflow-y-auto p-0.5 [&>:first-child]:mt-auto [&>:last-child]:mb-auto">{tabs.find((o) => o.id === tab)?.body}</div>
          {button}
        </div>
      </main>
      {lifted && painting && (
        <Preview page={frame} paper={night ? paperHex : undefined} from={hangs} label={t("studio.preview", { place })} onDown={putDown}>
          <div style={lies} className="absolute inset-x-0">
            <Paint painting={fine ?? painting} night={night} />
            {layers.map((marks, i) => marks && marks.length > 0 && <Drawing key={i} marks={marks} page={page} />)}
            {written && <Drawing marks={written} page={page} />}
          </div>
        </Preview>
      )}
      {made && <Thanks file={made} size={sizeName(size)} onClose={() => setMade(null)} />}
    </div>
  );
}
