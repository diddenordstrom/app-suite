import stars from "@/shared/catalog/stars.json";
import { moonFrom } from "@/shared/ephemeris";
import { type Item, ITEMS, isPlanet, LINES, way, where } from "@/shared/items";
import type { Step } from "@/shared/night";
import type { Pass } from "@/shared/station";
import { clamp, cross, D, dot, norm, sum, turnTo, type Vec } from "@/shared/vec";
import { clock, text, wind } from "../format";
import { t } from "../i18n";
import { glowOf, type Palette, PLANET_COLOR } from "./palette";

/** Where one looks: bearing and height in degrees. */
export interface Look { az: number; alt: number; zoom: number }
export interface Scene {
  step: Step;
  found: ReadonlySet<string>;
  /** Chosen, and whether it may be pointed out: what has not been found is not given away on the map. */
  chosen: Item | null; shown: boolean;
  /** When something was lit just now (performance.now()), for the moment it lights up. */
  lit: { id: string; at: number } | null;
  clouds: boolean;
  pass: Pass | null;
}
export type Point = [number, number];
export interface View { W: number; H: number; s: number; F: Vec; R: Vec; U: Vec }
export const LIGHT_MS = 2200;
const STARS = stars as unknown as [number, number, number, number, number][];

export function viewOf(look: Look, step: Step, W: number, H: number): View {
  const { ground: g } = step, c = Math.cos(look.alt * D), a = look.az * D;
  const F = sum([g.N, c * Math.cos(a)], [g.E, c * Math.sin(a)], [g.Z, Math.sin(look.alt * D)]), R = norm(cross(F, g.Z));
  return { W, H, F, R, U: cross(R, F), s: Math.max(W * 0.62, H * 0.62) * look.zoom * (W < H * 1.1 ? 1.15 : 0.8) };
}
/** Stereographic, so that a constellation keeps its shape wherever it stands. Null behind one's back. */
export function project(v: Vec, { W, H, s, F, R, U }: View): Point | null {
  const f = dot(v, F);
  if (f < -0.55) return null;
  const k = (2 * s) / (1 + f);
  return [W / 2 + dot(v, R) * k, H / 2 - dot(v, U) * k];
}
export function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (l: Point[]) => { const o: Point[] = []; for (const q of l) { while (o.length > 1 && side(o.at(-2)!, o.at(-1)!, q) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
  return [...half(p), ...half(p.reverse())];
}
const hidden = (v: Vec, step: Step) => dot(v, step.ground.Z) < -0.02;

/** What was pressed, among what may be pressed: only what is lit answers. */
export function pick(at: Point, view: View, scene: Scene): Item | null {
  let best: { d: number; item: Item } | null = null;
  for (const item of ITEMS) {
    if (!scene.found.has(item.id)) continue;
    const v = where(item, scene.step.bodies), p = v && !hidden(v, scene.step) ? project(v, view) : null;
    if (!p) continue;
    const d = Math.hypot(p[0] - at[0], p[1] - at[1]) * (item.kind === "constellation" ? 0.5 : 1);
    if (d < 34 && (!best || d < best.d)) best = { d, item };
  }
  return best?.item ?? null;
}

export function drawSky(x2: CanvasRenderingContext2D, view: View, look: Look, scene: Scene, K: Palette, now: number, still: boolean) {
  const { W, H, s } = view, { step, found, chosen, shown } = scene, g = step.ground, big = W > 900;
  const see = (v: Vec) => (hidden(v, step) ? null : project(v, view));
  const ahead = (az: number, within: number) => Math.abs(turnTo(look.az, az)) < within;
  const over = (az: number, alt: number): Vec => { const c = Math.cos(alt * D); return sum([g.N, c * Math.cos(az * D)], [g.E, c * Math.sin(az * D)], [g.Z, Math.sin(alt * D)]); };
  const dotAt = (p: Point, r: number, c: string) => { x2.fillStyle = c; x2.beginPath(); x2.arc(p[0], p[1], r, 0, Math.PI * 2); x2.fill(); };
  const label = (str: string, x: number, y: number) => { x2.font = `600 ${big ? 17 : 14}px ${K.font}`; x2.textAlign = "center"; x2.fillStyle = K["sky-text"]; x2.fillText(str, x, y); };

  const horizon = H / 2 + 2 * s * Math.tan((look.alt * D) / 2), air = x2.createLinearGradient(0, Math.min(0, horizon - H * 1.1), 0, Math.max(horizon, 40));
  ([["sky-1", 0], ["sky-2", 0.5], ["sky-3", 0.8], ["sky-4", 1]] as const).forEach(([c, at]) => air.addColorStop(at, K[c]));
  x2.fillStyle = air; x2.fillRect(0, 0, W, H);

  for (const [a, b, c, mag] of STARS) {
    const p = see([a, b, c]);
    if (!p || p[0] < -5 || p[0] > W + 5 || p[1] < -5 || p[1] > H) continue;
    x2.globalAlpha = 0.75 * clamp(1.05 - mag * 0.13, 0.35, 1);
    dotAt(p, Math.max(0.6, 2.7 - mag * 0.42) * (big ? 1.25 : 1), K["sky-star"]);
  }
  x2.globalAlpha = 1;
  const fresh = (x: Item) => (scene.lit?.id === x.id && !still ? clamp((now - scene.lit.at) / LIGHT_MS, 0, 1) : 1);

  ITEMS.forEach((x, i) => {
    if (x.kind !== "constellation") return;
    const on = found.has(x.id), marked = chosen === x && shown;
    if (!on && !marked) return;
    const ls = LINES[x.id]!, all = ls.flat();
    if (all.every((v) => hidden(v, step))) return;
    const P = all.map((v) => project(v, view));
    if (!P.every((p): p is Point => p !== null)) return;
    const k = fresh(x);
    if (on && k > 0.5) {
      x2.globalAlpha = 0.26 * (k - 0.5) * 2; x2.fillStyle = x2.strokeStyle = K[glowOf(i)]; x2.lineJoin = "round"; x2.lineWidth = big ? 34 : 22;
      x2.beginPath(); hull(P).forEach((p) => x2.lineTo(p[0], p[1])); x2.closePath(); x2.fill(); x2.stroke(); x2.globalAlpha = 1;
    }
    x2.strokeStyle = on ? K["sky-line"] : K["sky-way"]; x2.lineWidth = on ? (big ? 3 : 2.2) : 1.6; x2.lineCap = "round"; x2.setLineDash(on ? [] : [3, 5]);
    // Lit just now: the lines are drawn one after the other.
    let left = ls.reduce((n, l) => n + l.length - 1, 0) * k * (on ? 1.6 : 1), at = 0;
    x2.beginPath();
    for (const l of ls) { for (let j = 1; j < l.length; j++) { const a = P[at + j - 1]!, b = P[at + j]!, f = clamp(left--, 0, 1); if (f) { x2.moveTo(a[0], a[1]); x2.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); } } at += l.length; }
    x2.stroke(); x2.setLineDash([]);
    if (on) {
      for (const p of P) dotAt(p, big ? 4 : 3, K["sky-line"]);
      if (chosen !== x) label(text(x).name, P.reduce((n, p) => n + p[0], 0) / P.length, Math.max(...P.map((p) => p[1])) + (big ? 38 : 28));
    }
  });

  ITEMS.forEach((x, i) => {
    if (x.kind === "constellation" || x.kind === "moment") return;
    const p = see(where(x, step.bodies)!);
    if (!p) return;
    const on = found.has(x.id), marked = chosen === x && shown, k = fresh(x), z = (big ? 1.4 : 1) * (1 + Math.sin(k * Math.PI) * 1.6), name = chosen === x ? null : text(x).name;
    if (isPlanet(x.id)) {
      // Not found yet, it is a dot like the others.
      if (!on && !marked) { x2.globalAlpha = 0.8; dotAt(p, 3, K["sky-star"]); x2.globalAlpha = 1; return; }
      const c = K[PLANET_COLOR[x.id]];
      if (x.id === "Saturnus") { x2.strokeStyle = c; x2.lineWidth = 2; x2.beginPath(); x2.ellipse(p[0], p[1], 11 * z, 3.4 * z, -0.35, 0, Math.PI * 2); x2.stroke(); }
      dotAt(p, (on ? 6.5 : 4.5) * z, c);
      if (on && name) label(name, p[0], p[1] + (big ? 30 : 25));
    } else if (!on) return;
    else if (x.kind === "star") {
      x2.fillStyle = K[glowOf(i)]; x2.beginPath();
      for (let j = 0; j < 8; j++) { const a = (j * Math.PI) / 4 - Math.PI / 2, r = (j % 2 ? 3.3 : 11) * z; x2.lineTo(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r); }
      x2.fill(); dotAt(p, 2.6 * z, K["sky-line"]);
    } else {
      x2.fillStyle = K[glowOf(i)]; x2.globalAlpha = 0.5; x2.beginPath(); x2.ellipse(p[0], p[1], 15 * z, (x.kind === "galaxy" ? 6 : 11) * z, -0.6, 0, Math.PI * 2); x2.fill(); x2.globalAlpha = 1;
      dotAt(p, 3 * z, K["sky-line"]);
      if (name) label(name, p[0], p[1] - 16 * z);
    }
  });

  // The moon is never something to find; it is there to steer by.
  const mv = moonFrom(step.bodies, g), mp = see(mv);
  if (mp) {
    const r = big ? 19 : 14, sun = step.bodies.sun, away = dot(sun, mv), l = step.bodies.moonLit;
    x2.save(); x2.translate(mp[0], mp[1]); x2.rotate(Math.atan2(-(dot(sun, view.U) - dot(mv, view.U) * away), dot(sun, view.R) - dot(mv, view.R) * away));
    dotAt([0, 0], r, K["moon-dark"]);
    x2.fillStyle = K.moon; x2.beginPath(); x2.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); x2.ellipse(0, 0, r * Math.abs(1 - 2 * l), r, 0, Math.PI / 2, -Math.PI / 2, l < 0.5); x2.fill(); x2.restore();
    label(t("moon"), mp[0], mp[1] + r + 17);
  }

  if (chosen && chosen.kind !== "moment" && (shown || found.has(chosen.id))) {
    const P = way(chosen).map(see);
    if (P.length > 1 && P.every((p): p is Point => p !== null)) {
      x2.strokeStyle = x2.fillStyle = K["sky-way"]; x2.lineWidth = big ? 3.5 : 2.6; x2.lineCap = "round"; x2.setLineDash([1, 8]);
      x2.beginPath(); P.forEach((p) => x2.lineTo(p[0], p[1])); x2.stroke(); x2.setLineDash([]);
      P.slice(0, -1).forEach((p) => dotAt(p, 4.5, K["sky-way"]));
      const a = P.at(-2)!, b = P.at(-1)!, d = Math.atan2(b[1] - a[1], b[0] - a[0]);
      x2.beginPath(); for (const o of [0, 2.5, -2.5]) x2.lineTo(b[0] - Math.cos(d) * 13 + Math.cos(d + o) * 9, b[1] - Math.sin(d) * 13 + Math.sin(d + o) * 9); x2.fill();
    }
    const p = see(where(chosen, step.bodies)!);
    if (p) {
      if (chosen.kind !== "constellation") { x2.strokeStyle = K["sky-way"]; x2.lineWidth = 2.5; x2.beginPath(); x2.arc(p[0], p[1], (big ? 24 : 19) + (still ? 0 : Math.sin(now / 500) * 1.5), 0, Math.PI * 2); x2.stroke(); }
      const top = chosen.kind === "constellation" ? Math.min(...LINES[chosen.id]!.flat().map((v) => project(v, view)?.[1] ?? 1e4)) - 16 : p[1] - 32;
      label(text(chosen).name, p[0], Math.max(top, 74));
    }
  }

  // The space station goes its own way, so its path is fixed to the ground and not to the stars.
  if (scene.pass) {
    const P = scene.pass.path.filter((_, i, all) => i % 2 === 0 || i === all.length - 1).map((q) => project(over(q.az, q.alt), view)).filter((p): p is Point => p !== null);
    if (P.length > 1) {
      const a = P.at(-2)!, b = P.at(-1)!, d = Math.atan2(b[1] - a[1], b[0] - a[0]);
      x2.strokeStyle = x2.fillStyle = K["sky-way"]; x2.lineWidth = big ? 3.5 : 2.6; x2.lineCap = "round"; x2.setLineDash([1, 8]);
      x2.beginPath(); P.forEach((p) => x2.lineTo(p[0], p[1])); x2.stroke(); x2.setLineDash([]); dotAt(P[0]!, 5, K["sky-way"]);
      x2.beginPath(); for (const o of [0, 2.5, -2.5]) x2.lineTo(b[0] + Math.cos(d + o) * 12, b[1] + Math.sin(d + o) * 12); x2.fill();
      const { top } = scene.pass, m = project(over(top.az, top.alt), view);
      if (m) label(clock(top.t), m[0], m[1] - 14);
    }
  }

  const cover = step.cloud ?? 0;
  if (scene.clouds) for (let i = 0, n = Math.round((cover - 12) / 2.4); i < n; i++) {
    const az = (i * 137.5 + Math.sin(i * 3) * 20) % 360, p = ahead(az, 85) ? project(over(az, 12 + ((i * 29) % 52)), view) : null;
    if (!p) continue;
    const u = s * (0.075 + ((i * 7) % 5) * 0.014);
    x2.globalAlpha = 0.93; x2.fillStyle = K[i % 2 ? "cloud-1" : "cloud-2"]; x2.beginPath();
    for (const [dx, dy, r] of [[-1.5, 0.12, 0.44], [-0.75, -0.25, 0.64], [0.2, -0.45, 0.8], [1.1, -0.12, 0.6], [1.8, 0.15, 0.4]] as const) { x2.moveTo(p[0] + dx * u + r * u, p[1] + dy * u); x2.arc(p[0] + dx * u, p[1] + dy * u, r * u, 0, Math.PI * 2); }
    x2.roundRect(p[0] - 1.95 * u, p[1] - 0.1 * u, 4.2 * u, 0.68 * u, 0.34 * u); x2.fill(); x2.globalAlpha = 1;
  }

  const ridge = (h: (a: number) => number, c: string) => {
    x2.fillStyle = c; x2.beginPath();
    for (let a = -115; a <= 115; a += 2.5) { const p = project(over(look.az + a, h((look.az + a) * D)), view); if (p) x2.lineTo(p[0], p[1]); }
    x2.lineTo(W * 4, H * 4); x2.lineTo(-W * 3, H * 4); x2.fill();
  };
  const far = (a: number) => 3.2 + Math.sin(a * 3 + 1) * 1.6 + Math.sin(a * 7) * 0.8, mid = (a: number) => 0.6 + Math.sin(a * 2 + 4) * 1.3 + Math.sin(a * 5 + 1) * 0.7, near = (a: number) => -2.6 + Math.sin(a * 3 + 2) * 0.9;
  const spruce = (az: number, size: number, h: (a: number) => number, c: string) => {
    const p = ahead(az, 75) ? project(over(az, h(az * D) - 0.4), view) : null, q = p && project(over(az, h(az * D) + size), view);
    if (!p || !q) return;
    const tall = p[1] - q[1]; x2.fillStyle = c;
    for (let i = 0; i < 3; i++) { const y = p[1] - tall * (0.05 + i * 0.27), w = tall * (0.3 - i * 0.07); x2.beginPath(); x2.moveTo(p[0] - w, y); x2.lineTo(p[0] + w, y); x2.lineTo(p[0], y - tall * 0.44); x2.fill(); }
  };
  const HOUSE = 196;
  ridge(far, K["hill-far"]); for (let i = 0; i < 70; i++) spruce(i * 5.14 + Math.sin(i * 9) * 2.4, 2.2 + ((i * 7) % 5) * 0.45, far, K["hill-mid"]);
  ridge(mid, K["hill-mid"]); for (let i = 0; i < 46; i++) { const az = i * 7.8 + Math.sin(i * 5) * 3; if (Math.abs(az - HOUSE) > 5) spruce(az, 3.6 + ((i * 5) % 4) * 0.8, mid, K["hill-near"]); }
  const c = ahead(HOUSE, 80) ? project(over(HOUSE, mid(HOUSE * D) - 1), view) : null;
  if (c) {
    const u = s * 0.028;
    x2.fillStyle = K.house; x2.fillRect(c[0] - u, c[1] - u * 1.1, u * 2, u * 1.5);
    x2.fillStyle = K["hill-near"]; x2.beginPath(); x2.moveTo(c[0] - u * 1.25, c[1] - u * 1.1); x2.lineTo(c[0], c[1] - u * 2); x2.lineTo(c[0] + u * 1.25, c[1] - u * 1.1); x2.fill();
    x2.fillStyle = K.lamp; x2.fillRect(c[0] - u * 0.3, c[1] - u * 0.8, u * 0.6, u * 0.55);
  }
  ridge(near, K["hill-near"]);
  for (let i = 0; i < 8; i++) { const p = ahead(i * 45, 80) ? project(over(i * 45, -1.2), view) : null; if (p) label(wind(i * 45), p[0], Math.min(p[1] + 12, H - 54)); }
}
