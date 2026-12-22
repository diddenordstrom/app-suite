import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { sportSession, workoutName, workoutText } from "./bits";
import { PageTitle } from "./pagetitle";
import { SportIcon } from "./sport";
import { TypeIcon, workoutIconKey } from "./typeicon";
import * as common from "./i18n/tri-common";
import { EFFORTS, TRI_SPORTS, type Workout } from "@/shared/types";

const css = ["../../../../packages/ui/src/skymning.css", "./ui/tokens.css"].map((p) => readFileSync(new URL(p, import.meta.url), "utf8")).join("\n");
/** A token's colour in one mode, through `var()`, `light-dark()` and `color-mix(in srgb, …)`. The last definition wins, as in the cascade. */
function colour(value: string, dark: boolean): number[] {
  const v = value.trim();
  if (v.startsWith("#")) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
  const inner = v.slice(v.indexOf("(") + 1, v.lastIndexOf(")"));
  if (v.startsWith("var(")) return colour([...css.matchAll(new RegExp(`^\\s*${inner.trim()}:\\s*([^;]+);`, "gm"))].at(-1)![1], dark);
  const args = inner.split(/,(?![^(]*\))/);
  if (v.startsWith("light-dark(")) return colour(args[dark ? 1 : 0], dark);
  const m = args[1].match(/^(.*)\s(\d+)%$/)!, p = Number(m[2]) / 100, a = colour(m[1], dark), b = colour(args[2], dark);
  return a.map((x, i) => x * p + b[i] * (1 - p));
}
const lum = (c: number[]) => c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string, dark: boolean) => { const [x, y] = [a, b].map((v) => lum(colour(`var(${v})`, dark))).sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe.each([["light", false], ["dark", true]] as const)("the sports' colours, %s", (_, dark) => {
  it.each(["run", "bike", "swim", "gym"])("%s reads on every surface it stands on", (s) => {
    for (const bg of ["--card", "--background", "--muted", `--sport-${s}-soft`]) {
      expect(contrast(`--sport-${s}`, bg, dark), `line on ${bg}`).toBeGreaterThanOrEqual(3);
      expect(contrast(`--sport-${s}-foreground`, bg, dark), `text on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    // What is planned holds the plain text too (minutes in the week grid).
    expect(contrast("--foreground", `--sport-${s}-soft`, dark)).toBeGreaterThanOrEqual(4.5);
  });
});

const w = (o: Partial<Workout>) => ({ type: "cross", zone2: false, sport: null, distanceKm: null, durationMin: null, ...o }) as Workout;
const km = (x: number) => `${x} km`;
const text = (o: Partial<Workout>) => workoutText(w(o), km).replace(/\u00a0/g, " ");

describe("a planned ride or swim", () => {
  it("is named by sport and effort, with the sport's own amount", () => {
    expect(text({ sport: "swim", effort: "easy", distanceKm: 1.8, durationMin: 45 })).toBe("Sim lugnt · 1 800 m");
    expect(text({ sport: "swim", effort: "threshold", durationMin: 45 })).toBe("Sim tröskel · 45 min");
    expect(text({ sport: "bike", effort: "threshold", durationMin: 75, distanceKm: 40 })).toBe("Cykel tröskel · 75 min");
    expect(text({ sport: "bike", effort: "long", durationMin: 180 })).toBe("Cykel långpass · 3 h");
    expect(text({ sport: "bike", effort: "intervals", distanceKm: 40 })).toBe("Cykel intervaller · 40 km");
    expect(text({ sport: "bike", effort: "easy" })).toBe("Cykel lugnt");
    expect(common.en).toMatchObject({ "tri.session.bike.threshold": "Bike threshold", "tri.session.swim.easy": "Easy swim" });
    for (const s of TRI_SPORTS) for (const effort of EFFORTS) expect(workoutName(w({ sport: s, effort }))).not.toMatch(/^tri\./);
  });

  it("without an effort looks as it always did, in cross-training's grey", () => {
    expect(text({ sport: "bike", distanceKm: 40, durationMin: 75 })).toBe("Cykling · 40 km · 1h15");
    expect(text({ sport: "swim", distanceKm: 1.8 })).toBe("Simning · 1.8 km");
    expect(workoutIconKey(w({ sport: "bike" }))).toBe("bike");
    expect(renderToStaticMarkup(<TypeIcon icon={workoutIconKey(w({ sport: "swim" }))} />)).toContain("var(--type-other)");
    // An effort on something else (a run, rowing) means nothing.
    expect([sportSession(w({ type: "easy", effort: "long" })), sportSession(w({ sport: "row", effort: "long" }))]).toEqual([null, null]);
  });

  it("has the sport's icon and colour", () => {
    expect(renderToStaticMarkup(<TypeIcon icon={workoutIconKey(w({ sport: "bike", effort: "easy" }))} />)).toContain("var(--sport-bike)");
    expect(renderToStaticMarkup(<TypeIcon icon={workoutIconKey(w({ sport: "swim", effort: "easy" }))} />)).toContain("var(--sport-swim)");
    expect(renderToStaticMarkup(<SportIcon sport="run" />)).toContain("var(--sport-run)");
    expect(workoutIconKey(w({ type: "long" }))).toBe("long");
  });
});

describe("a page's title", () => {
  it("has an arrow that says where it leads, or none", () => {
    const html = renderToStaticMarkup(<MemoryRouter><PageTitle back={{ to: "/settings", label: "Inställningar" }} title="Bike" /></MemoryRouter>);
    expect(html).toMatch(/<a[^>]*aria-label="Tillbaka till Inställningar"/);
    expect(html).toMatch(/href="\/settings"/);
    expect(html).toContain("size-11"); // 44 px
    expect(renderToStaticMarkup(<PageTitle title="Bike" />)).not.toContain("<a");
  });
});
