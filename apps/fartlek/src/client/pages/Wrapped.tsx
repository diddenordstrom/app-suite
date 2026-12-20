/**
 * Fartlek Wrapped (docs/decisions/fartlek-wrapped.md): the year as one scrolling timeline over the whole screen. A coral
 * route winds from side to side through every card and is drawn as you scroll; the dot is you, and the counter at the top
 * runs from 0 to the year's distance. Each card comes in with the scroll (heading, main number, details), counts and bars
 * follow it back and forth, and a swipe snaps to the next card. Cards without data are left out.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useApi } from "../http";
import { useFmt } from "../prefs";
import { fmtDay } from "../bits";
import { locale, t, type MsgKey } from "../i18n";
import { Logo } from "../ui/Logo";
import { drawShareImage, tokenColor, type ShareStat } from "../wrappedimage";
import { BUN_KCAL, CONSISTENCY, clockNounOf, KEBNEKAISE_M, SHOE_KM, SHARE_TRAITS, SHOE_LIFE, type WrappedResponse } from "@/shared/wrapped";
import { weekNumber } from "@/shared/dates";
import { fmtClock } from "@/shared/format";

/** How far below the top the drawn route's tip sits, as a share of the screen. */
const TIP_AT = 0.62;
const LEFT = 14;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 3);
const grp = (n: number) => Math.round(n).toLocaleString(locale);
const dec = (n: number, d = 1) => n.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v: number) => `${Math.round(v * 100)} %`;
const hm = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const day = (d: string) => fmtDay(d, { day: "numeric", month: "short" });

/** One card's way in: heading (a), main number (b), first details (c), the rest (d), each 0 → 1. */
interface Reveal { t: number; a: number; b: number; c: number; d: number }
const rise = (v: number, px = 32): CSSProperties => ({ opacity: v, transform: `translateY(${((1 - v) * px).toFixed(1)}px)` });

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(() => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduce;
}

interface Card { key: string; bg: string; light?: boolean; body: (r: Reveal) => ReactNode }

/** The loader's lap, ms: it runs at least one, so it never just flickers, and the cover comes in when a lap ends. */
const LAP_MS = 1000;

/** Where the loader's circle and year stood when the data came, so the cover's can come in from there. */
interface Handoff { emblem: DOMRect; year: DOMRect }

