import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import * as dict from "./i18n/tri-settings";
import { toggleDay, WeekDaysEditor, weekOrder, withRole, type WeekDays } from "./weekdays";
import { weekSentence } from "./weekgrid";
import { bare100, paceColumn, risingColumn, ZonesCard } from "./sportzones";
import { thresholdLine } from "./sportthreshold";

const order = weekOrder("monday");
const week: WeekDays = {
  runDays: [0, 3, 4, 6], longRunDay: 0, qualityDay: null, gymDays: [1], gymMin: 45, doubles: "off",
  crossDays: [{ day: 1, min: 45, sport: "swim" }, { day: 4, min: 60, sport: "bike" }, { day: 4, min: 30, sport: "swim" }, { day: 5, min: 40 }],
};
const tagged = week.crossDays.filter((c) => c.sport);

describe("Din vecka with bike and swim days", () => {
  it("carries every sport's day through an edit, several on a day", () => {
    const edits = [withRole(week, 2, "run", order)!, withRole(week, 4, "rest", order)!, withRole(week, 5, "rest", order)!, withRole(week, 4, "cross", order)!, toggleDay(week, 1, "gym", order)!];
    for (const v of edits) expect(v.crossDays.filter((c) => c.sport)).toEqual(tagged);
    expect(edits[2].crossDays).toEqual(tagged);
    expect(edits[3].crossDays.filter((c) => c.day === 4)).toEqual([...tagged.slice(1), { day: 4, min: 45 }]);
    expect(edits[0].crossDays).toContainEqual({ day: 5, min: 40 });
  });

  it("lets a run share a day with them, as they give the day no role", () => {
    expect(toggleDay({ ...week, runDays: [0, 3, 6] }, 4, "run", order)!.runDays).toContain(4);
  });

  it("shows a runner none of them, only the plain other-sport day", () => {
    const html = renderToStaticMarkup(<WeekDaysEditor value={week} onChange={() => {}} weekStart="monday" />);
    expect(html).toContain("Fre 40\u00a0min");
    expect(html).not.toMatch(/Tor 60|Cykel|Sim/);
  });

  it("says what the week holds beside running", () => {
    expect(weekSentence(week, ["bike", "swim"], order).replace(/\u00a0/g, " ")).toBe("3:40 h utöver löpningen. Måndag har två pass. Torsdag har tre pass.");
    expect(weekSentence({ ...week, gymDays: [], crossDays: [] }, ["bike"], order)).toBe("Inget utöver löpningen än.");
  });
});

describe("a sport's zones", () => {
  it("writes the bounds as ranges", () => {
    expect(risingColumn("Watts", [135, 184, 221, 257]).cells).toEqual(["till 135", "136–184", "185–221", "222–257", "från 258"]);
    expect(paceColumn("Per 100 m", [131, 122, 116, 112], bare100).cells).toEqual(["över 2:11", "2:02–2:11", "1:56–2:02", "1:52–1:56", "under 1:52"]);
  });
  it("is a table with a header per zone and measure", () => {
    const html = renderToStaticMarkup(<ZonesCard columns={[risingColumn("Watts", [135, 184, 221, 257])]} foot="" onOwn={() => {}} />);
    expect(html.match(/scope="row"/g)).toHaveLength(5);
    expect(html).toMatch(/scope="col"[^>]*>Watts/);
  });
  it("writes a threshold in one line", () => {
    expect(thresholdLine({ ftp: 245, css: null, hr: 162 }).replace(/\u00a0/g, " ")).toBe("245 W · 162 bpm");
    expect(thresholdLine(null)).toBe("");
  });
});

it("has every text in both languages, with the same values in it", () => {
  const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of Object.keys(dict.en) as (keyof typeof dict.en)[]) expect(vars(dict.sv[k]), k).toBe(vars(dict.en[k]));
});
