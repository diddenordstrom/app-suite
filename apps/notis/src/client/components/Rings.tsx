import { useEffect, useRef } from "react";

const RINGS = 6;
/** Enough to look alive; more would only cost battery. */
const FRAME_MS = 1000 / 30;

/**
 * Rings of ink that move with the voice, around a pause mark. Paused, they come to rest as plain circles and nothing
 * is drawn until it goes on.
 */
export function Rings({ on, level }: { on: boolean; level: () => number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const kept = useRef({ loud: 0, live: 0, turn: 0 });
  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const k = kept.current;
    const draw = () => {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (!w || !h) return;
      if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) { c.width = Math.round(w * ratio); c.height = Math.round(h * ratio); }
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      const style = getComputedStyle(c);
      const [x, y, size] = [w / 2, h / 2, Math.min(w, h) / 2 - 4];
      const loud = k.loud * k.live;
      g.strokeStyle = g.fillStyle = style.color;
      for (let i = RINGS - 1; i >= 0; i--) {
        const radius = size * (0.34 + 0.11 * i + loud * 0.014 * i);
        const sway = still ? 0 : loud * size * 0.045 * (1 + i * 0.35);
        g.globalAlpha = 0.35 + (0.65 - i * 0.13) * k.live;
        g.lineWidth = 1.2 + loud * 2.6 * (1 - i / RINGS);
        g.beginPath();
        for (let n = 0; n <= 72; n++) {
          const a = (n / 72) * Math.PI * 2;
          const lobes = 3 + (i % 3);
          const r = Math.min(size, radius + sway * (Math.sin(a * lobes + k.turn * 1.3 + i * 1.7) * 0.6 + Math.sin(a * (lobes + 2) - k.turn * 0.9 + i * 3.4) * 0.4));
          g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        g.closePath();
        g.stroke();
      }
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(x, y, size * 0.23 * (1 + loud * 0.12), 0, Math.PI * 2);
      g.fill();
      const m = size * 0.15;
      g.fillStyle = style.backgroundColor;
      if (on) { g.fillRect(x - m * 0.42, y - m * 0.5, m * 0.28, m); g.fillRect(x + m * 0.14, y - m * 0.5, m * 0.28, m); }
      else { g.beginPath(); g.moveTo(x - m * 0.34, y - m * 0.54); g.lineTo(x + m * 0.56, y); g.lineTo(x - m * 0.34, y + m * 0.54); g.fill(); }
    };
    let frame = 0;
    let last = 0;
    const step = (now: number) => {
      if (now - last >= FRAME_MS - 2) {
        const passed = Math.min(0.1, (now - last) / 1000);
        last = now;
        k.turn += passed * 3 * k.live;
        k.loud += (level() - k.loud) * 0.35;
        k.live += ((on ? 1 : 0) - k.live) * 0.18;
        draw();
        if (!on && k.live < 0.01) { k.live = k.loud = 0; draw(); return; }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // Turned or resized, or light and dark changed, while at rest.
    const size = new ResizeObserver(draw);
    size.observe(c);
    return () => { cancelAnimationFrame(frame); size.disconnect(); };
  }, [on, level]);
  return <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full bg-background text-foreground" />;
}
