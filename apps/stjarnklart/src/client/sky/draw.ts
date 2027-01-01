import { moonFrom } from "@/shared/ephemeris";
import { type Item, ITEMS, isPlanet, itemOf, LINES, way, where } from "@/shared/items";
import type { Step } from "@/shared/night";
import type { Pass } from "@/shared/station";
import { apart, clamp, cross, D, dir, dot, norm, sum, turnTo, type Vec } from "@/shared/vec";
import { clock, text, wind } from "../format";
import { t } from "../i18n";
import { litBy, litStars, type Star } from "./stars";
import { type Palette, PLANET_COLOR } from "./palette";

/** Where one looks: bearing and height in degrees. */
export interface Look { az: number; alt: number; zoom: number }
export interface Scene {
  step: Step;
  found: ReadonlySet<string>;
  /** Chosen, and whether it may be pointed out: what has not been found is not given away on the map. */
  chosen: Item | null; shown: boolean;
  /** When something was lit just now (performance.now()), for the moment it lights up. */
  lit: { id: string; at: number } | null;
  /** A star that has been pressed. */ star: Star | null;
  lines: boolean;
  pass: Pass | null;
}
export type Point = [number, number];
export interface View { W: number; H: number; s: number; F: Vec; R: Vec; U: Vec }
export const LIGHT_MS = 2200;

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

/** What was pressed, among what may be pressed: only what is lit answers. A star with no name of its own answers for its constellation. */
export function pick(at: Point, view: View, scene: Scene): Item | Star | null {
  let best: { d: number; hit: Item | Star } | null = null;
  const near = (v: Vec, hit: Item | Star, k = 1, most = 30) => {
    const p = hidden(v, scene.step) ? null : project(v, view), d = p ? Math.hypot(p[0] - at[0], p[1] - at[1]) * k : 99;
    if (d < most && (!best || d < best.d)) best = { d, hit };
  };
  for (const s of litStars(scene.found)) {
    if (s.mag > 5) break;
    const by = litBy(s, scene.found)!;
    const own = s.item && scene.found.has(s.item) ? itemOf(s.item)! : s.name ? s : itemOf(by)!;
    near(s.v, own, 1 + Math.max(0, s.mag) * 0.14);
  }
  for (const x of ITEMS) if (scene.found.has(x.id) && x.kind !== "star" && x.kind !== "moment") near(where(x, scene.step.bodies)!, x, x.kind === "constellation" ? 0.8 : 0.6, 34);
  return (best as { hit: Item | Star } | null)?.hit ?? null;
}

/** A soft light, drawn once for each colour. */
const glows = new Map<string, HTMLCanvasElement>();
function glow(c: string): HTMLCanvasElement {
  let el = glows.get(c);
  if (el) return el;
  el = document.createElement("canvas"); el.width = el.height = 128;
  const x = el.getContext("2d")!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.1, 0.55], [0.25, 0.2], [0.5, 0.055], [1, 0]] as const) g.addColorStop(at, c + Math.round(a * 255).toString(16).padStart(2, "0"));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); glows.set(c, el);
  return el;
}
/** An even mist: no bright middle. */
const mists = new Map<string, HTMLCanvasElement>();
function mist(c: string): HTMLCanvasElement {
  let el = mists.get(c);
  if (el) return el;
  el = document.createElement("canvas"); el.width = el.height = 64;
  const x = el.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, c + Math.round(Math.cos((i / 16) * Math.PI) ** 2 * 255).toString(16).padStart(2, "0"));
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); mists.set(c, el);
  return el;
}
/** The Milky Way in puffs along its band: widest and brightest towards the middle (Sagittarius), split by dust from Swan to Eagle. */
const PUFFS = (() => {
  const P: Vec = [-0.8677, -0.1981, 0.456], C: Vec = [-0.0548, -0.8734, -0.4838], Q = cross(P, C), out: { v: Vec; size: number; a: number }[] = [];
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, bell = () => (r() + r() + r() + r() - 2) / 1.1;
  while (out.length < 3200) {
    const l = r() * 360, core = Math.exp(-(((l > 180 ? l - 360 : l) / 70) ** 2)), swan = Math.exp(-(((l - 78) / 18) ** 2)), away = (1 - Math.cos(l * D)) / 2;
    const b = bell() * (8 + core * 5), rift = l > 12 && l < 84 && Math.abs(b - 1.2 - Math.sin(l / 9) * 1.4) < 2.2;
    if (rift || r() > 0.4 + core * 0.5 + swan * 0.5) continue;
    const c = Math.cos(b * D), v = sum([C, c * Math.cos(l * D)], [Q, c * Math.sin(l * D)], [P, Math.sin(b * D)]), dust = out.length % 2 === 0;
    out.push(dust ? { v, size: 0, a: 0.16 + r() * 0.3 - away * 0.08 } : { v, size: 3 + r() * 5, a: (0.022 + r() * 0.02 + core * 0.02 + swan * 0.016) * (1 - away * 0.5) });
  }
  return out;
})();
/** Patches of mist: how wide (degrees), how flat, how bright. */
const PATCH: Record<string, [number, number, number]> = { M31: [2.6, 0.3, 0.5], M42: [0.9, 0.8, 0.55], Dbl: [1.2, 0.6, 0.3], M44: [1.5, 1, 0.16], M45: [1.7, 0.9, 0.22] };

