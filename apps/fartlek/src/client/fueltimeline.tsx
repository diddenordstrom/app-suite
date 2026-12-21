import { useEffect, useRef, useState } from "react";
import { locale, t } from "./i18n";
import { Card, cn } from "./ui";
import type { FuelPlan } from "@/shared/fuelcalc";

/*
 * The plan at a glance (docs/decisions/fartlek-calculators.md): the race as a line from start to finish with the
 * stations as cups on it and the gels above, each with the clock time it is taken. Same plan as the schedule below,
 * drawn. Colours are the theme's variables, so dark mode follows.
 */

const dec = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1, useGrouping: false });
const clock = (s: number) => { const m = Math.round(Math.max(0, s) / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };

/** The km labels under the line: every 5 km up to 15 km, every 10 km beyond, and the half way point on a long race. */
export function timelineTicks(km: number): number[] {
  const step = km <= 25 ? 5 : 10;
  const out: number[] = [];
  for (let k = step; k < km * 0.9; k += step) out.push(k);
  if (km > 30) {
    const half = Math.round((km / 2) * 10) / 10;
    const i = out.findIndex((k) => Math.abs(k - half) < 2);
    if (i >= 0) out[i] = half;
  }
  return out;
}

const LINE_Y = 74;
const HEIGHT = 100;
const X0 = 24;
/** Scrolled past this (px) the explanation folds away; it unfolds again only at or above FOLD_OPEN_AT. */
const FOLD_AT = 24;
const FOLD_OPEN_AT = 2;

export function FuelTimeline({ plan, km, totalS, gPerH, distLabel, carry, snap }: {
  plan: FuelPlan; km: number; totalS: number; gPerH: number; distLabel: string; carry: "gel" | "flask" | "mix"; snap: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(326);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(Math.max(260, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Folds the explanation away once the page is scrolled down, so only the line stays pinned; it unfolds again only
  // back at the very top (scrolling up a little keeps it folded). Tapping the folded card scrolls to the top.
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    const onScroll = () => setFolded((was) => (was ? window.scrollY > FOLD_OPEN_AT : window.scrollY > FOLD_AT));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const toTop = () => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

  const X1 = w - 16;
  const x = (k: number) => Math.round((X0 + (k * (X1 - X0)) / km) * 10) / 10;
  const pace = totalS / km;
  const stations = plan.items.filter((i) => i.kind === "station");
  const intakes = plan.items.filter((i) => i.kind === "gel" || i.kind === "flask" || i.kind === "mix");
  const hasPre = plan.items.some((i) => i.kind === "pre");
  const gels = intakes.map((g, i) => {
    const st = g.beforeStation ? stations.find((s) => Math.abs(s.atS - (g.atS + 60)) < 61) : undefined;
    const gx = x(g.atS / pace);
    return { gx, n: i + 1, at: g.atS, snapped: !!st, station: st?.km ?? null, kmAt: g.atS / pace };
  });
  const each = intakes.length ? Math.round(intakes[0].g) : 0;
  const count = intakes.length;
  const gelsText = carry === "gel" ? t(count === 1 ? "fuel.tlGelsOne" : "fuel.tlGels", { count: String(count), g: String(each) })
    : carry === "flask" ? t(count === 1 ? "fuel.tlSipsOne" : "fuel.tlSips", { count: String(count), g: String(each) })
      : t(count === 1 ? "fuel.tlMixOne" : "fuel.tlMix", { count: String(count), g: String(each) });
  const stationsText = t(stations.length === 1 ? "fuel.tlStationsOne" : "fuel.tlStations", { count: String(stations.length), g: String(plan.courseG) });
  const aria = count ? t("fuel.tlAria", { gels: gelsText, stations: stationsText }) : t("fuel.tlAriaNone");

  const need = String(Math.round(plan.carriedG));
  const course = String(plan.courseG);
  const firstSnapped = snap ? gels.find((g) => g.snapped) : undefined;
  const why = !count ? t("fuel.whyNothing")
    : carry !== "gel" ? t(plan.courseG > 0 ? "fuel.whyFlask" : "fuel.whyNoCourse", { course, need, what: gelsText })
      : firstSnapped ? t("fuel.whySnap", { n: String(firstSnapped.n), km: dec(firstSnapped.kmAt), station: dec(firstSnapped.station!), course, need: String(plan.needG) })
        : !stations.length ? t("fuel.whyNoCourse", { need: String(plan.needG), what: gelsText })
          : t(snap ? "fuel.whyPlain" : "fuel.whySpread", { course, need: String(plan.needG), what: gelsText });

  const ticks = timelineTicks(km);
  const label = "fill-muted-foreground text-[11px]";
  return (
    <Card className="sticky top-[calc(var(--app-sticky-top,0px)+0.5rem)] z-10 space-y-2.5 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-[calc(var(--app-sticky-top,0px)+0.5rem)] before:bg-background">
      {folded && <button type="button" onClick={toTop} aria-label={t("fuel.tlUnfold")} className="absolute inset-0 z-10 rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />}
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[13px] text-muted-foreground">{t("fuel.tlHead", { dist: distLabel, time: clock(totalS), rate: String(gPerH) })}</div>
        <div className="text-xl font-bold tracking-[-0.02em] tabular-nums">{plan.totalG}<span className="text-[13px] font-medium tracking-normal text-muted-foreground"> g</span></div>
      </div>
      <div ref={box} className="w-full">
        <svg width={w} height={HEIGHT} viewBox={`0 0 ${w} ${HEIGHT}`} role="img" aria-label={aria} className="block overflow-visible">
          <line x1={8} y1={LINE_Y} x2={X0} y2={LINE_Y} stroke="var(--border)" strokeWidth={3} strokeLinecap="round" strokeDasharray="1 5" />
          <line x1={X0} y1={LINE_Y} x2={X1} y2={LINE_Y} stroke="var(--border)" strokeWidth={4} strokeLinecap="round" />
          <line x1={X0} y1={78} x2={X0} y2={82} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1.5} />
          <text x={X0} y={95} textAnchor="start" className={label}>{t("fuel.tlStart")}</text>
          {ticks.map((k) => (
            <g key={k}>
              <line x1={x(k)} y1={78} x2={x(k)} y2={82} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1.5} />
              <text x={x(k)} y={95} textAnchor="middle" className={label}>{dec(k)}</text>
            </g>
          ))}
          <line x1={X1} y1={78} x2={X1} y2={82} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth={1.5} />
          <text x={X1} y={95} textAnchor="end" className={label}>{dec(km)} km</text>
          <path d={`M ${X1} ${LINE_Y} L ${X1} 58 M ${X1} 58 L ${X1 + 10} 61.5 L ${X1} 65`} stroke="var(--foreground)" strokeWidth={1.6} fill="var(--foreground)" strokeLinejoin="round" strokeLinecap="round" />
          {hasPre && (
            <g fill="var(--brand)">
              <line x1={8} y1={58} x2={8} y2={72} stroke="var(--brand)" strokeWidth={1.5} />
              <rect x={3} y={44} width={10} height={13} rx={2.5} />
              <rect x={5.5} y={41} width={5} height={4} rx={1} />
            </g>
          )}
          {stations.map((s) => {
            const c = x(s.km!);
            return (
              <g key={`s${s.n}`}>
                <circle cx={c} cy={LINE_Y} r={3} fill="var(--metric-form)" />
                <path d={`M ${c - 5.5} 53 L ${c + 5.5} 53 L ${c + 4} 65 L ${c - 4} 65 Z`} fill="color-mix(in srgb, var(--metric-form) 22%, var(--card))" stroke="var(--metric-form)" strokeWidth={1.5} strokeLinejoin="round" />
              </g>
            );
          })}
          {carry === "gel" ? gels.map((g) => (
            <g key={g.n} fill="var(--primary)">
              <line x1={g.gx} y1={35} x2={g.gx} y2={g.snapped ? 49 : 71} stroke="var(--primary)" strokeWidth={1.5} strokeDasharray="2 2.5" />
              {!g.snapped && <circle cx={g.gx} cy={LINE_Y} r={3.5} />}
              <rect x={g.gx - 7} y={17} width={14} height={18} rx={3.5} />
              <rect x={g.gx - 3} y={13} width={6} height={5} rx={1.2} />
              <text x={g.gx} y={30} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--primary-foreground)">{g.n}</text>
              <text x={g.gx} y={8} textAnchor={g.gx > w - 26 ? "end" : g.gx < 20 ? "start" : "middle"} fontSize={11} fontWeight={600} fill="var(--primary)">{clock(g.at)}</text>
            </g>
          )) : gels.map((g) => (
            <g key={g.n} fill="var(--primary)">
              <line x1={g.gx} y1={LINE_Y} x2={g.gx} y2={58} stroke="var(--primary)" strokeWidth={1.5} strokeDasharray="2 2.5" />
              <circle cx={g.gx} cy={LINE_Y} r={3.5} />
              <circle cx={g.gx} cy={56} r={4} />
            </g>
          ))}
        </svg>
      </div>
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none", folded ? "!mt-0 grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100")} aria-hidden={folded}>
      <div className="min-h-0 space-y-2.5 overflow-hidden">
      <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px]">
        {count > 0 && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[9px] rounded-[2.5px] bg-primary" aria-hidden />{gelsText}</span>}
        <span className="inline-flex items-center gap-1.5"><span className="box-border h-[9px] w-2.5 rounded-b-[3px] rounded-t-[1px] border-[1.5px] border-metric-form bg-metric-form/20" aria-hidden />{stationsText}</span>
        {hasPre && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[9px] rounded-[2.5px] bg-brand" aria-hidden />{t("fuel.tlPre", { g: String(plan.preG) })}</span>}
      </div>
      <p className="rounded-[14px] bg-muted px-3 py-2 text-[13px] leading-[18px]">{why}</p>
      </div>
      </div>
    </Card>
  );
}