export function Wrapped() {
  // `?year=` from Home's card in January (last year's look-back); without it, this year.
  const [params] = useSearchParams();
  const asked = params.get("year");
  const { data, error } = useApi<WrappedResponse>(asked && /^\d{4}$/.test(asked) ? `/wrapped?year=${asked}` : "/wrapped");
  const navigate = useNavigate();
  const reduce = usePrefersReducedMotion();
  const emblem = useRef<SVGSVGElement>(null);
  const year = useRef<HTMLParagraphElement>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [lapsDone, setLapsDone] = useState(false);
  const loaded = !!(data || error);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  // The data waits for the lap it came in to end, so the arc lands where it stands on the cover. The ticks keep step
  // with the arc's CSS laps, both counted from when the loader mounted.
  useEffect(() => {
    if (lapsDone || reduce) return;
    const id = setInterval(() => {
      if (!loadedRef.current) return;
      if (emblem.current && year.current) setHandoff({ emblem: emblem.current.getBoundingClientRect(), year: year.current.getBoundingClientRect() });
      setLapsDone(true);
    }, LAP_MS);
    return () => clearInterval(id);
  }, [lapsDone, reduce]);
  const ready = loaded && (lapsDone || reduce);
  return (
    <div className="wr-dark fixed inset-0 z-[80] bg-background font-sans text-foreground" role="dialog" aria-modal="true" aria-label={t("wr.title")}>
      {!ready ? <CircleLoader year={data?.year ?? new Date().getFullYear()} emblem={emblem} yearRef={year} /> : data && !data.empty ? <Timeline w={data} handoff={reduce ? null : handoff} onClose={() => navigate("/")} /> : (
        <div className="grid h-full place-items-center p-8 text-center">
          <div className="space-y-4">
            <p className="text-muted-foreground">{error ? String(error) : data ? t("wr.empty", { year: data.year }) : t("wr.loading")}</p>
            <button type="button" className="press rounded-xl border border-border px-4 py-2 text-sm font-semibold" onClick={() => navigate("/")}>{t("wr.close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The cover's circle: two zone rings, the coral dot, and the coral arc that runs the laps while the year loads. */
function Emblem({ size, loading, svgRef, arcRef, className }: { size: number; loading?: boolean; svgRef?: Ref<SVGSVGElement>; arcRef?: Ref<SVGPathElement>; className?: string }) {
  const breathe = (delay: number): CSSProperties | undefined => (loading ? { animationDelay: `${delay}ms` } : undefined);
  return (
    <svg ref={svgRef} className={className} width={size} height={size} viewBox="0 0 170 170" aria-hidden="true">
      <circle className={loading ? "wr-breathe" : undefined} style={breathe(0)} cx="85" cy="85" r="62" fill="none" stroke="var(--zone-1)" strokeWidth="9" />
      <circle className={loading ? "wr-breathe" : undefined} style={breathe(-330)} cx="85" cy="85" r="42" fill="none" stroke="var(--zone-2)" strokeWidth="9" />
      <circle className={loading ? "wr-breathe" : undefined} style={breathe(-660)} cx="85" cy="85" r="22" fill="var(--signature)" />
      <path ref={arcRef} className={loading ? "wr-lap" : undefined} style={loading ? { animationDuration: `${LAP_MS}ms` } : undefined} d="M85 5 A80 80 0 0 1 158 52" fill="none" stroke="var(--signature)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/**
 * While the year is fetched: the cover's circle, larger, in the middle of the screen, with its coral arc running a lap a
 * second and the rings breathing (docs/decisions/fartlek-wrapped.md). When the data is in, the lap ends and the arc keeps
 * spinning, one more lap, while the circle and year move to their places on the cover and it comes to rest as they land. Under reduced motion nothing moves.
 */
function CircleLoader({ year, emblem, yearRef }: { year: number; emblem: Ref<SVGSVGElement>; yearRef: Ref<HTMLParagraphElement> }) {
  return (
    <div className="grid h-full place-items-center" role="status" aria-label={t("wr.loading")}>
      <div className="flex flex-col items-center">
        <Emblem size={238} loading svgRef={emblem} />
        <p ref={yearRef} className="mt-8 text-[34px] font-extrabold leading-[0.95] tracking-tighter">{year}</p>
        <p className="mt-5 text-sm font-semibold text-muted-foreground">{t("wr.loading")}</p>
      </div>
    </div>
  );
}

/** Plays an element in from where the loader's matching element stood: a move and a scale from its top left corner. */
function useComeFrom(el: RefObject<Element | null>, from: DOMRect | undefined, delay = 0) {
  useLayoutEffect(() => {
    const node = el.current;
    if (!node || !from || typeof node.animate !== "function") return;
    const to = node.getBoundingClientRect();
    if (to.bottom < 0 || to.top > innerHeight || !to.width) return;
    const k = from.width / to.width;
    const run = node.animate(
      [{ transformOrigin: "0 0", transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${k})` }, { transformOrigin: "0 0", transform: "none" }],
      { duration: 900, delay, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "backwards" },
    );
    return () => run.cancel();
  }, [el, from, delay]);
}

/** The cover's circle and year, played in from where the loader's stood. */
function CoverHead({ year, handoff, kicker }: { year: number; handoff: Handoff | null; kicker: ReactNode }) {
  const emblem = useRef<SVGSVGElement>(null);
  const arc = useRef<SVGPathElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useComeFrom(emblem, handoff?.emblem);
  useComeFrom(heading, handoff?.year, 60);
  // The arc keeps spinning while the circle shrinks: one more lap at the loader's pace, slowing to rest as it lands.
  useLayoutEffect(() => {
    const node = arc.current;
    if (!handoff || !node || typeof node.animate !== "function") return;
    const run = node.animate(
      [{ transformOrigin: "85px 85px", transform: "rotate(0deg)" }, { transformOrigin: "85px 85px", transform: "rotate(360deg)" }],
      { duration: 900, easing: "cubic-bezier(0.3, 0.3, 0.2, 1)" },
    );
    return () => run.cancel();
  }, [handoff]);
  return (
    <>
      <Emblem size={170} svgRef={emblem} arcRef={arc} className="-ml-1 mb-6" />
      <p className={`${handoff ? "wr-in-2 [animation-delay:400ms]" : "wr-in-2"} text-[15px] font-semibold uppercase tracking-wider text-signature`}>{kicker}</p>
      <h1 ref={heading} className={`${handoff ? "self-start" : "wr-in-2 self-start"} font-sans! text-[104px] font-extrabold! leading-[0.95] tracking-tighter`}>{year}</h1>
    </>
  );
}

function Timeline({ w, handoff, onClose }: { w: WrappedResponse; handoff: Handoff | null; onClose: () => void }) {
  const fmt = useFmt();
  const reduce = usePrefersReducedMotion();
  const cards = useCards(w, handoff);
  const scroller = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const sections = useRef<(HTMLElement | null)[]>([]);
  const [layout, setLayout] = useState<{ tops: number[]; heights: number[]; width: number; vh: number }>({ tops: [], heights: [], width: 390, vh: 800 });
  const [view, setView] = useState({ st: 0, tipX: 0, tipY: 0, drawn: 0, len: 0 });
  const raf = useRef(0);

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const tops = sections.current.map((s) => s?.offsetTop ?? 0), heights = sections.current.map((s) => s?.offsetHeight ?? 0);
    const width = sections.current[0]?.offsetWidth ?? el.clientWidth;
    setLayout((l) => (l.vh === el.clientHeight && l.width === width && l.tops.join() === tops.join() && l.heights.join() === heights.join() ? l : { tops, heights, width, vh: el.clientHeight }));
  }, []);
  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (scroller.current) ro.observe(scroller.current);
    sections.current.forEach((s) => s && ro.observe(s));
    return () => ro.disconnect();
  }, [measure, cards.length]);

  const update = useCallback(() => {
    raf.current = 0;
    const el = scroller.current, p = path.current;
    const st = el?.scrollTop ?? 0;
    let tipX = 0, tipY = 0, drawn = 0, len = 0;
    if (p && el) {
      len = p.getTotalLength();
      const target = st + el.clientHeight * TIP_AT;
      let lo = 0, hi = len;
      for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (p.getPointAtLength(mid).y < target) lo = mid; else hi = mid; }
      const pt = p.getPointAtLength(lo);
      tipX = pt.x; tipY = pt.y; drawn = lo;
    }
    setView({ st, tipX, tipY, drawn, len });
  }, []);
  useEffect(() => { update(); }, [layout, update]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  // Moving between cards is our own eased scroll, not the browser's snap, which on a computer jumps almost at once.
  // Snapping is switched off while it runs. Under reduced motion it jumps.
  const anim = useRef({ raf: 0, endedAt: 0 });
  const animateTo = useCallback((target: number, curve: "inOut" | "out" = "inOut") => {
    const el = scroller.current;
    if (!el) return;
    cancelAnimationFrame(anim.current.raf);
    const from = el.scrollTop, dist = target - from;
    if (reduce || Math.abs(dist) < 2) { el.scrollTop = target; el.style.scrollSnapType = ""; return; }
    // About a second for a whole card; a short way back after a small drag is quicker.
    const dur = Math.max(450, Math.min(1000, Math.abs(dist) * 1.4)), t0 = performance.now();
    el.style.scrollSnapType = "none";
    const frame = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      const e = curve === "out" ? 1 - Math.pow(1 - p, 3) : p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      el.scrollTop = from + dist * e;
      if (p < 1) anim.current.raf = requestAnimationFrame(frame);
      else { anim.current = { raf: 0, endedAt: now }; el.style.scrollSnapType = ""; }
    };
    anim.current.raf = requestAnimationFrame(frame);
  }, [reduce]);
  const cards$ = () => {
    const tops = sections.current.map((x) => x?.offsetTop ?? 0), hs = sections.current.map((x) => x?.offsetHeight ?? 0);
    return { tops, hs, cardAt: (y: number) => Math.max(0, tops.findLastIndex((top) => top <= y + 8)) };
  };
  /** One step down or up: the rest of a long card first, then the next card's top. */
  const step = useCallback((dir: 1 | -1, base?: number, curve: "inOut" | "out" = "inOut") => {
    const el = scroller.current;
    if (!el) return;
    const { tops, hs, cardAt } = cards$();
    const st = base ?? el.scrollTop, vh = el.clientHeight, at = cardAt(st), bottom = tops[at] + hs[at];
    // A card that only just overflows (a quarter of a screen or less) counts as seen: on to the next one.
    const slack = vh * 0.25;
    // Past the last card's end a step forward leaves, as the close button and "Klar" do.
    if (dir > 0 && at === tops.length - 1 && st + vh >= bottom - slack) { onClose(); return; }
    const target = dir > 0
      ? (st + vh < bottom - slack ? Math.min(bottom - vh, st + vh * 0.85) : tops[at + 1] ?? st)
      : (st > tops[at] + slack ? Math.max(tops[at], st - vh * 0.85) : tops[at - 1] ?? 0);
    animateTo(target, curve);
  }, [animateTo, onClose]);

  // Wheel and trackpad: one step per gesture. A trackpad's coasting tail is part of the gesture that already moved.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let acc = 0, last = 0, used = false;
    const onWheel = (e: globalThis.WheelEvent) => {
      if (e.ctrlKey) return; // pinch to zoom
      e.preventDefault();
      const now = performance.now(), quiet = now - last;
      last = now;
      if (quiet > 160) { used = false; acc = 0; }
      if (used || anim.current.raf) return;
      acc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (Math.abs(acc) < 24) return;
      used = true;
      step(acc > 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [step]);

  // Keys: arrows, Page Up/Down and space step; Home and End go to the ends; Escape closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const onButton = (e.target as HTMLElement | null)?.closest("button, a");
      if (e.key === "Escape") { onClose(); return; }
      if (onButton && (e.key === " " || e.key === "Enter")) return;
      const el = scroller.current;
      if (!el) return;
      if (["ArrowDown", "PageDown", " "].includes(e.key)) { e.preventDefault(); if (!anim.current.raf) step(e.shiftKey && e.key === " " ? -1 : 1); }
      else if (["ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); if (!anim.current.raf) step(-1); }
      else if (e.key === "Home") { e.preventDefault(); animateTo(0); }
      else if (e.key === "End") { e.preventDefault(); animateTo(cards$().tops.at(-1) ?? 0); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, animateTo, onClose]);
  useEffect(() => () => cancelAnimationFrame(anim.current.raf), []);

  // Touch: the card follows the finger, and on release glides to the next card (or back) in about a second, instead of
  // the browser's quick snap. A tap without a drag still reaches the buttons. A long card is stepped through first.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let g: { top: number; y: number; dy: number; t: number; moved: boolean } | null = null;
    const start = (e: globalThis.TouchEvent) => {
      if (e.touches.length !== 1) { g = null; return; }
      cancelAnimationFrame(anim.current.raf);
      anim.current.raf = 0;
      g = { top: el.scrollTop, y: e.touches[0].clientY, dy: 0, t: performance.now(), moved: false };
    };
    const move = (e: globalThis.TouchEvent) => {
      if (!g) return;
      g.dy = g.y - e.touches[0].clientY;
      if (!g.moved && Math.abs(g.dy) < 6) return;
      g.moved = true;
      e.preventDefault();
      el.style.scrollSnapType = "none";
      el.scrollTop = g.top + g.dy;
    };
    const end = () => {
      const x = g;
      g = null;
      if (!x?.moved) return;
      const flick = Math.abs(x.dy) / Math.max(1, performance.now() - x.t) > 0.3;
      if (Math.abs(x.dy) > 40 || (flick && Math.abs(x.dy) > 12)) step(x.dy > 0 ? 1 : -1, x.top, "out");
      else animateTo(x.top, "out");
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [step, animateTo]);
  const onScroll = () => { if (!raf.current) raf.current = requestAnimationFrame(update); };

  const { tops, heights, width, vh } = layout;
  const right = width - LEFT;
  // The route alternates sides, set so that it runs down the left through the dots of Fartlek's own year.
  const appAt = Math.max(0, cards.findIndex((c) => c.key === "fartlek"));
  const sideOf = (k: number) => ((k - appAt) % 2 === 0 ? LEFT : right);
  const route = useMemo(() => {
    if (tops.length !== cards.length || !tops.length) return "";
    let d = `M ${sideOf(0)} 150`;
    for (let k = 0; k < tops.length; k++) {
      const x = sideOf(k), top = tops[k], h = heights[k];
      if (k === tops.length - 1) { d += ` L ${x} ${top + 160}`; break; }
      const nx = sideOf(k + 1), nt = tops[k + 1];
      d += ` L ${x} ${top + h - 140} C ${x} ${top + h - 30} ${nx} ${nt - 15} ${nx} ${nt + 90}`;
    }
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tops, heights, width, cards.length, appAt]);
  const total = tops.length ? tops.at(-1)! + heights.at(-1)! : 0;

  const { st } = view;
  const reveal = (k: number): Reveal => {
    if (reduce) return { t: 1, a: 1, b: 1, c: 1, d: 1 };
    const tt = clamp((st + vh * 0.92 - (tops[k] ?? 0) - 100) / 420), u = tt * 2;
    return { t: tt, a: ease(u), b: ease(u - 0.3), c: ease(u - 0.6), d: ease(u - 0.9) };
  };
  // The ground glides between the cards' colours where they meet.
  const mid = st + vh / 2;
  let k = 0;
  while (k < tops.length - 1 && mid >= tops[k + 1]) k++;
  const f = heights[k] ? (mid - tops[k]) / heights[k] : 0;
  const blend = k < cards.length - 1 && f > 0.78 ? ease((f - 0.78) / 0.22) : 0;
  const ground = blend > 0 ? `color-mix(in oklab, ${cards[k].bg}, ${cards[k + 1].bg} ${(blend * 100).toFixed(1)}%)` : cards[k]?.bg ?? "var(--background)";
  const light = blend > 0.5 ? cards[k + 1]?.light : cards[k]?.light;
  const progress = clamp(st / Math.max(1, total - vh));

  return (
    <div ref={scroller} onScroll={onScroll} className="wr-scroll relative h-full snap-y snap-mandatory overflow-y-auto overflow-x-hidden overscroll-contain tabular-nums" style={{ background: ground }}>
      <div className="sticky top-0 z-10 -mb-[calc(4rem+env(safe-area-inset-top))] h-[calc(4rem+env(safe-area-inset-top))] px-5 pt-[calc(0.75rem+env(safe-area-inset-top))]" style={{ background: ground }}>
        <div className="mx-auto max-w-[440px]">
          <div className="h-[3px] overflow-hidden rounded-full" style={{ background: light ? "color-mix(in srgb, var(--primary-foreground) 20%, transparent)" : "color-mix(in srgb, var(--foreground) 18%, transparent)" }}>
            <div className="h-[3px] rounded-full bg-signature" style={{ width: `${(progress * 100).toFixed(2)}%` }} />
          </div>
          <div className={`mt-2 flex items-center justify-between text-[13px] font-semibold ${light ? "text-primary-foreground" : "text-muted-foreground"}`}>
            <button type="button" onClick={onClose} className="press -ml-2 flex h-10 items-center gap-1.5 rounded-full px-2" aria-label={t("wr.close")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              {t("wr.title")}
            </button>
            <span><span className={`text-base font-extrabold ${light ? "" : "text-signature"}`}>{grp(fmt.distNum(w.totals.km) * progress)}</span> {t("wr.ofTotal", { total: fmt.dist(w.totals.km, 0) })}</span>
          </div>
        </div>
      </div>

      <div className="relative mx-auto max-w-[440px]">
        {route && (
          <svg width={width} height={total} viewBox={`0 0 ${width} ${total}`} className="pointer-events-none absolute left-0 top-0" aria-hidden="true">
            <path d={route} fill="none" stroke={light ? "color-mix(in srgb, var(--primary-foreground) 30%, transparent)" : "color-mix(in srgb, var(--foreground) 28%, transparent)"} strokeWidth="2" strokeDasharray="1 9" strokeLinecap="round" />
            <path ref={path} d={route} fill="none" stroke="var(--signature)" strokeWidth="4" strokeLinecap="round" strokeDasharray={view.len ? `${view.drawn.toFixed(1)} ${Math.ceil(view.len + 20)}` : "0 100000"} />
            <circle cx={sideOf(cards.length - 1)} cy={(tops.at(-1) ?? 0) + 160} r="10" fill="none" stroke="var(--signature)" strokeWidth="3" />
            {view.len > 0 && <>
              <circle cx={view.tipX} cy={view.tipY} r="15" fill="var(--signature)" opacity="0.22" />
              <circle cx={view.tipX} cy={view.tipY} r="7" fill="var(--signature)" stroke="white" strokeWidth="2.5" />
            </>}
          </svg>
        )}
        {cards.map((c, i) => (
          <section
            key={c.key} ref={(el) => { sections.current[i] = el; }}
            className={`relative min-h-dvh snap-start px-6 pb-[150px] pt-[calc(100px+env(safe-area-inset-top))] ${c.light ? "text-primary-foreground" : ""}`}
            style={{ scrollSnapStop: "always" }}
          >
            {c.body(reveal(i))}
          </section>
        ))}
      </div>
    </div>
  );
}

const Kicker = ({ children, className = "text-signature" }: { children: ReactNode; className?: string }) => <p className={`text-[13px] font-semibold ${className}`}>{children}</p>;
const Heading = ({ children, className = "" }: { children: ReactNode; className?: string }) => <h2 className={`mt-3 text-[32px] font-extrabold leading-[1.1] tracking-tight ${className}`}>{children}</h2>;
const Lead = ({ children, className = "text-muted-foreground" }: { children: ReactNode; className?: string }) => <p className={`mt-2.5 text-[15px] leading-snug ${className}`}>{children}</p>;
const Tile = ({ label, value, className = "bg-card", labelClass = "text-muted-foreground" }: { label: ReactNode; value: ReactNode; className?: string; labelClass?: string }) => (
  <div className={`rounded-2xl px-4 py-3.5 ${className}`}><div className={`text-xs ${labelClass}`}>{label}</div><div className="mt-1 text-[22px] font-extrabold">{value}</div></div>
);
const Arrow = () => <span className="font-semibold text-muted-foreground"> → </span>;

/** The cards with data, in order. */
function useCards(w: WrappedResponse, handoff: Handoff | null = null): Card[] {
  const fmt = useFmt();
  const T = w.totals;
  const cards: Card[] = [];

  cards.push({ key: "cover", bg: "var(--background)", body: () => (
    <div className="flex min-h-[calc(100dvh-250px)] flex-col justify-center">
      <CoverHead year={w.year} handoff={handoff} kicker={t("wr.cover.kicker")} />
      <p className="wr-in-3 mt-4 max-w-[300px] text-lg leading-snug text-muted-foreground">{t("wr.cover.lead", { km: fmt.dist(T.km, 0), runs: T.runs })}</p>
      <p className="wr-in-4 mt-9 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        <svg className="wr-bob" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        {t("wr.cover.scroll")}
      </p>
    </div>
  ) });

  const d = w.distance;
  const distText = d.kind === "marathons" ? t("wr.dist.marathons", { n: dec(d.n) })
    : d.kind === "sweden" ? t("wr.dist.sweden", { times: dec(d.times) })
    : t(d.kind === "almost" ? "wr.dist.almost" : d.more ? "wr.dist.fromMore" : "wr.dist.from", {
      from: (locale.startsWith("sv") ? d.road.from : d.road.fromEn ?? d.road.from), to: (locale.startsWith("sv") ? d.road.to : d.road.toEn ?? d.road.to),
    });
  cards.push({ key: "year", bg: "var(--wrapped-plum)", body: (r) => {
    const rows: [string, ReactNode][] = [];
    if (T.fitness && T.fitness.now > T.fitness.before) rows.push([t("wr.year.fitness"), <>{T.fitness.before}<Arrow /><span className="text-primary">{T.fitness.now}</span></>]);
    if (T.thresholdPace) rows.push([t("wr.year.threshold"), fmt.pace(T.thresholdPace)]);
    if (T.calmest) rows.push([t("wr.year.calmest"), t("wr.year.calmestValue", { km: fmt.dist(T.calmest.km) })]);
    return <>
      <div style={rise(r.a)}><Kicker className="text-primary">{t("wr.year.kicker")}</Kicker><Heading className="text-[30px]">{distText}</Heading></div>
      <div className="mt-5 flex items-baseline gap-2" style={rise(r.b)}>
        <span className="text-[96px] font-extrabold leading-[0.9] tracking-tighter text-signature">{fmt.num(T.km * r.b)}</span>
        <span className="text-[22px] font-bold text-muted-foreground">{fmt.unit}</span>
      </div>
      {T.prevKm && T.km >= T.prevKm * 1.2 && <p className="mt-1.5 text-[15px] text-muted-foreground" style={{ opacity: r.b }}>{t("wr.year.prev", { times: dec(T.km / T.prevKm), year: w.year - 1, km: fmt.dist(T.prevKm, 0) })}</p>}
      <div className="mt-5 grid grid-cols-2 gap-2.5" style={rise(r.c)}>
        <Tile className="bg-(--wrapped-plum-tile)" label={t("wr.year.runs")} value={T.runs} />
        <Tile className="bg-(--wrapped-plum-tile)" label={t("wr.year.time", { m: Math.round((T.durationS % 3600) / 60) })} value={`${Math.floor(T.durationS / 3600)} h`} />
        {T.longest && <Tile className="bg-(--wrapped-plum-tile)" label={t("wr.year.longest", { date: day(T.longest.date) })} value={fmt.dist(T.longest.km)} />}
        {T.biggestWeek && <Tile className="bg-(--wrapped-plum-tile)" label={t("wr.year.biggestWeek", { week: T.biggestWeek.week })} value={fmt.dist(T.biggestWeek.km)} />}
      </div>
      {rows.length > 0 && <div className="mt-3 flex flex-col" style={rise(r.d)}>
        {rows.map(([l, v], i) => (
          <div key={l} className={`flex justify-between gap-3 py-3 ${i < rows.length - 1 ? "border-b border-(--wrapped-plum-tile)" : ""}`}>
            <span className="text-sm text-muted-foreground">{l}</span><span className="text-right font-bold">{v}</span>
          </div>
        ))}
      </div>}
    </>;
  } });

  const ba = w.beforeAfter;
  if (ba) {
    const calmer = ba.after.easyShare - ba.before.easyShare >= 0.05, more = ba.after.kmPerWeek >= ba.before.kmPerWeek * 1.1;
    const title: MsgKey = calmer && more ? "wr.ba.title" : calmer ? "wr.ba.titleCalmer" : more ? "wr.ba.titleMore" : "wr.ba.titleSteady";
    const first = w.weeks.findIndex((x) => x.km > 0);
    const weeks = w.weeks.slice(first);
    const top = Math.max(1, ...weeks.map((x) => x.km));
    const splitAt = weeks.findIndex((x) => x.weekStart >= ba.split) / weeks.length;
    cards.push({ key: "before-after", bg: "var(--background)", body: (r) => <>
      <div style={rise(r.a)}><Kicker>{t("wr.ba.kicker")}</Kicker><Heading>{t(title)}</Heading></div>
      <div className="mt-5" style={rise(r.b)}>
        <div className="flex items-baseline gap-3">
          <span className="text-[40px] font-bold text-muted-foreground">{pct(ba.before.easyShare)}</span><Arrow />
          <span className="text-[72px] font-extrabold leading-[0.9] tracking-tighter text-(--zone-2)">{pct(ba.before.easyShare + (ba.after.easyShare - ba.before.easyShare) * r.b)}</span>
        </div>
        <Lead>{t("wr.ba.easy")}</Lead>
      </div>
      <figure className="mt-6" style={{ opacity: r.c }}>
        <div className="relative h-[172px]">
          <div className="absolute bottom-0 top-[22px] rounded-md bg-card" style={{ left: `${splitAt * 100}%`, right: 0, opacity: ease(r.c * 1.6 - 0.6) }} />
          <div className="absolute bottom-0 top-[22px] border-l-[1.5px] border-dashed border-foreground" style={{ left: `${splitAt * 100}%`, opacity: ease(r.c * 1.6 - 0.6) }} />
          <div className="absolute top-0 whitespace-nowrap text-[11px] font-semibold" style={{ left: `calc(${splitAt * 100}% + 6px)`, opacity: ease(r.c * 1.6 - 0.6), transform: splitAt > 0.6 ? "translateX(-100%) translateX(-12px)" : undefined }}>{t("wr.ba.split", { date: day(ba.split) })}</div>
          <div className="absolute inset-x-0 bottom-0 flex h-[150px] items-end gap-[3px]" role="img" aria-label={t("wr.ba.chart")}>
            {weeks.map((x, i) => {
              const all = x.low + x.mid + x.high || 1, h = (x.km / top) * 150;
              return (
                <div key={x.weekStart} className="flex h-[150px] flex-1 flex-col justify-end" style={{ transform: `scaleY(${ease(r.c * 1.7 - (i / weeks.length) * 0.7)})`, transformOrigin: "bottom" }}>
                  <div className="rounded-t-sm bg-signature" style={{ height: (h * x.high) / all }} />
                  <div className="bg-(--zone-3)" style={{ height: (h * x.mid) / all }} />
                  <div className="bg-(--zone-2)" style={{ height: (h * x.low) / all }} />
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-2.5 flex gap-3.5 text-xs text-muted-foreground">
          {([["wr.ba.legend.easy", "bg-(--zone-2)"], ["wr.ba.legend.mid", "bg-(--zone-3)"], ["wr.ba.legend.hard", "bg-signature"]] as const).map(([key, bg]) => (
            <span key={key} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-[3px] ${bg}`} />{t(key)}</span>
          ))}
        </div>
      </figure>
      <div className="mt-5 grid grid-cols-2 gap-3" style={rise(r.d)}>
        <Tile label={t("wr.ba.kmPerWeek")} value={<>{fmt.num(ba.before.kmPerWeek)}<Arrow />{fmt.dist(ba.after.kmPerWeek, 0)}</>} />
        <Tile label={t("wr.ba.hard")} value={<>{Math.round(ba.before.hardShare * 100)}<Arrow />{pct(ba.after.hardShare)}</>} />
      </div>
    </> });
  }

  const Z = w.zones, zoneTotal = Z.secs.reduce((s, x) => s + x, 0);
  if (zoneTotal > 0) {
    const topZone = Z.secs.indexOf(Math.max(...Z.secs));
    const maxSecs = Z.secs[topZone];
    cards.push({ key: "zones", bg: "var(--card)", body: (r) => <>
      <div style={rise(r.a)}>
        <Kicker className="text-primary">{t("wr.zones.kicker")}</Kicker>
        <Heading>{topZone === 1 ? t("wr.zones.title", { h: Math.round(maxSecs / 3600) }) : t("wr.zones.titleTop", { h: Math.round(maxSecs / 3600), z: topZone + 1 })}</Heading>
        {topZone === 1 && <Lead>{t("wr.zones.lead")}</Lead>}
      </div>
      <div className="mt-6 flex flex-col gap-3">
        {Z.secs.map((s, i) => {
          const v = ease(r.b * 1.5 - i * 0.1);
          return (
            <div key={i} className="grid grid-cols-[34px_minmax(0,1fr)_84px] items-center gap-2.5">
              <span className="text-[13px] font-bold text-muted-foreground">Z{i + 1}</span>
              <div className="h-[22px]"><div className="h-[22px] rounded-md" style={{ background: `var(--zone-${i + 1})`, width: `${((s / maxSecs) * 100 * v).toFixed(1)}%` }} /></div>
              <span className="text-right text-[13px]" style={{ opacity: v }}>{hm(s)}</span>
            </div>
          );
        })}
      </div>
      {Z.band && Z.atS > 0 && <div className="mt-6 rounded-[18px] bg-signature-soft p-[18px]" style={rise(r.c)}>
        <div className="text-xs font-semibold text-signature-foreground">{t("wr.zones.atThreshold", { low: fmt.pace(Z.band.low), high: fmt.pace(Z.band.high) })}</div>
        <div className="mt-2 text-[46px] font-extrabold leading-none tracking-tight">{hm(Z.atS * r.c)}</div>
        {Z.bestThreshold && <div className="mt-1.5 text-[13px] leading-snug text-signature-foreground">{t("wr.zones.best", { date: day(Z.bestThreshold.date), time: hm(Z.bestThreshold.atS) })}</div>}
      </div>}
      <div className="mt-3 grid grid-cols-2 gap-3" style={rise(r.d)}>
        {Z.targetPace != null && Z.targetS > 0 && <Tile className="bg-muted" label={t("wr.zones.target")} value={hm(Z.targetS)} />}
        {Z.overS > 0 && <Tile className="bg-muted" label={t("wr.zones.over")} value={hm(Z.overS)} />}
      </div>
    </> });
  }

  const R = w.records;
  if (R.length >= 2) {
    const name = (m: number) => m === 21097.5 ? t("wr.rec.half") : m === 42195 ? t("wr.rec.marathon") : m < 1000 ? `${m} m` : `${m / 1000} km`;
    const pbs = R.filter((x) => x.pb);
    const quicker = R.filter((x) => x.prevYearS != null && x.timeS < x.prevYearS);
    const title = pbs.length > 1 ? t("wr.rec.titlePbs", { n: pbs.length }) : pbs.length ? t("wr.rec.titlePb", { dist: name(pbs[0].distanceM) })
      : quicker.length > 1 ? t("wr.rec.titleFasterN", { n: quicker.length, year: w.year - 1 }) : quicker.length ? t("wr.rec.titleFaster", { dist: name(quicker[0].distanceM), year: w.year - 1 }) : t("wr.rec.title");
    cards.push({ key: "records", bg: "var(--wrapped-plum)", body: (r) => <>
      <div style={rise(r.a)}><Kicker className="text-primary">{t("wr.rec.kicker")}</Kicker><Heading>{title}</Heading><Lead>{t("wr.rec.lead")}</Lead></div>
      <div className="mt-5 flex flex-col gap-2">
        {R.map((x, i) => {
          const v = ease(r.b * 1.8 - (i / R.length) * 0.8);
          const faster = x.prevYearS != null && x.prevYearS > x.timeS ? x.prevYearS - x.timeS : null;
          return (
            <div key={x.distanceM} className="flex items-center justify-between gap-3 rounded-[16px] bg-(--wrapped-plum-tile) px-4 py-3" style={rise(v, 20)}>
              <div className="min-w-0">
                <div className="font-bold">{name(x.distanceM)}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{t("wr.rec.when", { pace: fmt.pace((x.timeS / x.distanceM) * 1000), date: day(x.date) })}</div>
              </div>
              <div className="text-right">
                <div className="text-[26px] font-extrabold leading-none tracking-tight">{fmtClock(x.timeS)}</div>
                {x.pb && <div className="mt-1 inline-block rounded-full bg-signature px-2 py-0.5 text-[11px] font-bold text-primary-foreground" style={{ opacity: r.c }}>{t("wr.rec.pb")}</div>}
                {x.prevYearS != null && <div className="mt-1 text-xs text-muted-foreground" style={{ opacity: r.c }}>
                  {t("wr.rec.prev", { year: w.year - 1, time: fmtClock(x.prevYearS) })}
                  {faster && <span className="font-semibold text-success"> · −{fmtClock(faster)}</span>}
                </div>}
                {x.gapTimeS != null && <div className="mt-0.5 text-xs text-muted-foreground" style={{ opacity: r.d }}>{t("wr.rec.gap", { time: fmtClock(x.gapTimeS) })}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </> });
  }

  const P = w.plan;
  if (P && P.sessions >= 4) {
    const all = P.done >= P.sessions;
    const weeks = w.weeks.filter((x) => x.weekStart >= P.since && x.plannedKm != null).slice(-6);
    const top = Math.max(1, ...weeks.flatMap((x) => [x.km, x.plannedKm ?? 0]));
    cards.push({ key: "plan", bg: "var(--background)", body: (r) => <>
      <Kicker>{t("wr.plan.kicker")}</Kicker>
      <div className="relative mx-auto mt-5 size-[190px]" style={{ opacity: r.a }}>
        {all && r.b >= 0.99 && <Confetti />}
        <svg width="190" height="190" viewBox="0 0 200 200" className="-rotate-90" aria-hidden="true">
          <circle cx="100" cy="100" r="86" fill="none" stroke="var(--border)" strokeWidth="16" />
          <circle cx="100" cy="100" r="86" fill="none" stroke="var(--signature)" strokeWidth="16" strokeLinecap="round" strokeDasharray="540.4" strokeDashoffset={540.4 * (1 - (P.done / P.sessions) * r.b)} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[46px] font-extrabold leading-none tracking-tight">{Math.round(P.done * r.b)}/{P.sessions}</span>
          <span className="mt-1 text-[13px] text-muted-foreground">{t("wr.plan.sessions")}</span>
        </div>
      </div>
      <div className="text-center" style={rise(r.c)}>
        <Heading className="mt-6">{all ? t("wr.plan.titleAll") : t("wr.plan.title", { pct: pct(P.done / P.sessions) })}</Heading>
        <Lead>{all ? t("wr.plan.leadAll", { date: day(P.since) }) : t("wr.plan.lead", { date: day(P.since), done: P.done, sessions: P.sessions })}</Lead>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2.5" style={rise(r.d)}>
        {P.key > 0 && <Tile className="bg-card" label={t("wr.plan.key")} value={`${P.doneKey}/${P.key}`} />}
        {P.long > 0 && <Tile className="bg-card" label={t("wr.plan.long")} value={`${P.doneLong}/${P.long}`} />}
        {P.km > 0 && <Tile className="bg-card" label={t("wr.plan.km", { done: fmt.num(P.doneKm), planned: fmt.dist(P.km, 0) })} value={pct(P.doneKm / P.km)} />}
      </div>
      {weeks.length > 1 && <div className="mt-5" style={{ opacity: r.d }}>
        <div className="mb-2 text-xs text-muted-foreground">{t("wr.plan.weeks")}</div>
        <div className="flex h-24 items-end gap-2.5">
          {weeks.map((x, i) => {
            const v = ease(r.d * 1.5 - i * 0.1);
            return (
              <div key={x.weekStart} className="flex flex-1 flex-col items-center gap-1">
                <div className="relative h-[76px] w-full">
                  <div className="absolute inset-x-0 bottom-0 rounded-md border-[1.5px] border-dashed border-muted-foreground" style={{ height: ((x.plannedKm ?? 0) / top) * 76 * v }} />
                  <div className="absolute inset-x-[22%] bottom-0 rounded bg-signature" style={{ height: (x.km / top) * 76 * v }} />
                </div>
                <span className="text-[11px] text-muted-foreground">{t("wr.plan.week", { n: weekNo(x.weekStart) })}</span>
              </div>
            );
          })}
        </div>
      </div>}
    </> });
  }

  const K = w.consistency;
  if (T.runs >= CONSISTENCY.minRuns) {
    const monthName = (i: number) => new Date(Date.UTC(2024, i, 1)).toLocaleDateString(locale, { month: "long", timeZone: "UTC" });
    const best = K.months.indexOf(Math.max(...K.months)), topM = Math.max(1, ...K.months);
    const ws = K.weekStreak, streak = ws && ws.weeks >= CONSISTENCY.minWeeks ? ws : null;
    const title = K.everyWeek ? t("wr.streak.titleEvery") : streak ? t("wr.streak.title", { n: streak.weeks }) : t("wr.streak.titleMonth", { month: capitalize(monthName(best)) });
    const lead = K.everyWeek ? t("wr.streak.leadEvery") : streak ? t("wr.streak.lead", { from: weekNumber(streak.from), to: weekNumber(streak.to) }) : t("wr.streak.leadMonth", { km: fmt.dist(K.months[best], 0) });
    cards.push({ key: "consistency", bg: "var(--card)", body: (r) => <>
      <div style={rise(r.a)}>
        <Kicker>{t("wr.streak.kicker")}</Kicker>
        {streak && <div className="mt-3.5 flex items-baseline gap-2.5">
          <span className="text-[96px] font-extrabold leading-[0.9] tracking-tighter text-signature">{Math.round(streak.weeks * r.a)}</span>
          <span className="text-[22px] font-bold text-muted-foreground">{t("wr.streak.unit")}</span>
        </div>}
        <Heading className={streak ? "text-[28px]" : ""}>{title}</Heading>
        <Lead>{lead}</Lead>
      </div>
      <div className="mt-5 grid gap-[5px]" style={{ gridTemplateColumns: "repeat(13, minmax(0, 1fr))" }} role="img" aria-label={t("wr.streak.weeksChart")}>
        {w.weeks.map((x, i) => {
          const inStreak = !!streak && x.weekStart >= streak.from && x.weekStart <= streak.to;
          const bg = inStreak ? "var(--signature)" : x.km > 0 ? "color-mix(in srgb, var(--signature) 38%, transparent)" : "var(--border)";
          return <div key={x.weekStart} className="aspect-square rounded-[4px]" style={{ background: bg, transform: `scale(${ease(r.b * 1.8 - (i / Math.max(1, w.weeks.length)) * 0.8)})` }} />;
        })}
      </div>
      <div className="mt-5 rounded-[18px] bg-background px-[18px] py-4" style={{ opacity: r.c }}>
        <div className="flex items-baseline justify-between gap-3"><span className="font-bold">{t("wr.streak.month", { month: capitalize(monthName(best)) })}</span><span className="text-xs text-muted-foreground">{fmt.dist(K.months[best], 0)}</span></div>
        <div className="mt-3 flex h-[92px] items-end gap-[5px]" role="img" aria-label={t("wr.streak.chart")}>
          {K.months.map((km, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
              <div className="w-full rounded-sm" style={{ height: Math.max(2, (km / topM) * 72), background: i === best ? "var(--signature)" : km ? "var(--zone-2)" : "var(--border)", transform: `scaleY(${ease(r.c * 1.6 - i * 0.05)})`, transformOrigin: "bottom" }} />
              <span className="text-[11px] text-muted-foreground">{monthName(i).slice(0, 1).toUpperCase()}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3" style={rise(r.d)}>
        <Tile className="bg-background" label={t("wr.streak.days")} value={K.activeDays} />
        {K.dayStreak && <Tile className="bg-background" label={t("wr.streak.dayStreak")} value={K.dayStreak.days} />}
      </div>
    </> });
  }

  const F = w.fun;
  if (F.elevationM > 0 || F.kcal || F.heartbeats > 0) {
    const buns = F.kcal ? Math.round(F.kcal / BUN_KCAL) : 0;
    const kebne = F.elevationM / KEBNEKAISE_M;
    // The heart beats at the year's mean heart rate while running.
    const bpm = Math.max(90, Math.min(190, F.heartbeats / Math.max(1, T.durationS / 60)));
    cards.push({ key: "fun", bg: "var(--wrapped-plum)", body: (r) => <>
      <div style={rise(r.a)}><Kicker className="text-primary">{t("wr.fun.kicker")}</Kicker><Heading>{t("wr.fun.title")}</Heading></div>
      <ClimbAndBuns elevationM={F.elevationM} kcal={F.kcal} assumedKg={F.kcalAssumedKg ?? null} buns={buns} kebne={kebne} r={r} />
      {F.heartbeats > 0 && <div className="mt-3 flex items-center gap-3.5 rounded-[18px] bg-(--wrapped-plum-tile) px-[18px] py-4" style={rise(r.d)}>
        <svg className="wr-beat shrink-0" style={{ animationDuration: `${(60 / bpm).toFixed(3)}s` }} width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--signature)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /><path d="M5 12h3l2-3 3 6 2-3h4" /></svg>
        <div><div className="text-[26px] font-extrabold">{grp(Math.round((F.heartbeats * r.d) / 1000) * 1000)}</div><div className="text-[13px] text-muted-foreground">{t("wr.fun.beats", { bpm: Math.round(bpm) })}</div></div>
      </div>}
    </> });
  }

  const C = w.clock;
  if (T.runs >= 5) {
    const noun = clockNounOf(C).noun;
    const peak = C.hours.indexOf(Math.max(...C.hours));
    const span: [number, number] | null = noun === "lunch" ? [10, 14] : noun === "morning" ? [0, 9] : noun === "evening" ? [17, 24] : null;
    cards.push({ key: "clock", bg: "var(--background)", body: (r) => <>
      <div style={rise(r.a)}>
        <Kicker>{t("wr.clock.kicker")}</Kicker>
        <div className="flex items-start justify-between gap-3"><Heading>{t(`wr.clock.${noun}` as MsgKey)}</Heading><ClockIcon noun={noun} /></div>
        <Lead>{span ? t(`wr.clock.lead.${noun}` as MsgKey, { n: C.hours.slice(span[0], span[1]).reduce((s, x) => s + x, 0), runs: T.runs, hour: peak }) : t("wr.clock.leadAny", { hour: peak })}</Lead>
      </div>
      <ClockCharts c={C} span={span} r={r} />
      {C.earliest && C.latest && <div className="mt-3 grid grid-cols-2 gap-3" style={{ opacity: r.d }}>
        <Tile label={t("wr.clock.earliest")} value={C.earliest} /><Tile label={t("wr.clock.latest")} value={C.latest} />
      </div>}
    </> });
  }

  const W = w.weather;
  if (W) {
    const frost = W.belowZero >= 5;
    const deg = (v: number) => `${v < 0 ? "−" : ""}${dec(Math.abs(v), Number.isInteger(v) ? 0 : 1)}°`;
    const pos = (v: number) => `${(((Math.max(-15, Math.min(30, v)) + 15) / 45) * 100).toFixed(1)}%`;
    cards.push({ key: "weather", bg: "var(--card)", body: (r) => {
      const at = (v: number) => `calc(50% + (${pos(v)} - 50%) * ${r.b.toFixed(3)})`;
      return <>
        {W.belowZero > 0 && <Snowfall storm={W.belowZero >= SNOW_STORM_RUNS} />}
        <div style={rise(r.a)}>
          <Kicker className="text-(--wrapped-cold-foreground)">{t("wr.weather.kicker")}</Kicker>
          <Heading>{frost ? t("wr.weather.titleFrost", { n: W.belowZero }) : t("wr.weather.title", { hot: deg(W.hottest.tempC), cold: deg(W.coldest.tempC) })}</Heading>
          <Lead>{frost ? t("wr.weather.leadFrost", { cold: deg(W.coldest.tempC) }) : t("wr.weather.lead")}</Lead>
        </div>
        <figure className="mt-7" style={{ opacity: r.b }}>
          <div className="relative h-11" role="img" aria-label={t("wr.weather.chart")}>
            <div className="absolute inset-x-0 top-4 h-3 rounded-full bg-border" />
            <div className="absolute top-2 h-7 w-0.5 bg-muted-foreground" style={{ left: pos(0) }} />
            <div className="absolute top-2.5 -ml-3 size-6 rounded-full bg-chart-4 ring-4 ring-card" style={{ left: at(W.coldest.tempC) }} />
            <div className="absolute top-2.5 -ml-3 size-6 rounded-full bg-signature ring-4 ring-card" style={{ left: at(W.hottest.tempC) }} />
          </div>
          <div className="relative mt-1 h-4 text-[11px] text-muted-foreground">
            <span className="absolute left-0">−15°</span><span className="absolute -translate-x-1/2" style={{ left: pos(0) }}>0°</span><span className="absolute -translate-x-1/2" style={{ left: pos(15) }}>15°</span><span className="absolute right-0">30°</span>
          </div>
        </figure>
        <div className="mt-6 grid grid-cols-2 gap-3" style={rise(r.c)}>
          <div className="relative overflow-hidden rounded-2xl bg-signature-soft p-4">
            {W.hottest.tempC >= HEAT_C && <><div className="wr-haze pointer-events-none absolute inset-0" aria-hidden="true" /><Sun /></>}
            <div className="relative text-xs text-signature-foreground">{t("wr.weather.hottest")}</div>
            <div className={`relative mt-1 text-[32px] font-extrabold ${W.hottest.tempC >= HEAT_C ? "wr-shimmer" : ""}`}>{deg(Math.round(W.hottest.tempC * r.c * 10) / 10)}</div>
            <div className="relative text-xs text-signature-foreground">{day(W.hottest.date)}</div>
          </div>
          <div className="rounded-2xl bg-(--wrapped-cold-soft) p-4"><div className="text-xs text-(--wrapped-cold-foreground)">{t("wr.weather.coldest")}</div><div className="mt-1 text-[32px] font-extrabold">{deg(Math.round(W.coldest.tempC * r.c * 10) / 10)}</div><div className="text-xs text-(--wrapped-cold-foreground)">{day(W.coldest.date)}{W.belowZero === 1 ? `, ${t("wr.weather.onlyBelow")}` : ""}</div></div>
        </div>
        {W.belowFive > 0 && <div className="mt-3 flex items-center gap-3 rounded-2xl bg-muted px-4 py-3.5 font-semibold" style={{ opacity: r.d }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--wrapped-cold-foreground)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20M4.9 6.5l14.2 11M19.1 6.5L4.9 17.5M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" /></svg>
          {t("wr.weather.belowFive", { n: W.belowFive })}
        </div>}
      </>;
    } });
  }

  const G = w.gym;
  if (G && G.sessions >= 3) {
    const tonnes = G.kg / 1000;
    const month = G.months.indexOf(Math.max(...G.months));
    const monthName = (i: number) => new Date(Date.UTC(2024, i, 1)).toLocaleDateString(locale, { month: "long", timeZone: "UTC" });
    const topM = Math.max(1, ...G.months);
    cards.push({ key: "gym", bg: "var(--signature-soft)", body: (r) => <>
      <Kicker className="text-signature-foreground">{t("wr.gym.kicker")}</Kicker>
      <div className="mt-4 flex items-baseline gap-2.5" style={{ opacity: r.a }}>
        <span className="text-[104px] font-extrabold leading-[0.9] tracking-tighter">{tonnes >= 10 ? grp(tonnes * r.a) : dec(tonnes * r.a)}</span>
        <span className="text-[26px] font-bold text-signature-foreground">{t("wr.gym.unit")}</span>
      </div>
      <div style={rise(r.b)}>
        <Heading className="mt-4 text-[28px]">{t("wr.gym.title", { n: grp(G.kg / 1450) })}</Heading>
        <Lead className="text-signature-foreground">{t("wr.gym.lead", { n: G.sessions })}</Lead>
      </div>
      <div className="mt-6 rounded-[18px] bg-(--wrapped-warm-tile) px-[18px] py-4" style={{ opacity: r.c }}>
        <div className="flex items-baseline justify-between"><span className="font-bold">{t("wr.gym.month", { month: capitalize(monthName(month)) })}</span><span className="text-xs text-signature-foreground">{t("wr.gym.monthSessions", { n: G.months[month] })}</span></div>
        <div className="mt-3 flex h-[92px] items-end gap-[5px]" role="img" aria-label={t("wr.gym.chart")}>
          {G.months.map((n, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
              <div className="w-full rounded-sm" style={{ height: Math.max(2, (n / topM) * 72), background: i === month ? "var(--foreground)" : n ? "var(--signature)" : "var(--signature-soft)", transform: `scaleY(${ease(r.c * 1.6 - i * 0.05)})`, transformOrigin: "bottom" }} />
              <span className="text-[11px] text-signature-foreground">{monthName(i).slice(0, 1).toUpperCase()}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3" style={rise(r.d)}>
        <Tile className="bg-(--wrapped-warm-tile)" labelClass="text-signature-foreground" label={t("wr.gym.sessions")} value={G.sessions} />
        <Tile className="bg-(--wrapped-warm-tile)" labelClass="text-signature-foreground" label={t("wr.gym.biggest")} value={t("wr.gym.biggestValue", { t: dec(G.biggestKg / 1000) })} />
      </div>
    </> });
  }

  const S = w.shoes;
  if (S) {
    const worn = S.pairs[S.worn];
    const title = S.tired ? t("wr.shoes.tired", { name: worn.name })
      : S.pairs.length > 1 ? t("wr.shoes.rotation", { n: S.pairs.length }) : t("wr.shoes.one");
    cards.push({ key: "shoes", bg: "var(--background)", body: (r) => <>
      <div style={rise(r.a)}>
        <Kicker>{t("wr.shoes.kicker")}</Kicker>
        <div className="mt-3.5 flex items-baseline gap-2.5">
          <span className="text-[88px] font-extrabold leading-[0.9] tracking-tighter text-signature">{fmt.num(worn.km * r.a)}</span>
          <span className="text-2xl font-bold text-muted-foreground">{t("wr.shoes.of", { limit: fmt.dist(worn.limitKm, 0) })}</span>
        </div>
      </div>
      <div style={rise(r.b)}>
        <Heading className="mt-6 text-[30px]">{title}</Heading>
        <Lead>{t(S.tired ? "wr.shoes.leadTired" : "wr.shoes.leadWorn", { name: worn.name, pct: pct(worn.share) })}</Lead>
      </div>
      <ul className="mt-6 space-y-3" aria-label={t("wr.shoes.list")}>
        {S.pairs.map((p, i) => {
          const v = ease(r.c * 1.5 - i * 0.15);
          return (
            <li key={i} className="rounded-[18px] bg-card p-[18px]" style={rise(v, 16)}>
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-bold">{p.name}</div>
                  {p.model && <div className="truncate text-xs text-muted-foreground">{p.model}</div>}
                </div>
                <div className="shrink-0 text-right text-sm font-semibold">
                  {t("wr.shoes.kmOf", { km: fmt.num(p.km), limit: fmt.dist(p.limitKm, 0) })}
                  {!p.ownLimit && <div className="text-[11px] font-normal text-muted-foreground">{t("wr.shoes.defaultLimit")}</div>}
                </div>
              </div>
              <div className="relative mt-3 h-2.5 rounded-full bg-border" role="img" aria-label={t("wr.shoes.bar", { pct: pct(p.share) })}>
                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, p.share * 100 * v)}%`, background: i === S.worn && S.tired ? "var(--signature)" : "var(--zone-2)" }} />
              </div>
            </li>
          );
        })}
      </ul>
      {S.countdown && <div className="mt-3 rounded-[18px] bg-signature-soft p-[18px]" style={rise(r.d)}>
        <div className="font-bold">{t("wr.shoes.countdown", { n: grp(S.countdown.days * ease(r.d)) })}</div>
        <div className="mt-1.5 text-[13px] leading-snug text-signature-foreground">{t("wr.shoes.pace", { km: fmt.dist(S.countdown.kmPerDay, 1), name: worn.name })}</div>
      </div>}
    </> });
  } else if (T.km >= SHOE_KM) {
    const scale = SHOE_LIFE.high * 1.1;
    cards.push({ key: "shoes", bg: "var(--background)", body: (r) => <>
      <div style={rise(r.a)}>
        <Kicker>{t("wr.shoes.kicker")}</Kicker>
        <div className="mt-3.5 flex items-baseline gap-2.5"><span className="text-[88px] font-extrabold leading-[0.9] tracking-tighter text-signature">{fmt.num(T.km * r.a)}</span><span className="text-2xl font-bold text-muted-foreground">{fmt.unit}</span></div>
      </div>
      <div style={rise(r.b)}>
        <Heading className="mt-6 text-[30px]">{t("wr.shoes.title")}</Heading>
        <Lead>{t("wr.shoes.lead", { km: fmt.dist(T.km, 0), low: fmt.num(SHOE_LIFE.low), high: fmt.dist(SHOE_LIFE.high, 0) })}</Lead>
      </div>
      <div className="mt-6 rounded-[18px] bg-card p-[18px]" style={{ opacity: r.c }}>
        <div className="flex justify-between text-xs text-muted-foreground"><span>{t("wr.shoes.yours")}</span><span>{t("wr.shoes.life")}</span></div>
        <div className="relative mt-2.5 h-10">
          <div className="absolute inset-x-0 top-3.5 h-3 rounded-full bg-border" />
          <div className="absolute top-3.5 h-3 rounded-r-full bg-signature-soft" style={{ left: `${(SHOE_LIFE.low / scale) * 100}%`, width: `${((SHOE_LIFE.high - SHOE_LIFE.low) / scale) * 100}%` }} />
          <div className="absolute left-0 top-3.5 h-3 rounded-full bg-signature" style={{ width: `${Math.min(100, (T.km / scale) * 100 * r.c)}%` }} />
          <div className="absolute top-1.5 -ml-0.5 h-7 w-1 rounded-sm bg-foreground" style={{ left: `${Math.min(100, (T.km / scale) * 100 * r.c)}%` }} />
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-muted-foreground"><span className="absolute left-0">0</span><span className="absolute -translate-x-1/2" style={{ left: `${(SHOE_LIFE.low / scale) * 100}%` }}>{fmt.num(SHOE_LIFE.low)}</span><span className="absolute -translate-x-1/2" style={{ left: `${(SHOE_LIFE.high / scale) * 100}%` }}>{fmt.num(SHOE_LIFE.high)}</span></div>
      </div>
      <div className="mt-3 rounded-[18px] bg-signature-soft p-[18px]" style={rise(r.d)}>
        <div className="font-bold">{t("wr.shoes.tipTitle")}</div>
        <div className="mt-1.5 text-[13px] leading-snug text-signature-foreground">{t("wr.shoes.tip")}</div>
        <Link to="/settings/equipment#equipment" className="mt-2.5 inline-block text-sm font-semibold underline underline-offset-2">{t("wr.shoes.tipLink")} →</Link>
      </div>
    </> });
  }

  const Pe = w.persona;
  const nounName = t(`wr.type.noun.${Pe.noun}` as MsgKey);
  const personaName = Pe.adj
    ? t("wr.type.name", { adj: t(`wr.type.adj.${Pe.adj}` as MsgKey), noun: nounName })
    : Pe.noun === "sporadic" ? t("wr.type.plainSporadic") : capitalize(t("wr.type.plain", { noun: nounName }));
  const alsoList = Pe.also.map((k) => capitalize(t(`wr.type.noun.${k}` as MsgKey))).join(t("wr.type.and"));
  cards.push({ key: "persona", bg: "var(--primary)", light: true, body: (r) => <>
    <div className="flex justify-center" style={{ opacity: r.a }}>
      <svg width="140" height="140" viewBox="0 0 150 150" aria-hidden="true" style={{ transform: `rotate(${((1 - r.a) * -140).toFixed(1)}deg) scale(${(0.5 + 0.5 * r.a).toFixed(3)})` }}>
        <circle cx="75" cy="75" r="70" fill="var(--primary-foreground)" />
        <circle cx="75" cy="75" r="50" fill="none" stroke="var(--zone-2)" strokeWidth="8" />
        <circle cx="75" cy="75" r="30" fill="none" stroke="var(--primary)" strokeWidth="8" />
        <circle cx="75" cy="75" r="13" fill="var(--signature)" />
        <path d="M75 5 A70 70 0 0 1 139 47" fill="none" stroke="var(--signature)" strokeWidth="5" strokeLinecap="round" />
      </svg>
    </div>
    <div className="text-center" style={rise(r.b)}>
      <p className="mt-5 text-sm font-semibold text-(--wrapped-reveal-muted)">{t("wr.type.kicker", { year: w.year })}</p>
      <h2 className="mt-1 text-[40px] font-extrabold leading-[1.05] tracking-tight">{personaName}</h2>
      <p className="mt-3 text-[15px] leading-snug text-(--wrapped-reveal-muted)">{t(`wr.type.lead.${Pe.noun === "any" ? (Pe.adj ?? "any") : Pe.noun}` as MsgKey)}</p>
      {alsoList && <p className="mt-2 text-[13px] font-semibold text-(--wrapped-reveal-muted)">{t("wr.type.also", { list: alsoList })}</p>}
    </div>
    <div className="mt-6 flex flex-col gap-2.5">
      {Pe.traits.map((tr, i) => {
        const v = reduceSafe(ease(r.t * 2 - 0.9 - i * 0.22));
        return (
          <div key={tr.id} className="flex items-center gap-3.5 rounded-2xl bg-(--wrapped-reveal-tile) px-4 py-3.5" style={{ opacity: v, transform: `translateX(${((1 - v) * 40).toFixed(1)}px)` }}>
            <div className="min-w-20 text-[22px] font-extrabold">{tr.of != null ? `${tr.value}/${tr.of}` : SHARE_TRAITS.includes(tr.id) ? pct(tr.value) : tr.value}</div>
            <div><div className="font-bold">{t(`wr.trait.${tr.id}` as MsgKey)}</div><div className="mt-0.5 text-xs text-(--wrapped-reveal-muted)">{t(`wr.trait.${tr.id}Desc` as MsgKey)}</div></div>
          </div>
        );
      })}
    </div>
  </> });

  cards.push({ key: "fartlek", bg: "var(--wrapped-plum)", body: (r) => <>
    <div style={rise(r.a)}><Kicker className="text-primary">{t("wr.app.kicker")}</Kicker><Heading>{t("wr.app.title")}</Heading></div>
    <ol className="-ml-6 mt-8 flex flex-col gap-5">
      {APP_STEPS.map((n, i) => {
        const v = reduceSafe(ease(r.t * 2.4 - 0.5 - i * 0.25)), last = n === APP_STEPS.length;
        return (
          <li key={n} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3.5" style={{ opacity: 0.25 + 0.75 * v, transform: `translateX(${((1 - v) * 24).toFixed(1)}px)` }}>
            <div className="flex justify-center pt-0.5"><div className="rounded-full ring-4 ring-(--wrapped-plum)" style={{ width: last ? 20 : 14, height: last ? 20 : 14, background: v > 0.5 ? (last ? "var(--signature)" : "var(--zone-2)") : "var(--border)" }} /></div>
            <div>
              <div className={`text-xs font-semibold ${last ? "text-signature" : "text-primary"}`}>{t(`wr.app.${n}.date` as MsgKey)}</div>
              <div className="mt-0.5 text-[17px] font-bold">{t(`wr.app.${n}.title` as MsgKey)}</div>
              <div className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{t(`wr.app.${n}.text` as MsgKey)}</div>
            </div>
          </li>
        );
      })}
    </ol>
    <p className="mt-7 rounded-2xl bg-(--wrapped-plum-tile) px-4 py-3.5 text-[15px] font-semibold leading-snug" style={rise(reduceSafe(ease(r.t * 2.4 - 1.6)))}>
      <span aria-hidden="true" className="mr-2 inline-block size-2.5 rounded-full bg-signature align-middle" />{t("wr.app.beta")}
    </p>
  </> });

  cards.push({ key: "share", bg: "var(--background)", body: (r) => <ShareCard w={w} name={personaName} r={r} /> });
  return cards;
}

/** The warmest run gets a sun and a heat haze from this temperature. */
const HEAT_C = 25;

/** How long the bun's trip takes, ms: a wobble on the peak, down, a hop over the lower peak, down and off along the ground. */
const BUN_MS = 3600;
const BUN_R = 12;
/** The bun's centre at `ms` into the trip, in the mountain's coordinates (92 × 54, y down), and its turn in degrees. */
function bunAt(ms: number): { x: number; y: number; deg: number } {
  const lerp = (a: number, b: number, v: number) => a + (b - a) * v;
  const roll = (x: number, y: number) => ({ x, y: y - BUN_R + 1, deg: ((x - 44) / BUN_R) * (180 / Math.PI) });
  if (ms < 700) return { ...roll(44, 10), deg: Math.sin(ms / 70) * 9 * (ms / 700) };
  if (ms < 1100) { const v = Math.pow((ms - 700) / 400, 1.6); return roll(lerp(44, 34, v), lerp(10, 28, v)); }
  if (ms < 1600) { const v = (ms - 1100) / 500, p = roll(lerp(34, 16, v), lerp(28, 27.8, v)); return { ...p, y: p.y - 26 * 4 * v * (1 - v) }; }
  if (ms < 1900) { const v = (ms - 1600) / 300; return roll(lerp(16, 2, v), lerp(27.8, 54, v)); }
  // Along the ground to the left and out of the tile, with two small bounces where it lands.
  const v = (ms - 1900) / (BUN_MS - 1900), x = lerp(2, -460, v * (2 - v)), g = roll(x, 54);
  const land = Math.max(0, 1 - v * 4);
  return { ...g, y: g.y - Math.abs(Math.sin(v * 4 * Math.PI * 2)) * 10 * land };
}

const BunIcon = ({ size, swirl = 2.2 }: { size: number; swirl?: number }) => (
  <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" className="block">
    <circle cx="17" cy="17" r="15" fill="var(--wrapped-bun)" />
    <path d="M17 17c0-2 3-2 3 0s-2 5-6 4-5-6-1-9 10-2 10 4" fill="none" stroke="var(--wrapped-bun-swirl)" strokeWidth={swirl} strokeLinecap="round" />
  </svg>
);

/** The bun's trip from the mountain into the empty place in the row: down to the foot as `bunAt`, then this fall, ms. */
const BUN_FALL_MS = 520;
const BUN_ROW = 8;

/**
 * The converted card's climb and buns tiles. A bun sits on the mountain's peak; once the card is in it wobbles, rolls
 * down, hops the lower peak, falls off the climb tile and lands in the empty place in the row of buns below, the place
 * nearest under the mountain's foot. Without the buns tile (no weigh-in) it rolls off along the climb tile instead. It
 * goes by the clock, not the scroll (a snapped swipe is over in a second), and starts again when the card comes back.
 * Under reduced motion the row is simply full.
 */
function ClimbAndBuns({ elevationM, kcal, assumedKg, buns, kebne, r }: { elevationM: number; kcal: number | null; assumedKg: number | null; buns: number; kebne: number; r: Reveal }) {
  const reduce = usePrefersReducedMotion();
  const box = useRef<HTMLDivElement>(null), mountain = useRef<SVGSVGElement>(null), row = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<{ mx: number; my: number; slot: number; sx: number; sy: number } | null>(null);
  const drops = elevationM > 0 && buns > 0 && !reduce;
  useLayoutEffect(() => {
    if (!drops) return;
    const measure = () => {
      const b = box.current?.getBoundingClientRect(), m = mountain.current?.getBoundingClientRect(), slots = row.current?.children;
      if (!b || !m || !slots?.length) return;
      // The mountain is measured as it stands, without its way-in slide.
      const tile = mountain.current?.parentElement?.getBoundingClientRect();
      if (!tile) return;
      const mx = m.left - b.left, my = tile.bottom - b.top - 54;
      const footX = mx + 2 - 10;
      let slot = 0, best = Infinity;
      [...slots].forEach((el, i) => { const c = el.getBoundingClientRect(); const d = Math.abs(c.left + c.width / 2 - b.left - footX); if (d < best) { best = d; slot = i; } });
      const c = slots[slot].getBoundingClientRect();
      setGeo({ mx, my, slot, sx: c.left + c.width / 2 - b.left, sy: c.top + c.height / 2 - b.top });
    };
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, [drops]);

  const play = drops ? r.c > 0.97 : false;
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!play) { setMs(0); return; }
    let raf = 0;
    const t0 = performance.now(), end = 1900 + BUN_FALL_MS;
    const tick = (now: number) => { const e = now - t0; setMs(Math.min(e, end)); if (e < end) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [play]);
  const landed = !drops || ms >= 1900 + BUN_FALL_MS;

  let bun: ReactNode = null;
  if (drops && geo && !landed) {
    let x: number, y: number, deg: number, size = BUN_R * 2;
    if (ms < 1900) { const p = bunAt(ms); x = geo.mx + p.x; y = geo.my + p.y; deg = p.deg; }
    else {
      // Off the foot and down into the place: still drifting sideways, falling faster, growing to the row's size.
      const v = (ms - 1900) / BUN_FALL_MS, foot = bunAt(1899);
      const fx = geo.mx + foot.x, fy = geo.my + foot.y;
      x = fx + (geo.sx - fx) * Math.sin((v * Math.PI) / 2);
      y = fy + (geo.sy - fy) * v * v;
      deg = foot.deg + ((x - fx) / BUN_R) * (180 / Math.PI);
      size = BUN_R * 2 + (34 - BUN_R * 2) * v;
    }
    bun = (
      <div className="pointer-events-none absolute z-10" style={{ left: x - size / 2, top: y - size / 2, transform: `rotate(${deg.toFixed(0)}deg)`, opacity: r.b }}>
        <BunIcon size={size} swirl={2.6} />
      </div>
    );
  }

  return (
    <div ref={box} className="relative">
      {elevationM > 0 && <div className="relative mt-5 overflow-hidden rounded-[18px] bg-(--wrapped-plum-tile) p-[18px] pb-[40px] pr-[112px]" style={{ opacity: r.b }}>
        <div className="text-[40px] font-extrabold leading-none tracking-tight">{grp(elevationM * r.b)} <span className="text-base font-semibold text-muted-foreground">{t("wr.fun.climb")}</span></div>
        <div className="mt-2 text-sm">{kebne >= 1 ? t("wr.fun.kebnekaise", { n: dec(kebne) }) : t("wr.fun.kebnekaiseLess", { pct: pct(kebne) })}</div>
        <svg ref={mountain} className="absolute bottom-0 right-[14px]" width="92" height="54" viewBox="0 0 92 54" aria-hidden="true" style={{ transform: `translateY(${((1 - r.b) * 56).toFixed(1)}px)` }}>
          <path d="M2 54 L24 14 L34 28 L44 10 L66 54 Z" fill="var(--zone-2)" /><path d="M38 54 L58 18 L68 30 L76 20 L90 54 Z" fill="var(--zone-1)" />
          <path d="M40 16 L44 10 L48 17 L44 15 Z" fill="var(--foreground)" /><path d="M72 26 L76 20 L80 28 L76 25 Z" fill="var(--foreground)" />
        </svg>
        {buns === 0 && <RollingBun play={r.b > 0.97} />}
      </div>}
      {buns > 0 && <div className="mt-3 rounded-[18px] bg-signature-soft p-[18px]" style={{ opacity: r.c }}>
        <div className="text-[13px] text-signature-foreground">{t("wr.fun.burnt")}</div>
        <div className="mt-1 text-[52px] font-extrabold leading-none tracking-tight">{grp(buns * r.c)} <span className="text-xl font-bold text-signature-foreground">{t("wr.fun.buns")}</span></div>
        <div ref={row} className="mt-3.5 flex gap-1">
          {Array.from({ length: BUN_ROW }, (_, i) => {
            const empty = drops && geo?.slot === i;
            return (
              <div key={i} className="size-[34px]" style={{ transform: `scale(${ease(r.c * 2.2 - i * 0.14)})` }}>
                {!empty || landed ? <div className={empty ? "wr-land" : ""}><BunIcon size={34} /></div>
                  : <div className="size-[34px] rounded-full border-2 border-dashed border-(--wrapped-bun) opacity-70" />}
              </div>
            );
          })}
        </div>
        {assumedKg == null
          ? <div className="mt-2.5 text-xs text-signature-foreground">{t("wr.fun.bunsNote", { kcal: grp(kcal ?? 0), bun: BUN_KCAL })}</div>
          : <>
              <div className="mt-2.5 text-xs text-signature-foreground">{t("wr.fun.bunsAssumed", { kcal: grp(kcal ?? 0), kg: assumedKg, bun: BUN_KCAL })}</div>
              <Link to="/#checkin" className="mt-2 inline-block text-sm font-semibold underline underline-offset-2">{t("wr.fun.weighLink")} →</Link>
            </>}
      </div>}
      {bun}
    </div>
  );
}

/** Without the buns tile: the bun rolls off along the bottom of the climb tile. Under reduced motion it stays on the peak. */
function RollingBun({ play }: { play: boolean }) {
  const reduce = usePrefersReducedMotion();
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!play || reduce) { setMs(0); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => { const e = now - t0; setMs(Math.min(e, BUN_MS)); if (e < BUN_MS) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [play, reduce]);
  if (ms >= BUN_MS) return null;
  const p = bunAt(ms);
  return (
    <div className="pointer-events-none absolute" style={{ left: `calc(100% - 106px + ${(p.x - BUN_R).toFixed(1)}px)`, bottom: 54 - p.y - BUN_R, transform: `rotate(${p.deg.toFixed(0)}deg)` }}>
      <BunIcon size={BUN_R * 2} swirl={2.6} />
    </div>
  );
}

/** A small sun turning slowly in the warm tile's corner. */
const Sun = () => (
  <svg className="wr-sun pointer-events-none absolute -right-2 -top-2" width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="8" fill="var(--signature)" />
    <g stroke="var(--signature)" strokeWidth="2.5" strokeLinecap="round">
      {Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <line key={i} x1={22 + Math.cos(a) * 12} y1={22 + Math.sin(a) * 12} x2={22 + Math.cos(a) * 17} y2={22 + Math.sin(a) * 17} />; })}
    </g>
  </svg>
);

/** One burst of confetti from the plan ring, played each time it closes. */
function Confetti() {
  const bits = useMemo(() => {
    const colors = ["var(--signature)", "var(--zone-2)", "var(--primary)", "var(--foreground)", "var(--chart-3)"];
    return Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2 + (i % 3) * 0.2, d = 90 + (i % 5) * 18;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d - 20, r: (i * 47) % 360, c: colors[i % colors.length], w: i % 2 ? 6 : 8, h: i % 2 ? 10 : 5, delay: (i % 4) * 40 };
    });
  }, []);
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-10" aria-hidden="true">
      {bits.map((b, i) => (
        <span key={i} className="wr-confetti absolute rounded-[1px]" style={{ width: b.w, height: b.h, background: b.c, "--x": `${b.x.toFixed(0)}px`, "--y": `${b.y.toFixed(0)}px`, "--r": `${b.r}deg`, animationDelay: `${b.delay}ms` } as CSSProperties} />
      ))}
    </div>
  );
}

/** Beside the clock card's heading: a moon and stars for evening runners, a sunrise for dawn, a lunch box at lunch. */
function ClockIcon({ noun }: { noun: string }) {
  if (noun === "evening") return (
    <svg className="mt-3 shrink-0" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
      <path d="M36 10a18 18 0 1 0 12 30A16 16 0 0 1 36 10z" fill="var(--zone-2)" />
      {[[10, 12], [18, 4], [6, 26]].map(([cx, cy], i) => <circle key={i} className="wr-twinkle" style={{ animationDelay: `${i * 0.5}s` }} cx={cx} cy={cy} r="1.8" fill="var(--foreground)" />)}
    </svg>
  );
  if (noun === "morning") return (
    <svg className="mt-3 shrink-0 overflow-hidden" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
      <g className="wr-rise"><circle cx="28" cy="40" r="12" fill="var(--signature)" />
        <g stroke="var(--signature)" strokeWidth="2.5" strokeLinecap="round"><line x1="28" y1="18" x2="28" y2="12" /><line x1="12" y1="26" x2="8" y2="22" /><line x1="44" y1="26" x2="48" y2="22" /></g></g>
      <rect x="0" y="44" width="56" height="12" fill="var(--background)" /><line x1="4" y1="44" x2="52" y2="44" stroke="var(--muted-foreground)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
  if (noun === "lunch") return (
    <svg className="mt-3 shrink-0" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
      <rect x="8" y="24" width="40" height="22" rx="5" fill="var(--signature)" />
      <g className="wr-lid"><rect x="6" y="16" width="44" height="9" rx="4" fill="var(--zone-2)" /><rect x="22" y="11" width="12" height="6" rx="2" fill="none" stroke="var(--zone-2)" strokeWidth="2.5" /></g>
      <line x1="8" y1="34" x2="48" y2="34" stroke="var(--background)" strokeWidth="2" opacity="0.35" />
    </svg>
  );
  return null;
}

/** Runs below zero from which the snow turns into a blizzard; fewer (but at least one) give light snow. */
const SNOW_STORM_RUNS = 15;

/**
 * Snow over the weather card when the year had runs below zero: flakes in three sizes and speeds blown slightly
 * left, with a slow gust. Pure CSS (index.css), above the card but letting taps through; hidden under reduced motion.
 */
function Snowfall({ storm }: { storm: boolean }) {
  const flakes = useMemo(() => {
    let seed = 7;
    const rnd = (lo: number, hi: number) => { seed = (seed * 16807) % 2147483647; return lo + ((seed - 1) / 2147483646) * (hi - lo); };
    const layer = (n: number, size: [number, number], dur: [number, number], op: [number, number], blur = 0) =>
      Array.from({ length: n }, () => {
        const d = rnd(...dur);
        return { left: rnd(-5, 105), size: rnd(...size), dur: d, delay: -rnd(0, d), dx: rnd(-90, -20), op: rnd(...op), blur };
      });
    return storm
      ? [...layer(30, [1.5, 3], [5, 7], [0.35, 0.6]), ...layer(22, [3, 5], [3.6, 5], [0.6, 0.85]), ...layer(10, [6, 8], [2.6, 3.4], [0.7, 0.9], 1.2)]
      : [...layer(26, [1.5, 3], [10, 14], [0.35, 0.6]), ...layer(14, [3, 4.5], [7, 9.5], [0.55, 0.8])];
  }, [storm]);
  return (
    <div className="wr-snowfall pointer-events-none absolute inset-0 z-[1] overflow-hidden" aria-hidden="true">
      <div className="wr-gust absolute inset-0">
        {flakes.map((f, i) => (
          <span
            key={i} className="wr-flake absolute top-0 rounded-full bg-foreground"
            style={{ left: `${f.left.toFixed(1)}%`, width: f.size, height: f.size, opacity: f.op, filter: f.blur ? `blur(${f.blur}px)` : undefined, "--dx": `${f.dx.toFixed(0)}px`, animationDuration: `${f.dur.toFixed(1)}s`, animationDelay: `${f.delay.toFixed(1)}s` } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}

/** Reveal values are already 1 under reduced motion; this keeps a trait's own stagger from hiding it then. */
const reduceSafe = (v: number) => (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : v);
/** Fartlek's own year, wr.app.1 … wr.app.6; the closed beta follows as a closing line. */
const APP_STEPS = [1, 2, 3, 4, 5, 6];
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const weekNo = (weekStart: string) => {
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
};

const dayName = (i: number) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" });
const hh = (h: number) => String(h % 24).padStart(2, "0");

/** Runs by start hour and by weekday. Tap a bar to see its count; tap it again to go back to the best day. */
function ClockCharts({ c, span, r }: { c: WrappedResponse["clock"]; span: [number, number] | null; r: Reveal }) {
  const [hour, setHour] = useState<number | null>(null);
  const bestDay = c.days.indexOf(Math.max(...c.days));
  const [day, setDay] = useState<number | null>(null);
  // 05–22 at least, so one busy hour reads as a peak and not as a wall.
  const firstH = Math.min(5, c.hours.findIndex((n) => n > 0)), lastH = Math.max(22, c.hours.findLastIndex((n) => n > 0));
  const shown = c.hours.map((n, h) => ({ n, h })).filter((x) => x.h >= firstH && x.h <= lastH);
  const topH = Math.max(1, ...c.hours), topDay = Math.max(1, ...c.days);
  const d = day ?? bestDay;
  return <>
    <figure className="mt-6">
      <div className="flex h-[120px] items-end gap-1">
        {shown.map((x, i) => {
          const lit = span && x.h >= span[0] && x.h < span[1];
          return (
            <button
              key={x.h} type="button" className="flex h-full flex-1 items-end" aria-pressed={hour === x.h}
              aria-label={t("wr.clock.hourRuns", { from: hh(x.h), to: hh(x.h + 1), n: x.n })}
              onClick={() => setHour(hour === x.h ? null : x.h)}
            >
              <span
                className="block w-full rounded-t transition-opacity"
                style={{ height: Math.max(3, (x.n / topH) * 120), background: lit ? "var(--signature)" : "var(--zone-1)", opacity: hour == null || hour === x.h ? 1 : 0.45, transform: `scaleY(${ease(r.b * 1.6 - i * 0.04)})`, transformOrigin: "bottom" }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        <span>{hh(shown[0]?.h ?? 0)}</span>
        <span className={hour != null ? "font-semibold text-foreground" : ""} aria-live="polite">{hour != null ? t("wr.clock.hourRuns", { from: hh(hour), to: hh(hour + 1), n: c.hours[hour] }) : t("wr.clock.tapHint")}</span>
        <span>{hh(shown.at(-1)?.h ?? 23)}</span>
      </div>
    </figure>
    <div className="mt-6 rounded-[18px] bg-card px-[18px] py-4" style={rise(r.c)}>
      <div className="flex items-baseline justify-between" aria-live="polite">
        <span className="font-bold">{day == null ? t("wr.clock.day", { day: capitalize(dayName(bestDay)) }) : capitalize(dayName(day))}</span>
        <span className="text-xs text-muted-foreground">{t("wr.clock.dayRuns", { n: c.days[d] })}</span>
      </div>
      <div className="mt-3 flex gap-2">
        {c.days.map((n, i) => (
          <button
            key={i} type="button" className="flex flex-1 flex-col items-center gap-1.5" aria-pressed={day === i}
            aria-label={`${capitalize(dayName(i))}, ${t("wr.clock.dayRuns", { n })}`} onClick={() => setDay(day === i ? null : i)}
          >
            <span className="flex h-[60px] w-full items-end"><span className="block w-full rounded" style={{ height: Math.max(3, (n / topDay) * 60 * ease(r.c * 1.5 - i * 0.06)), background: i === d ? "var(--signature)" : "var(--border)" }} /></span>
            <span className={`text-xs font-semibold ${i === d ? "text-signature" : "text-muted-foreground"}`}>{dayName(i).slice(0, 1).toUpperCase()}</span>
          </button>
        ))}
      </div>
    </div>
  </>;
}

function ShareCard({ w, name, r }: { w: WrappedResponse; name: string; r: Reveal }) {
  const fmt = useFmt();
  const [done, setDone] = useState<"" | "busy" | "saved">("");
  const navigate = useNavigate();
  const card = useRef<HTMLDivElement>(null);
  const T = w.totals, ba = w.beforeAfter, P = w.plan;
  const text = t("wr.share.text", { year: w.year, km: fmt.dist(T.km, 0), runs: T.runs });
  // The card goes out as a picture with the line of text; where files can't be shared, the picture is saved and the text copied.
  const share = async () => {
    if (!card.current || done === "busy") return;
    setDone("busy");
    try {
      const stats: ShareStat[] = [
        { value: fmt.num(T.km), label: t("wr.share.km", { unit: fmt.unit }), color: tokenColor(card.current, "--signature") },
        { value: String(T.runs), label: t("wr.share.runs"), color: tokenColor(card.current, "--foreground") },
        ...(ba ? [{ value: pct(ba.after.easyShare), label: t("wr.share.easy"), color: tokenColor(card.current, "--zone-2") }] : []),
        ...(P ? [{ value: `${P.done}/${P.sessions}`, label: t("wr.share.plan"), color: tokenColor(card.current, "--foreground") }] : []),
      ];
      const blob = await drawShareImage({ host: card.current, title: t("wr.title"), year: w.year, name, stats });
      const file = blob ? new File([blob], `fartlek-wrapped-${w.year}.png`, { type: "image/png" }) : null;
      if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text, title: t("wr.title") }); setDone(""); return; }
      if (file) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      await navigator.clipboard?.writeText(text).catch(() => {});
      setDone("saved");
    } catch { setDone(""); /* the runner closed the share sheet */ }
  };
  return (
    <div className="flex min-h-[calc(100dvh-140px)] flex-col pt-20">
      <div ref={card} className="flex flex-col gap-4 rounded-3xl bg-(--wrapped-plum) p-[22px]" style={{ opacity: r.a, transform: `translateY(${((1 - r.a) * 60).toFixed(1)}px) scale(${(0.92 + 0.08 * r.a).toFixed(3)})` }}>
        <div className="flex items-center justify-between text-sm font-bold">
          <span className="flex items-center gap-2"><Logo className={`size-6 ${r.a >= 0.99 ? "wr-hop" : ""}`} />{t("wr.title")}</span>
          <span className="text-signature">{w.year}</span>
        </div>
        <h2 className="text-[28px] font-extrabold leading-[1.1] tracking-tight">{name}</h2>
        <div className="grid grid-cols-2 gap-x-3 gap-y-3.5">
          <Stat value={fmt.num(T.km)} label={t("wr.share.km", { unit: fmt.unit })} className="text-signature" />
          <Stat value={T.runs} label={t("wr.share.runs")} />
          {ba && <Stat value={pct(ba.after.easyShare)} label={t("wr.share.easy")} className="text-(--zone-2)" />}
          {P && <Stat value={`${P.done}/${P.sessions}`} label={t("wr.share.plan")} />}
        </div>
      </div>
      <div className="flex-1" />
      <div className="mt-8 flex flex-col gap-2.5" style={{ opacity: r.c }}>
        <button type="button" onClick={share} className="press h-[52px] rounded-[14px] bg-primary text-base font-bold text-primary-foreground">{done === "saved" ? t("wr.share.saved") : t("wr.share.share")}</button>
        <button
          type="button" className="press h-11 text-sm font-semibold text-muted-foreground"
          onClick={(e) => (e.currentTarget.closest(".wr-scroll") as HTMLElement | null)?.scrollTo({ top: 0, behavior: "smooth" })}
        >{t("wr.share.again")}</button>
        <button type="button" className="press h-11 rounded-[14px] border border-border text-sm font-semibold" onClick={() => navigate("/")}>{t("wr.share.close")}</button>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <svg className="wr-bob-up" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
          {t("wr.share.swipeOut")}
        </p>
      </div>
    </div>
  );
}

const Stat = ({ value, label, className = "" }: { value: ReactNode; label: string; className?: string }) => (
  <div><div className={`text-4xl font-extrabold leading-none ${className}`}>{value}</div><div className="mt-1 text-xs text-muted-foreground">{label}</div></div>
);
