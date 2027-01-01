import type { Bodies, Ground } from "@/shared/ephemeris";
import { type Item, ITEMS, LINES, offBy, reach, way, where } from "@/shared/items";
import { cross, D, dot, norm, sum, type Vec } from "@/shared/vec";
import { wind } from "../format";
import type { Aim } from "./compass";

export const RED = { bright: "#ff4a35", mid: "#8a2214", ring: "#6b170c", ground: "#5a1208", text: "#e03f2c" };
/** East, north and up, as the compass says it, among the stars. */
export const amongStars = (v: Vec, g: Ground): Vec => sum([g.E, v[0]], [g.N, v[1]], [g.Z, v[2]]);

export interface AimScene { item: Item; aim: Aim; ground: Ground; bodies: Bodies; found: ReadonlySet<string>; hint: number; tuned: boolean; /** 0 to 1. */ held: number; stage: "hunt" | "tuning" | "won"; /** Since it was won, in ms. */ since: number; still: boolean }
export const inside = (s: Pick<AimScene, "item" | "aim" | "ground" | "bodies" | "tuned">) => s.aim.forward[2] > 0 && offBy(s.item, amongStars(s.aim.forward, s.ground), s.bodies) < reach(s.item, s.tuned);

/** An empty black screen with a ring as large as what is looked for. Only what has been found before is there to steer by. */
export function drawAim(x2: CanvasRenderingContext2D, W: number, H: number, s: AimScene) {
  const { item, ground: g } = s;
  x2.fillStyle = "#000"; x2.fillRect(0, 0, W, H);
  const F = amongStars(s.aim.forward, g), R = norm(cross(F, amongStars(s.aim.up, g))), U = cross(R, F);
  // The field of view is always the same: a ring of 16 degrees fills the width.
  const k0 = (Math.min(W, H) * 0.43) / (2 * Math.tan(8 * D)), ring = 2 * k0 * Math.tan(((s.stage === "tuning" ? 6.5 : reach(item, s.tuned)) * D) / 2), cx = W / 2, cy = H / 2;
  const at = (v: Vec): [number, number] | null => { const f = dot(v, F); if (f < 0.2) return null; const k = (2 * k0) / (1 + f); return [cx + dot(v, R) * k, cy - dot(v, U) * k]; };
  const line = (l: Vec[], c: string, w: number) => { x2.strokeStyle = c; x2.lineWidth = w; x2.beginPath(); let pen = false; for (const v of l) { const p = at(v); if (!p) { pen = false; continue; } if (pen) x2.lineTo(p[0], p[1]); else x2.moveTo(p[0], p[1]); pen = true; } x2.stroke(); };
  const disc = (v: Vec, r: number, c: string) => { const p = at(v); if (!p) return; x2.fillStyle = c; x2.beginPath(); x2.arc(p[0], p[1], r, 0, Math.PI * 2); x2.fill(); };
  const flat = (a: number, up = 0): Vec => sum([g.N, Math.cos(a)], [g.E, Math.sin(a)], [g.Z, up]);
  x2.lineCap = x2.lineJoin = "round";
  const az = Math.atan2(dot(F, g.E), dot(F, g.N));
  line(Array.from({ length: 61 }, (_, i) => flat(az + (i - 30) * 0.05)), RED.ground, 2);
  if (s.hint > 0) { x2.font = "600 16px system-ui, sans-serif"; x2.textAlign = "center"; x2.fillStyle = RED.text; for (let i = 0; i < 8; i++) { const p = at(flat(i * 45 * D, -0.04)); if (p) x2.fillText(wind(i * 45), p[0], p[1]); } }

  for (const y of ITEMS) {
    const won = y === item && s.stage === "won";
    if (y.kind === "moment" || (!s.found.has(y.id) && !won)) continue;
    if (y.kind === "constellation") LINES[y.id]!.forEach((l) => line(l, won ? RED.bright : RED.mid, won ? 3 : 1.6));
    else disc(where(y, s.bodies)!, won ? 9 : 4, won ? RED.bright : RED.mid);
  }
  if (s.stage === "hunt" && s.hint > 2) {
    x2.setLineDash([1, 9]); line(way(item), RED.bright, 3); x2.setLineDash([]);
    if (item.id !== "MW" && !inside(s)) {
      const v = where(item, s.bodies)!, a = Math.atan2(-dot(v, U), dot(v, R)), r = ring + 26;
      x2.fillStyle = RED.bright; x2.beginPath(); for (const [o, l] of [[0, 15], [2.5, 13], [-2.5, 13]] as const) x2.lineTo(cx + Math.cos(a) * r + Math.cos(a + o) * l, cy + Math.sin(a) * r + Math.sin(a + o) * l); x2.fill();
    }
  }
  const circle = (r: number, c: string, w: number, part = 1) => { x2.strokeStyle = c; x2.lineWidth = w; x2.beginPath(); x2.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part); x2.stroke(); };
  circle(ring, RED.ring, 3);
  if (s.stage === "tuning") { x2.fillStyle = RED.bright; x2.beginPath(); x2.arc(cx, cy, 3, 0, Math.PI * 2); x2.fill(); }
  else if (s.stage === "won") {
    circle(ring, RED.bright, 7);
    // Three rings going out: an iPhone can't buzz, so this has to be felt by the eyes, without lighting up the face.
    if (!s.still) for (let i = 0; i < 3; i++) { const t = (s.since - i * 350) / 1400; if (t > 0 && t < 1) { x2.globalAlpha = (1 - t) * 0.9; circle(ring * (1 + t * 0.9), RED.bright, 5); x2.globalAlpha = 1; } }
  } else if (s.held > 0) circle(ring, RED.bright, 7, s.held);
}
