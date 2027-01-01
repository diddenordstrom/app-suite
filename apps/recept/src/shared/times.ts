const NUMBER = String.raw`\d+(?:[.,]\d+)?(?:\s?[½¼¾])?|[½¼¾]`;
const TIME = new RegExp(String.raw`(?<![\p{L}\d.,/])(?:(${NUMBER})(?:\s*(?:[-–—]|till)\s*(?:${NUMBER}))?|(en))\s*(timmars?|timmes?|tim|h|hours?|minuters?|minuts?|minutes?|min|sekunder|sek|seconds?|halvtimme|kvart)(?!\p{L})`, "giu");
const SECONDS: [RegExp, number][] = [[/^halvtimme/i, 1800], [/^kvart/i, 900], [/^(tim|h)/i, 3600], [/^min/i, 60], [/^se/i, 1]];
const PART: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

const toNumber = (s: string): number => { const part = PART[s.at(-1)!]; const whole = part ? s.slice(0, -1).trim() : s; return (whole ? Number(whole.replace(",", ".")) : 0) + (part ?? 0); };

/** The times a step speaks of, in seconds: "10-12 minuter" is 10, to look in time. "1 timme och 15 minuter" is one time. */
export function timesIn(step: string): number[] {
  const found: { seconds: number; hours: boolean; end: number }[] = [];
  for (const m of step.matchAll(TIME)) {
    const unit = SECONDS.find(([r]) => r.test(m[3]!))![1];
    const seconds = Math.round((m[2] ? 1 : toNumber(m[1]!)) * unit);
    const last = found.at(-1);
    if (last?.hours && unit === 60 && /^\s*(?:och|and|,)?\s*$/i.test(step.slice(last.end, m.index))) { last.seconds += seconds; last.hours = false; } else found.push({ seconds, hours: unit === 3600, end: m.index + m[0].length });
  }
  return [...new Set(found.map((f) => f.seconds))].filter((s) => s >= 10 && s <= 24 * 3600).slice(0, 3);
}

/** 605 → "10:05", 3900 → "1:05:00". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const [h, m, r] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0"));
  return h === "00" ? `${m}:${r}` : `${Number(h)}:${m}:${r}`;
}
