import { describe, expect, it } from "vitest";
import { buildCalendar, foldLine, icalText } from "./ical";

describe("ical", () => {
  it("escapes text values", () => {
    expect(icalText("a, b; c\\d\nnext")).toBe("a\\, b\\; c\\\\d\\nnext");
  });

  it("folds long lines at 75 octets without splitting a character", () => {
    const line = `SUMMARY:${"å".repeat(60)}`;
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });

  it("writes all-day events ending the next day", () => {
    const ics = buildCalendar("Plan", [{ uid: "workout-1@x", date: "2026-12-31", summary: "Lugnt 8 km", description: "rad 1\nrad 2", url: "https://x/plan" }], Date.UTC(2026, 11, 9, 8, 0, 0));
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n");
    expect(ics).toContain("DTSTAMP:20261209T080000Z\r\n");
    expect(ics).toContain("DESCRIPTION:rad 1\\nrad 2\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