export function drawSky(x2: CanvasRenderingContext2D, view: View, look: Look, scene: Scene, K: Palette, now: number, still: boolean) {
  const { W, H, s } = view, { step, found, chosen, shown } = scene, g = step.ground, big = W > 900, size = big ? 1.25 : 1;
  const see = (v: Vec) => (hidden(v, step) ? null : project(v, view));
  const inside = (p: Point | null, m = 20): p is Point => !!p && p[0] > -m && p[0] < W + m && p[1] > -m && p[1] < H + m;
  const ahead = (az: number, within: number) => Math.abs(turnTo(look.az, az)) < within;
  const over = (az: number, alt: number): Vec => { const c = Math.cos(alt * D); return sum([g.N, c * Math.cos(az * D)], [g.E, c * Math.sin(az * D)], [g.Z, Math.sin(alt * D)]); };
  const dotAt = (p: Point, r: number, c: string) => { x2.fillStyle = c; x2.beginPath(); x2.arc(p[0], p[1], r, 0, Math.PI * 2); x2.fill(); };
const words: { str: string; x: number; y: number; a: number; size: number; rank: number }[] = [];
  const label = (str: string, x: number, y: number, a = 1, rank = 0) => { words.push({ str, x, y, a, size: (a < 1 ? 13 : 15) + (big ? 2 : 0), rank }); };
  /** Last, so that nothing stands on them. Of two in the same place only the more important is written. */
  const write = () => {
    const taken: [number, number, number, number][] = [];
    x2.textAlign = "center"; x2.fillStyle = K["sky-text"];
    for (const o of words.sort((p, q) => p.rank - q.rank)) {
      x2.font = `600 ${o.size}px ${K.font}`;
      const w = x2.measureText(o.str).width / 2 + 5, box: [number, number, number, number] = [o.x - w, o.y - o.size, o.x + w, o.y + 5];
      if (o.y > H - 52 || o.y < 20) continue;
      if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box); x2.globalAlpha = o.a; x2.fillText(o.str, o.x, o.y);
    }
    x2.globalAlpha = 1;
  };
  /** Low down the air takes the faint ones first. */
  const air = (v: Vec) => clamp(dot(v, g.Z) * 5 + 0.25, 0, 1);
  const k = scene.lit && !still ? clamp((now - scene.lit.at) / LIGHT_MS, 0, 1) : 1, fresh = (id: string) => (scene.lit?.id === id ? k : 1);
  const litItem = k < 1 ? itemOf(scene.lit!.id)! : null, from = litItem && where(litItem, step.bodies);
  const px = s * D;

  x2.fillStyle = K.space; x2.fillRect(0, 0, W, H);

  if (found.has("MW")) {
    const puff = mist(K["star-1"]), b = fresh("MW");
    for (const q of PUFFS) {
      const p = see(q.v), r = q.size * px * 1.2;
      if (!inside(p, r)) continue;
      x2.globalAlpha = q.a * air(q.v) * b;
      if (!q.size) { x2.fillStyle = K["star-1"]; x2.fillRect(p[0], p[1], 0.9, 0.9); } else x2.drawImage(puff, p[0] - r, p[1] - r, r * 2, r * 2);
    }
  }
  for (const [id, [wide, flat, a]] of Object.entries(PATCH)) {
    const x = itemOf(id)!, p = found.has(id) ? see(x.v!) : null;
    if (!inside(p, 60)) continue;
    const r = Math.max(wide * px, 9);
    x2.save(); x2.translate(p[0], p[1]);
    if (id === "M31") { const q = project(norm(sum([x.v!, 1], [dir(12.5, 42.6), 0.02])), view); if (q) x2.rotate(Math.atan2(q[1] - p[1], q[0] - p[0])); }
    x2.scale(1, flat); x2.globalAlpha = a * fresh(id); x2.drawImage(id === "M31" || id === "M42" ? glow(K["star-1"]) : mist(K["star-1"]), -r, -r, r * 2, r * 2); x2.restore();
  }

  const faintest = 5.9 + Math.log2(look.zoom) * 1.2;
  for (const q of litStars(found)) {
    if (q.mag > faintest) break;
    const p = see(q.v);
    if (!inside(p, 8)) continue;
    // Just found: they come on from the middle and out.
    let on = 1;
    if (from && q.by.includes(litItem!.id) && !q.by.some((id) => id !== litItem!.id && found.has(id))) on = clamp((k * 46 - apart(q.v, from)) / 7, 0, 1);
    if (!on) continue;
    const c = K[`star-${q.tint}` as "star-0"], a = air(q.v) * on, flash = on < 1 ? 1 + Math.sin(on * Math.PI) : 1;
    if (q.mag < 3.2) { const r = (34 - q.mag * 7.4) * size * flash * Math.min(1.5, look.zoom ** 0.4); x2.globalAlpha = a * clamp(1 - q.mag * 0.12, 0.45, 1); x2.drawImage(glow(c), p[0] - r, p[1] - r, r * 2, r * 2); }
    x2.globalAlpha = a * clamp(1.3 - q.mag * 0.135, 0.42, 1);
    const r = Math.max(0.62, 2.75 - q.mag * 0.4) * Math.min(1.5, look.zoom ** 0.35) * size * flash;
    if (r < 0.8) { x2.fillStyle = c; x2.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); } else dotAt(p, r, q.mag < 1.6 ? K["sky-line"] : c);
  }
  x2.globalAlpha = 1;

  for (const x of ITEMS) {
    if (x.kind !== "constellation") continue;
    const on = found.has(x.id), marked = chosen === x && shown, mine = chosen === x;
    if ((!on || (!scene.lines && !mine && fresh(x.id) === 1)) && !marked) continue;
    const ls = LINES[x.id]!, all = ls.flat();
    if (all.every((v) => hidden(v, step))) continue;
    const P = all.map((v) => project(v, view));
    if (!P.every((p): p is Point => p !== null)) continue;
    const f0 = clamp(fresh(x.id) * 2 - 0.7, 0, 1);
    x2.strokeStyle = on ? K["sky-line"] : K["sky-way"]; x2.globalAlpha = on ? (mine ? 0.55 : 0.17) : 0.9; x2.lineWidth = on ? size : 1.6; x2.lineCap = "round"; x2.setLineDash(on ? [] : [3, 5]);
    let left = ls.reduce((n, l) => n + l.length - 1, 0) * f0, at = 0;
    x2.beginPath();
    for (const l of ls) {
      for (let j = 1; j < l.length; j++) {
        const a = P[at + j - 1]!, b = P[at + j]!, f = clamp(left--, 0, 1), d = Math.hypot(b[0] - a[0], b[1] - a[1]), gap = Math.min(0.4, 6 / (d || 1));
        if (f) { x2.moveTo(a[0] + (b[0] - a[0]) * gap, a[1] + (b[1] - a[1]) * gap); const e = Math.max(gap, f * (1 - gap)); x2.lineTo(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e); }
      }
      at += l.length;
    }
    x2.stroke(); x2.setLineDash([]); x2.globalAlpha = 1;
    if (on && !mine && f0 === 1) { const mid = see(where(x, step.bodies)!); if (mid) label(text(x).name, mid[0], Math.max(...P.map((p) => p[1])) + 20, 0.5, 3); }
  }

  for (const x of ITEMS) {
    if (x.kind === "constellation" || x.kind === "moment" || x.id === "MW") continue;
    const on = found.has(x.id);
    if (!on && !(chosen === x && shown)) continue;
    const p = see(where(x, step.bodies)!);
    if (!inside(p)) continue;
    if (isPlanet(x.id)) {
      const c = K[PLANET_COLOR[x.id]], r = ({ Venus: 30, Jupiter: 26, Mars: 20, Saturnus: 18, Merkurius: 15 }[x.id]) * size * (1 + Math.sin(fresh(x.id) * Math.PI));
      x2.drawImage(glow(c), p[0] - r, p[1] - r, r * 2, r * 2); dotAt(p, (x.id === "Venus" || x.id === "Jupiter" ? 2.9 : 2.1) * size, c);
    }
    if (on && chosen !== x && scene.lines) label(text(x).name, p[0], p[1] + (x.kind === "star" || isPlanet(x.id) ? 20 : 26) * size, 0.62, x.kind === "star" || isPlanet(x.id) ? 1 : 2);
  }

  // The moon is never something to find; it is there to steer by.
  const mv = moonFrom(step.bodies, g), mp = see(mv);
  if (mp) {
    const r = 11 * size, sun = step.bodies.sun, away = dot(sun, mv), l = step.bodies.moonLit, halo = r * (3 + l * 3);
    x2.globalAlpha = 0.5 * l; x2.drawImage(glow(K["star-2"]), mp[0] - halo, mp[1] - halo, halo * 2, halo * 2); x2.globalAlpha = 1;
    x2.save(); x2.translate(mp[0], mp[1]); x2.rotate(Math.atan2(-(dot(sun, view.U) - dot(mv, view.U) * away), dot(sun, view.R) - dot(mv, view.R) * away));
    x2.globalAlpha = 0.35; dotAt([0, 0], r, K["moon-dark"]); x2.globalAlpha = 1;
    x2.fillStyle = K.moon; x2.beginPath(); x2.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); x2.ellipse(0, 0, r * Math.abs(1 - 2 * l), r, 0, Math.PI / 2, -Math.PI / 2, l < 0.5); x2.fill(); x2.restore();
    label(t("moon"), mp[0], mp[1] + r + 17, 0.62);
  }

  if (chosen && chosen.kind !== "moment" && (shown || found.has(chosen.id))) {
    const P = found.has(chosen.id) ? [] : way(chosen).map(see);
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
  if (scene.star) {
    const p = see(scene.star.v);
    if (p) { x2.strokeStyle = K["sky-way"]; x2.lineWidth = 2; x2.beginPath(); x2.arc(p[0], p[1], 17 * size + (still ? 0 : Math.sin(now / 500) * 1.5), 0, Math.PI * 2); x2.stroke(); }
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

  const ridge = (h: (a: number) => number, c: string) => {
    x2.fillStyle = c; x2.beginPath();
    for (let a = -115; a <= 115; a += 2.5) { const p = project(over(look.az + a, h((look.az + a) * D)), view); if (p) x2.lineTo(p[0], p[1]); }
    x2.lineTo(W * 4, H * 4); x2.lineTo(-W * 3, H * 4); x2.fill();
  };
  const mid = (a: number) => 0.6 + Math.sin(a * 2 + 4) * 1.3 + Math.sin(a * 5 + 1) * 0.7;
  const spruce = (az: number, size: number, h: (a: number) => number, c: string) => {
    const p = ahead(az, 75) ? project(over(az, h(az * D) - 0.4), view) : null, q = p && project(over(az, h(az * D) + size), view);
    if (!p || !q) return;
    const tall = p[1] - q[1]; x2.fillStyle = c;
    for (let i = 0; i < 3; i++) { const y = p[1] - tall * (0.05 + i * 0.27), w = tall * (0.3 - i * 0.07); x2.beginPath(); x2.moveTo(p[0] - w, y); x2.lineTo(p[0] + w, y); x2.lineTo(p[0], y - tall * 0.44); x2.fill(); }
  };
  for (let i = 0; i < 90; i++) { const az = i * 4 + Math.sin(i * 5) * 1.6; spruce(az, 2.2 + ((i * 5) % 4) * 0.8, mid, K["hill-near"]); }
  ridge(mid, K["hill-near"]);
  for (let i = 0; i < 8; i++) { const p = ahead(i * 45, 80) ? project(over(i * 45, -1.2), view) : null; if (p) label(wind(i * 45), p[0], Math.min(p[1] + 12, H - 54), 0.8); }
  write();
}
