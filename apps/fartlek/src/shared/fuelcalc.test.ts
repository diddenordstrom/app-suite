import { describe, expect, it } from "vitest";
import { fuelPlan, stationKms, type FuelInput } from "./fuelcalc";

const base: FuelInput = {
  km: 42.195, totalS: 3 * 3600, gPerH: 60,
  pre: { g: 20, minBefore: 15 },
  course: { firstKm: 5, everyKm: 5, g: 10 },
  carry: { kind: "gel", gelG: 30 },
};

describe("fuelPlan", () => {
  it("takes the gel before the start and the stations off what is carried", () => {
    const p = fuelPlan(base);
    expect(p.totalG).toBe(180);
    expect(p.preG).toBe(20);
    expect(p.courseG).toBe(80);
    expect(p.needG).toBe(80);
  });

  it("rounds gels up", () => {
    const p = fuelPlan(base);
    expect(p.gels).toBe(3);
    expect(p.carriedG).toBe(90);
    expect(p.items.filter((i) => i.kind === "gel")).toHaveLength(3);
  });

  it("moves a gel near a station to just before it", () => {
    const p = fuelPlan(base);
    const gels = p.items.filter((i) => i.kind === "gel");
    expect(gels.some((g) => g.beforeStation)).toBe(true);
    const pace = base.totalS / base.km;
    for (const g of gels.filter((x) => x.beforeStation)) {
      const station = stationKms(base.km, base.course).find((d) => Math.abs(d * pace - 60 - g.atS) < 1e-6);
      expect(station).toBeDefined();
    }
  });

  it("starts with the gel before the start and keeps the last intake 15 minutes before the finish", () => {
    const p = fuelPlan({ ...base, course: null });
    expect(p.items[0]).toMatchObject({ kind: "pre", atS: -900, g: 20 });
    const gels = p.items.filter((i) => i.kind === "gel");
    expect(gels.at(-1)!.atS).toBeLessThanOrEqual(base.totalS - 900);
    expect(gels[0].atS).toBeGreaterThanOrEqual(900);
  });

  it("splits flasks into sips and says when they hold too little", () => {
    const p = fuelPlan({ ...base, pre: null, course: null, carry: { kind: "flask", count: 2, flaskG: 50, everyMin: 15 } });
    expect(p.needG).toBe(180);
    expect(p.carriedG).toBe(100);
    expect(p.shortG).toBe(80);
    const sips = p.items.filter((i) => i.kind === "flask");
    expect(sips.reduce((s, i) => s + i.g, 0)).toBeCloseTo(100, 6);
    expect(sips[0].n).toBe(1);
    expect(sips.at(-1)!.n).toBe(2);
  });

  it("gives grams per intake for a mix without a packet size", () => {
    const p = fuelPlan({ ...base, carry: { kind: "mix", everyMin: 20 } });
    const mix = p.items.filter((i) => i.kind === "mix");
    expect(mix.reduce((s, i) => s + i.g, 0)).toBeCloseTo(p.needG, 6);
  });
});
