import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { BikeCurveBody } from "./bikecurve";
import { SportFitnessBody } from "./sportfitness";
import type { BikeCurveData } from "@/shared/sportpage";

const render = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);
const effort = (durationS: number, watts: number) => ({ activityId: "b", date: "2026-11-01", durationS, watts, startS: 0, wPerKg: watts / 70 });
const side = (short: number, wPrimeJ: number) => { const curve = [effort(180, short), effort(300, 280), effort(720, 260), effort(1200, 258)]; return { from: null, curve, cp: { cp: 250, wPrimeJ, r2: 0.99, efforts: curve.slice(0, 3), wPerKg: 3.57 } }; };
const curve = (o: Partial<BikeCurveData> = {}, s = side(330, 15000)): BikeCurveData => ({ rides: 4, pending: 0, kg: 70, ftp: 245, ftpPerKg: 3.5, recent: s, allTime: s, ...o });

describe("the bike's power curve", () => {
  it("shows critical power when it is believable, else what is missing", () => {
    expect(render(<BikeCurveBody data={curve()} perKg={false} />)).toMatch(/(Kritisk effekt|Critical power)<[\s\S]*15 kJ/);
    const flat = render(<BikeCurveBody data={curve({}, side(261, 800))} perKg={false} />);
    expect(flat).not.toContain("kJ");
    expect(flat).toMatch(/(Ingen kritisk effekt än|No critical power yet)/);
  });
  it("offers W/kg only when the setting is on and there is a weight, and FTP only when the ride says more", () => {
    expect(render(<BikeCurveBody data={curve()} perKg={false} />)).not.toContain("W/kg");
    expect(render(<BikeCurveBody data={curve()} perKg />)).toContain("W/kg");
    expect(render(<BikeCurveBody data={curve({ kg: null })} perKg />)).not.toContain("W/kg");
    expect(render(<BikeCurveBody data={curve()} perKg={false} />)).not.toContain("/settings/bike");
    expect(render(<BikeCurveBody data={curve({ ftp: 230 })} perKg={false} />)).toContain("/settings/bike");
  });
});

it("form per sport is a table with running fitness named as what the plan goes by", () => {
  const pts = (ctl: number) => [0, 1].map((i) => ({ date: `2026-11-0${i + 1}`, load: 0, ctl: ctl + i, atl: 9, tsb: 1, formPct: 4 }));
  const html = render(<SportFitnessBody data={{ days: 2, sports: { run: pts(20), bike: pts(30) }, total: pts(50), running: pts(41) }} chart={{ xFormat: String }} />);
  expect(html.match(/<th scope="row"/g)).toHaveLength(3);
  expect(html).toMatch(/(löpkondition|running fitness), 42/);
});
