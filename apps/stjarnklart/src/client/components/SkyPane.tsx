import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Item } from "@/shared/items";
import type { Night } from "@/shared/night";
import type { Pass } from "@/shared/station";
import { clamp, D, turnTo } from "@/shared/vec";
import { clock } from "../format";
import { t } from "../i18n";
import { setRed, useRed } from "../red";
import { drawSky, LIGHT_MS, type Look, pick, type Scene, viewOf } from "../sky/draw";
import type { Star } from "../sky/stars";
import { type Palette, readPalette } from "../sky/palette";

export interface Goal { az: number; alt: number }
const chip = "min-h-11 rounded-full px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring";

export function SkyPane({ night, step, onStep, found, chosen, shown, lit, goal, pass, onPick, only, onOnly, children, hidden, star }: {
  star: Star | null;
  night: Night; step: number; onStep: (i: number) => void; found: ReadonlySet<string>; chosen: Item | null; shown: boolean; lit: Scene["lit"];
  /** Where to turn; a new object turns the sky, the same one leaves it be. */ goal: Goal | null;
  /** The space station's way across the sky, when that is what is looked at. */ pass: Pass | null;
  onPick: (x: Item | Star | null) => void; only: boolean; onOnly: (on: boolean) => void; children?: ReactNode; /** On a phone the sky is a page of its own. */ hidden: boolean;
}) {
  const red = useRed();
  const [lines, setLines] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const look = useRef<Look>({ az: 180, alt: 26, zoom: 1 });
  const to = useRef<Goal>({ az: 180, alt: 26 });
  const size = useRef({ W: 0, H: 0 });
  const palette = useRef<Palette | null>(null);
  const dirty = useRef(true);
  const scene: Scene = { step: night.steps[step]!, found, chosen, shown, lit, star, lines, pass };
  const latest = useRef(scene);
  const [dragging, setDragging] = useState(false);
  const fingers = useRef(new Map<number, [number, number]>());
  const moved = useRef(0), pinch = useRef(0);

  useEffect(() => { latest.current = scene; dirty.current = true; });
  useEffect(() => { palette.current = readPalette(); dirty.current = true; }, [red]);
  useEffect(() => { if (goal) { to.current = { ...goal }; dirty.current = true; } }, [goal]);

  useEffect(() => {
    const el = canvas.current!, x2 = el.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, was = 0;
    const paint = (now: number) => {
      const { W, H } = size.current, s = latest.current;
      if (W && palette.current) drawSky(x2, viewOf(look.current, s.step, W, H), look.current, s, palette.current, now, still);
    };
    const fit = new ResizeObserver(() => {
      const r = el.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
      size.current = { W: r.width, H: r.height };
      el.width = r.width * k; el.height = r.height * k; x2.setTransform(k, 0, 0, k, 0, 0);
      paint(performance.now());
    });
    fit.observe(el);
    const turn = (now: number) => {
      frame = requestAnimationFrame(turn);
      const dt = Math.min(0.1, (now - was) / 1000), l = look.current, d = turnTo(l.az, to.current.az), e = still ? 1 : 1 - Math.exp(-dt * 3), s = latest.current;
      was = now;
      if (Math.abs(d) > 0.05 || Math.abs(to.current.alt - l.alt) > 0.05) { l.az += d * e; l.alt += (to.current.alt - l.alt) * e; dirty.current = true; }
      const live = !still && ((s.lit && now - s.lit.at < LIGHT_MS + 100) || s.star || (s.chosen && (s.shown || s.found.has(s.chosen.id))));
      if (!dirty.current && !live) return;
      dirty.current = false; paint(now);
    };
    frame = requestAnimationFrame(turn);
    void document.fonts?.ready.then(() => { dirty.current = true; });
    const zoom = (e: WheelEvent) => { e.preventDefault(); look.current.zoom = clamp(look.current.zoom * Math.exp(-e.deltaY * 0.001), 0.7, 3); dirty.current = true; };
    el.addEventListener("wheel", zoom, { passive: false });
    return () => { cancelAnimationFrame(frame); fit.disconnect(); el.removeEventListener("wheel", zoom); };
  }, []);

  const down = (e: React.PointerEvent) => { fingers.current.set(e.pointerId, [e.clientX, e.clientY]); e.currentTarget.setPointerCapture(e.pointerId); moved.current = 0; pinch.current = 0; setDragging(true); };
  const move = (e: React.PointerEvent) => {
    const old = fingers.current.get(e.pointerId);
    if (!old) return;
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]); dirty.current = true;
    const l = look.current;
    if (fingers.current.size > 1) {
      const [a, b] = [...fingers.current.values()] as [[number, number], [number, number]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch.current) l.zoom = clamp((l.zoom * d) / pinch.current, 0.7, 3);
      pinch.current = d; moved.current = 99; return;
    }
    const dx = e.clientX - old[0], dy = e.clientY - old[1], k = 57 / viewOf(l, latest.current.step, size.current.W, size.current.H).s;
    moved.current += Math.abs(dx) + Math.abs(dy);
    l.az = to.current.az = (l.az - (dx * k) / Math.max(0.5, Math.cos(l.alt * D)) + 360) % 360;
    l.alt = to.current.alt = clamp(l.alt + dy * k, 8, 78);
  };
  const up = (e: React.PointerEvent) => {
    if (e.type === "pointerup" && fingers.current.has(e.pointerId) && moved.current < 8) {
      const r = e.currentTarget.getBoundingClientRect(), { W, H } = size.current;
      const hit = pick([e.clientX - r.left, e.clientY - r.top], viewOf(look.current, latest.current.step, W, H), latest.current);
      onPick(hit);
    }
    fingers.current.delete(e.pointerId); pinch.current = 0; setDragging(fingers.current.size > 0);
  };

  return (
    <div className={`relative overflow-hidden ${hidden ? "max-md:hidden" : ""}`}>
      <canvas ref={canvas} role="img" aria-label={t("sky.label")} className={`absolute inset-0 size-full touch-none ${dragging ? "cursor-grabbing" : "cursor-grab"}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className="pointer-events-none absolute inset-x-3.5 top-[max(0.75rem,env(safe-area-inset-top))] flex justify-between gap-2 *:pointer-events-auto">
        <button type="button" className={`${chip} hidden bg-background md:block`} onClick={() => onOnly(!only)}>{t(only ? "sky.list" : "sky.only")}</button>
        <button type="button" aria-pressed={lines} className={`${chip} bg-background`} onClick={() => setLines(!lines)}>{t(lines ? "sky.noLines" : "sky.lines")}</button>
        <button type="button" className={`${chip} ml-auto ${red ? "bg-primary text-primary-foreground" : "bg-background"}`} onClick={() => setRed(!red)}>{t(red ? "red.off" : "red.on")}</button>
      </div>
      {children && <div className="absolute inset-x-3.5 bottom-16">{children}</div>}
      <label className="absolute inset-x-3.5 bottom-2 rounded-full bg-background/75 px-4 flex items-center gap-3 text-sm font-semibold tabular-nums">
        <span className="sr-only">{t("sky.time")}</span>{clock(night.steps[step]!.t)}
        <input type="range" className="night-range" min={0} max={night.steps.length - 1} value={step} aria-valuetext={clock(night.steps[step]!.t)} onChange={(e) => onStep(Number(e.target.value))} />
      </label>
    </div>
  );
}
