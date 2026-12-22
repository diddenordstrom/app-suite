import type { Msg, ThresholdTest } from "./types";

/*
 * Thresholds worked out from a test (docs/decisions/fartlek-triathlon.md). The page shows the answer while the runner types and the
 * server works it out again when it is saved, so both read it here.
 */

/** What a test gives, or why it gives nothing, as a message to translate. */
export type TestResult<K extends string> = ({ [k in K]: number } & { error?: undefined }) | { error: Msg };

/** Most people hold a little more for 20 minutes than for an hour. */
export const FTP_SHARE = 0.95;
export const FTP_RANGE = [50, 600] as const;
export const CSS_RANGE = [50, 300] as const;

/** FTP from 20 minutes all-out: 95 % of the average. */
export function ftpFromTest(watts: number): TestResult<"ftp"> {
  const ftp = Math.round((watts * 95) / 100);
  return Number.isFinite(watts) && ftp >= FTP_RANGE[0] && ftp <= FTP_RANGE[1] ? { ftp } : { error: { key: "tri.threshold.badWatts" } };
}

/**
 * CSS (s per 100 m) from all-out times over 400 and 200 m, in seconds: what each of the last 200 m took. The 400 has to take more than
 * twice the 200, else the times are swapped or the 200 wasn't all-out, and CSS would come out faster than the 200 was swum.
 */
export function cssFromTest(t400: number, t200: number): TestResult<"css"> {
  if (!(t400 > 0) || !(t200 > 0) || !Number.isFinite(t400 + t200)) return { error: { key: "tri.threshold.badTimes" } };
  if (t400 <= t200) return { error: { key: "tri.threshold.swapped" } };
  if (t400 <= 2 * t200) return { error: { key: "tri.threshold.easy200" } };
  const css = (t400 - t200) / 2;
  return css >= CSS_RANGE[0] && css <= CSS_RANGE[1] ? { css } : { error: { key: "tri.threshold.badTimes" } };
}

/** The threshold a stored or typed test stands for. */
export const fromTest = (t: ThresholdTest): TestResult<"ftp"> | TestResult<"css"> => (t.kind === "ftp20" ? ftpFromTest(t.watts) : cssFromTest(t.t400, t.t200));
