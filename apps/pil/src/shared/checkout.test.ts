import { describe, expect, it } from "vitest";
import { BOGEY_3DART, isFinishable, suggestCheckout } from "./checkout";
import { type Dart, dartLabel, dartScore, isDouble, isTreble, parseDart } from "./dart";

type Out = "single" | "double" | "master";
const OUTS: Out[] = ["single", "double", "master"];

function assertValidRoute(route: Dart[] | null, remaining: number, out: Out): void {
  expect(route).not.toBeNull();
  const r = route as Dart[];
  expect(r.length).toBeGreaterThanOrEqual(1);
  expect(r.length).toBeLessThanOrEqual(3);
  let left = remaining;
  r.forEach((d, i) => {
    left -= dartScore(d);
    if (i < r.length - 1) expect(left).toBeGreaterThanOrEqual(out === "single" ? 1 : 2);
  });
  expect(left).toBe(0);
  const last = r[r.length - 1];
  expect(out === "single" || isDouble(last) || (out === "master" && isTreble(last))).toBe(true);
}

const labels = (r: Dart[] | null) => r?.map(dartLabel).join(" ") ?? null;

describe("suggestCheckout", () => {
  it("gives the classic routes", () => {
    expect(labels(suggestCheckout(170, 3, "double"))).toBe("T20 T20 Bull");
    expect(labels(suggestCheckout(167, 3, "double"))).toBe("T20 T19 Bull");
    expect(labels(suggestCheckout(164, 3, "double"))).toBe("T20 T18 Bull");
    expect(labels(suggestCheckout(161, 3, "double"))).toBe("T20 T17 Bull");
    expect(labels(suggestCheckout(160, 3, "double"))).toBe("T20 T20 D20");
    expect(labels(suggestCheckout(100, 2, "double"))).toBe("T20 D20");
    expect(labels(suggestCheckout(40, 1, "double"))).toBe("D20");
    expect(labels(suggestCheckout(32, 1, "double"))).toBe("D16");
    expect(labels(suggestCheckout(50, 1, "double"))).toBe("Bull");
    expect(labels(suggestCheckout(2, 1, "double"))).toBe("D1");
    expect(suggestCheckout(3, 2, "double")).toEqual([parseDart("1"), parseDart("D1")]);
  });

  it("follows common chart routes", () => {
    const chart: [number, string][] = [
      [141, "T20 T19 D12"], [121, "T20 T15 D8"], [101, "T17 Bull"], [99, "T19 10 D16"], [98, "T20 D19"],
      [97, "T19 D20"], [96, "T20 D18"], [82, "T14 D20"], [81, "T19 D12"], [80, "T20 D10"], [70, "T18 D8"],
      [61, "T15 D8"], [60, "20 D20"], [36, "D18"], [24, "D12"], [16, "D8"], [8, "D4"],
      [37, "5 D16"], [35, "3 D16"], [33, "1 D16"], [31, "11 D10"],
    ];
    for (const [n, route] of chart) expect(labels(suggestCheckout(n, 3, "double"))).toBe(route);
    expect(labels(suggestCheckout(50, 3, "double"))).toBe("Bull");
  });

  it("returns null when impossible", () => {
    expect(suggestCheckout(1, 3, "double")).toBeNull();
    expect(suggestCheckout(3, 1, "double")).toBeNull();
    expect(suggestCheckout(99, 2, "double")).toBeNull();
    for (const out of OUTS) for (const n of [181, 200, 0, -5]) expect(suggestCheckout(n, 3, out)).toBeNull();
  });

  it("respects the out rule", () => {
    expect(labels(suggestCheckout(60, 1, "single"))).toBe("T20");
    expect(suggestCheckout(60, 1, "double")).toBeNull();
    expect(labels(suggestCheckout(60, 1, "master"))).toBe("T20");
    expect(labels(suggestCheckout(57, 1, "master"))).toBe("T19");
    expect(labels(suggestCheckout(20, 1, "single"))).toBe("20");
    expect(suggestCheckout(1, 1, "single")).toEqual([parseDart("1")]);
  });

  it("finishes single out on plain singles, not doubles", () => {
    expect(labels(suggestCheckout(37, 3, "single"))).toBe("17 20");
    expect(labels(suggestCheckout(61, 3, "single"))).toBe("T20 1");
    expect(labels(suggestCheckout(6, 3, "single"))).toBe("6");
    expect(labels(suggestCheckout(37, 3, "double"))).toBe("5 D16");
  });

  it("finds a valid three-dart route for 99", () => {
    const route = suggestCheckout(99, 3, "double");
    assertValidRoute(route, 99, "double");
    expect(route).toHaveLength(3);
  });

  it("does not hand out shared mutable routes", () => {
    suggestCheckout(40, 1, "double")![0].segment = 1;
    expect(labels(suggestCheckout(40, 1, "double"))).toBe("D20");
  });

  it("returns only valid routes and isFinishable matches brute force", () => {
    const all: Dart[] = [parseDart("Bull"), parseDart("25")];
    for (let s = 1; s <= 20; s++) all.push(parseDart(`${s}`), parseDart(`D${s}`), parseDart(`T${s}`));
    for (const out of OUTS) {
      const floor = out === "single" ? 1 : 2;
      const legal = (d: Dart) => out === "single" || isDouble(d) || (out === "master" && isTreble(d));
      const reach: Set<number>[] = [new Set(), new Set(), new Set(), new Set()]; // reach[n]: finishable with <= n darts
      for (let n = 1; n <= 3; n++) {
        for (let r = 1; r <= 180; r++) {
          const ok = all.some((d) => {
            const left = r - dartScore(d);
            return left === 0 ? legal(d) : n > 1 && left >= floor && reach[n - 1].has(left);
          });
          if (ok) reach[n].add(r);
        }
      }
      for (let r = 2; r <= 170; r++) {
        for (const n of [1, 2, 3] as const) {
          const route = suggestCheckout(r, n, out);
          if (route) assertValidRoute(route, r, out);
          expect(isFinishable(r, n, out)).toBe(reach[n].has(r));
        }
      }
    }
  });
});

describe("BOGEY_3DART", () => {
  it("lists the known bogey numbers", () => {
    expect(BOGEY_3DART).toEqual([159, 162, 163, 165, 166, 168, 169]);
  });
});
