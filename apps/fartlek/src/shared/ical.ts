import { addDays, type ISODate } from "./dates";

/*
 * A minimal iCalendar (RFC 5545) writer for the plan feed (docs/decisions/fartlek-calendar-feed.md):
 * all-day events only, which is all a training plan needs.
 */

export interface DayEvent {
  uid: string;
  date: ISODate;
  summary: string;
  description?: string;
  url?: string;
}

/** TEXT values: backslash, semicolon, comma and newlines are escaped. */
export function icalText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

const utf8 = new TextEncoder();

/** Lines longer than 75 octets are folded: CRLF and a space, never splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const n = utf8.encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const icalDate = (d: ISODate) => d.replace(/-/g, "");
const icalStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function buildCalendar(name: string, events: DayEvent[], now = Date.now()): string {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//app-suite//Fartlek//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${icalText(name)}`,
    // Hints only: Apple and Outlook may honour them, Google refreshes on its own schedule.
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ];
  const stamp = icalStamp(now);
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icalDate(e.date)}`, `DTEND;VALUE=DATE:${icalDate(addDays(e.date, 1))}`,
      `SUMMARY:${icalText(e.summary)}`, "TRANSP:TRANSPARENT");
    if (e.description) lines.push(`DESCRIPTION:${icalText(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
