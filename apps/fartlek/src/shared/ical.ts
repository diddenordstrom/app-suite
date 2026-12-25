import { foldLine, icalStamp, icalText } from "@homelab/server-kit";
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

const icalDate = (d: ISODate) => d.replace(/-/g, "");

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
