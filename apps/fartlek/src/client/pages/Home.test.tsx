import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WeekFigure } from "./Home";
import type { HomeData } from "../types";

const week = (actualKm: number, targetKm: number | null, soFarKm: number | null) => ({ actualKm, targetKm, soFarKm }) as unknown as HomeData["week"];

describe("Idag's week figure", () => {
  it("reads done against the plan so far, with the whole week under it", () => {
    const html = renderToStaticMarkup(<WeekFigure week={week(13, 37, 14)} ringGoal={37} />);
    expect(html).toMatch(/>13</);
    expect(html).toMatch(/\/ 14 km/);
    expect(html).toMatch(/37 km/);
    expect(html).not.toMatch(/role="img"/);
  });

  it("marks a week more than 10 % behind what was due", () => {
    const html = renderToStaticMarkup(<WeekFigure week={week(6, 37, 14)} ringGoal={37} />);
    expect(html).toMatch(/role="img"/);
  });

  it("without a plan keeps the average as a plain reference", () => {
    const html = renderToStaticMarkup(<WeekFigure week={week(12, null, null)} ringGoal={30} />);
    expect(html).not.toMatch(/\/ /);
    expect(html).toMatch(/30 km/);
  });
});
