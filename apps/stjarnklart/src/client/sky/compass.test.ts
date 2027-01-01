import { describe, expect, it } from "vitest";
import { D } from "@/shared/vec";
import { bearing, createCompass, pointing } from "./compass";

/** Held upright with the back towards this height and true bearing, by a phone whose compass is `wrong` degrees off. */
const hold = (alt: number, az: number, { wrong = 0, from = null as number | null } = {}) => {
  const magnetic = az - 7.5 + wrong;
  return from === null ? { type: "deviceorientationabsolute", alpha: (720 - magnetic) % 360, beta: 90 + alt, gamma: 0, absolute: true }
    : { type: "deviceorientation", alpha: (720 - magnetic + from) % 360, beta: 90 + alt, gamma: 0, absolute: false, webkitCompassHeading: (magnetic + 360) % 360, webkitCompassAccuracy: 10 };
};
const height = (c: ReturnType<typeof createCompass>) => Math.asin(c.aim()!.forward[2]) / D;
const many = (c: ReturnType<typeof createCompass>, e: Parameters<typeof c.feel>[0]) => { for (let i = 0; i < 40; i++) c.feel(e); };

describe("the compass", () => {
  it("points out of the back of the phone", () => {
    const flat = pointing(0, 0, 0).forward, north = pointing(0, 90, 0).forward, up = pointing(0, 180, 0).forward;
    for (const [got, want] of [[flat, [0, 0, -1]], [north, [0, 1, 0]], [up, [0, 0, 1]]] as const) got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 6));
  });
  it("knows where an Android phone points at once", () => {
    const c = createCompass(7.5); many(c, hold(30, 116));
    expect(c.knows()).toBe(true);
    expect(bearing(c.aim()!.forward)).toBeCloseTo(116, 3);
    expect(height(c)).toBeCloseTo(30, 3);
  });
  it("knows where an iPhone points once it has lain flat", () => {
    const c = createCompass(7.5); many(c, hold(30, 116, { from: 77 }));
    expect(c.knows()).toBe(false);
    many(c, hold(-88, 20, { from: 77 })); expect(c.knows()).toBe(true);
    many(c, hold(30, 116, { from: 77 }));
    expect(bearing(c.aim()!.forward)).toBeCloseTo(116, 2);
  });
  it("is put right by something known, and keeps it", () => {
    const c = createCompass(7.5); many(c, hold(59, 0, { wrong: 12 })); c.set(0);
    many(c, hold(30, 116, { wrong: 12 }));
    expect(bearing(c.aim()!.forward)).toBeCloseTo(116, 2);
    const next = createCompass(7.5); next.start(c.fix()); many(next, hold(10, 200, { wrong: 12 }));
    expect(bearing(next.aim()!.forward)).toBeCloseTo(-160, 2);
  });
});
