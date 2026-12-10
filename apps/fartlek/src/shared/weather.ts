/*
 * Weather during a run (docs/decisions/fartlek-weather.md): Open-Meteo's hourly model values at the
 * start position, interpolated to a sample every 10 minutes across the run, and a summary of them.
 * Model weather on a 1–11 km grid, not the watch's thermometer (which reads body heat).
 */

/** One hour from Open-Meteo, `t` in Unix seconds (UTC). Precipitation is the hour *before* `t`, in mm. */
export interface WeatherHour {
  t: number;
  temp: number | null; dew: number | null; rh: number | null; feels: number | null;
  wind: number | null; gust: number | null; dir: number | null; precip: number | null; cloud: number | null;
}

/** A point during the run, `min` minutes after the start. Wind in m/s, direction in degrees (where it comes from). */
export interface WeatherSample {
  min: number;
  temp: number | null; dew: number | null; rh: number | null; feels: number | null;
  wind: number | null; gust: number | null; dir: number | null; cloud: number | null;
}

export interface WeatherSummary {
  /** Mean over the run, and at its start and end. */
  temp: number | null; tempStart: number | null; tempEnd: number | null;
  dew: number | null; rh: number | null; feels: number | null;
  wind: number | null; gustMax: number | null; dir: number | null;
  /** Rain (or snow as water) that fell during the run, mm. */
  precip: number | null;
  cloud: number | null;
}

export const SAMPLE_MIN = 10;

const lerp = (a: number | null, b: number | null, f: number) => (a == null ? b : b == null ? a : a + (b - a) * f);
const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);
const r0 = (v: number | null) => (v == null ? null : Math.round(v));

/** Direction interpolated the short way round, through its unit vector. */
function lerpDir(a: number | null, b: number | null, f: number): number | null {
  if (a == null || b == null) return a ?? b;
  const rad = Math.PI / 180;
  const x = Math.cos(a * rad) * (1 - f) + Math.cos(b * rad) * f;
  const y = Math.sin(a * rad) * (1 - f) + Math.sin(b * rad) * f;
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return a;
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/** The weather at `t` (Unix s) from the hours around it; null when `t` is outside them. */
function at(hours: WeatherHour[], t: number): Omit<WeatherSample, "min"> | null {
  const i = hours.findIndex((h) => h.t >= t);
  if (i < 0) return null;
  const b = hours[i];
  const a = i > 0 ? hours[i - 1] : b;
  if (i === 0 && b.t > t) return null;
  const f = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
  return {
    temp: lerp(a.temp, b.temp, f), dew: lerp(a.dew, b.dew, f), rh: lerp(a.rh, b.rh, f), feels: lerp(a.feels, b.feels, f),
    wind: lerp(a.wind, b.wind, f), gust: lerp(a.gust, b.gust, f), dir: lerpDir(a.dir, b.dir, f), cloud: lerp(a.cloud, b.cloud, f),
  };
}

/** A sample every SAMPLE_MIN minutes from start to end, the end always included. */
export function weatherSamples(hours: WeatherHour[], startS: number, endS: number): WeatherSample[] {
  const sorted = hours.slice().sort((x, y) => x.t - y.t);
  const out: WeatherSample[] = [];
  const total = Math.max(0, endS - startS);
  for (let s = 0; ; s = Math.min(total, s + SAMPLE_MIN * 60)) {
    const w = at(sorted, startS + s);
    if (w) out.push({
      min: Math.round(s / 60), temp: r1(w.temp), dew: r1(w.dew), rh: r0(w.rh), feels: r1(w.feels),
      wind: r1(w.wind), gust: r1(w.gust), dir: r0(w.dir), cloud: r0(w.cloud),
    });
    if (s >= total) break;
  }
  return out;
}

const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Precipitation during [startS, endS]: each hour's amount times the share of that hour the run covers. */
function precipDuring(hours: WeatherHour[], startS: number, endS: number): number | null {
  let sum = 0, any = false;
  for (const h of hours) {
    if (h.precip == null) continue;
    const overlap = Math.min(h.t, endS) - Math.max(h.t - 3600, startS);
    if (overlap <= 0) continue;
    sum += h.precip * (overlap / 3600);
    any = true;
  }
  return any ? Math.round(sum * 10) / 10 : null;
}

export function summarizeWeather(hours: WeatherHour[], samples: WeatherSample[], startS: number, endS: number): WeatherSummary {
  const dirs = samples.filter((s) => s.dir != null && s.wind != null);
  // Mean direction weighted by wind speed, so a calm spell doesn't swing it.
  const x = dirs.reduce((a, s) => a + Math.cos((s.dir! * Math.PI) / 180) * s.wind!, 0);
  const y = dirs.reduce((a, s) => a + Math.sin((s.dir! * Math.PI) / 180) * s.wind!, 0);
  const gusts = samples.map((s) => s.gust).filter((g): g is number => g != null);
  return {
    temp: r1(mean(samples.map((s) => s.temp))), tempStart: samples[0]?.temp ?? null, tempEnd: samples.at(-1)?.temp ?? null,
    dew: r1(mean(samples.map((s) => s.dew))), rh: r0(mean(samples.map((s) => s.rh))), feels: r1(mean(samples.map((s) => s.feels))),
    wind: r1(mean(samples.map((s) => s.wind))), gustMax: gusts.length ? Math.max(...gusts) : null,
    dir: dirs.length && (x || y) ? Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360) : null,
    precip: precipDuring(hours, startS, endS),
    cloud: r0(mean(samples.map((s) => s.cloud))),
  };
}

/** Compass point (N, NE, …) a wind comes from, in the UI's language. */
export function compass(deg: number, lang: "sv" | "en"): string {
  const sv = ["N", "NO", "O", "SO", "S", "SV", "V", "NV"], en = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return (lang === "sv" ? sv : en)[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}
