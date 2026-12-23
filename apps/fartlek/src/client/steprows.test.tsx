import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SportStepRows } from "./steps";
import { sv } from "./i18n/tri-sessions";
import { parseSteps, type StepRefs } from "../shared/steps";
import type { TriSport } from "../shared/types";

const refs = (x: Partial<StepRefs>): StepRefs => ({ thresholdPace: null, thresholdHr: null, zones: null, easyPace: null, ...x });
/** The list as text, a line per row (tests run in Swedish). */
const list = (text: string, sport: TriSport, r: Partial<StepRefs>) => renderToStaticMarkup(<SportStepRows steps={parseSteps(text, "metric", sport).steps!} refs={refs(r)} sport={sport} />)
  .replace(/<\/li>|<\/ul>/g, "\n").replace(/<\/span><span class="text-right/g, ' | <span class="text-right').replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ").trim().split("\n").filter(Boolean);

describe("a ride's and a swim's steps in the dialog", () => {
  it("list what to do, with the numbers it comes to", () => {
    expect(list("15 min easy, 3x12 min @95-100% / 5 min easy, 14 min easy", "bike", { ftp: 245 })).toEqual([
      "Uppvärmning 15 min | lugnt", "3 × 12 min | 233–245 W · 95–100 %", "Vila 5 min mellan | lugnt", "Nedvarvning 14 min | lugnt", "Watt räknas från din FTP, 245 W. Utan FTP visas stegen i procent. Steg är valfria.",
    ]);
    expect(list("400 m easy, 8x100 m @css / 20 s rest, 1500 m @css+3", "swim", { css: 114 })).toEqual([
      "Uppvärmning 400 m | lugnt", "8 × 100 m | 1:54/100 m · CSS", "Vila 20 s mellan | stilla", "1 500 m | 1:57/100 m · CSS +3 s", "Tempot räknas från din CSS, 1:54/100 m. Utan CSS visas stegen i förhållande till den. Steg är valfria.",
    ]);
  });
  it("stand without a threshold too, and say so without asking for one", () => {
    expect(list("3x12 min @95-100% / 5 min easy", "bike", {})).toEqual(["3 × 12 min | 95–100 % av FTP", "Vila 5 min mellan | lugnt", sv["tri.sessions.note.noFtp"]]);
    expect(list("100 m @css", "swim", {})).toEqual(["100 m | CSS", sv["tri.sessions.note.noCss"]]);
    expect(list("60 min easy", "bike", {})).toEqual(["60 min | lugnt"]);
  });
});
