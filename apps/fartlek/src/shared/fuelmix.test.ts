import { describe, expect, it } from "vitest";
import { msk, saltTsk, sodiumPlan, sugars, sweatMlPerKgH, waterMl } from "./fuelmix";

describe("sweat and sodium", () => {
  it("steps sweat per kg with the temperature", () => {
    expect([5, 12, 17, 22, 30].map(sweatMlPerKgH)).toEqual([10, 12, 13, 16, 19]);
    expect(sweatMlPerKgH(10)).toBe(12);
    expect(sweatMlPerKgH(15)).toBe(13);
    expect(sweatMlPerKgH(20)).toBe(16);
    expect(sweatMlPerKgH(25)).toBe(19);
  });

  it("writes the chain out: weight x sweat, sodium, half, minus the stations", () => {
    const p = sodiumPlan({ kg: 72, tempC: 16, level: "normal", hours: 3, cups: 10 });
    expect(p).toMatchObject({ mlPerKgH: 13, sweatL: 0.9, concMgL: 900, lossH: 810, targetH: 400, total: 1200, courseMg: 500, mixMg: 700, saltG: 1.8 });
  });

  it("gives nothing with Utan and does not count the stations then", () => {
    const p = sodiumPlan({ kg: 72, tempC: 16, level: "none", hours: 3, cups: 10 });
    expect(p).toMatchObject({ lossH: 0, targetH: 0, total: 0, courseMg: 0, mixMg: 0, saltG: 0 });
  });

  it("never goes below zero when the stations cover it", () => {
    const p = sodiumPlan({ kg: 60, tempC: 5, level: "less", hours: 1, cups: 20 });
    expect(p.courseMg).toBe(1000);
    expect(p.mixMg).toBe(0);
  });

  it("rounds the target to 50 and scales with the race time", () => {
    const p = sodiumPlan({ kg: 70, tempC: 15, level: "more", hours: 4.5, cups: 0 });
    expect(p.targetH % 50).toBe(0);
    expect(p.total).toBe(Math.round((p.targetH * 4.5) / 10) * 10);
  });
});

describe("recipe", () => {
  it("splits carbs 1 : 0.8 by default, and 1 : 1 or 2 : 1 at the ends", () => {
    expect(sugars(60, "mf", 0.8).map((i) => i.g)).toEqual([33, 27]);
    expect(sugars(60, "mf", 1).map((i) => i.g)).toEqual([30, 30]);
    expect(sugars(60, "mf", 0.5).map((i) => i.g)).toEqual([40, 20]);
    for (const c of [45, 61, 100]) expect(sugars(c, "mf", 0.8).reduce((a, i) => a + i.g, 0)).toBe(c);
  });

  it("uses table sugar as it is", () => {
    expect(sugars(60, "sugar", 0.8)).toEqual([{ id: "sugar", g: 60, msk: 4.5 }]);
  });

  it("measures in half tablespoons and quarter teaspoons", () => {
    expect(msk(33, 7)).toBe(4.5);
    expect(msk(27, 12)).toBe(2.5);
    expect(msk(1, 12)).toBe(0.5);
    expect(msk(0, 12)).toBe(0);
    expect(saltTsk(0)).toBeNull();
    expect(saltTsk(1.5)).toBe(0.25);
    expect(saltTsk(3)).toBe(0.5);
    expect(saltTsk(4.5)).toBe(0.75);
  });

  it("takes 1 ml of water per gram for a gel and a 500 ml flask for a drink", () => {
    expect(waterMl(60, "gel")).toBe(60);
    expect(waterMl(60, "drink")).toBe(500);
  });
});
