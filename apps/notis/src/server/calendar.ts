import crypto from "node:crypto";
import { foldLine, icalStamp, icalText } from "@homelab/server-kit";
import type { CalendarEvent } from "../shared/api";
import { addDays } from "../shared/when";

/** Long enough to open the link; after that it is gone. */
const KEEP_MS = 10 * 60_000;
const HOUR = 3_600_000;

/** One event as an iCalendar file, for the phone's own calendar to take in. */
export function eventFile(e: CalendarEvent, uid: string, url: string, now: number): string {
  const day = (d: string) => d.replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//app-suite//Notis//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${icalStamp(now)}`,
    ...("day" in e ? [`DTSTART;VALUE=DATE:${day(e.day)}`, `DTEND;VALUE=DATE:${day(addDays(e.day, 1))}`] : [`DTSTART:${icalStamp(e.start)}`, `DTEND:${icalStamp(e.start + HOUR)}`]),
    `SUMMARY:${icalText(e.title)}`, `URL:${url}`,
    "END:VEVENT", "END:VCALENDAR",
  ].map(foldLine).join("\r\n") + "\r\n";
}

/**
 * Files waiting to be fetched, each behind a link nobody can guess. The link needs no sign-in, because an app on an
 * iPhone's home screen has to open it in Safari, which does not share the app's session. Kept in memory only.
 */
export function createCalendarLinks(now: () => number) {
  const files = new Map<string, { file: string; until: number }>();
  return {
    add(file: string): string {
      for (const [k, f] of files) if (f.until <= now()) files.delete(k);
      const key = crypto.randomBytes(24).toString("base64url");
      files.set(key, { file, until: now() + KEEP_MS });
      return key;
    },
    get(key: string): string | null {
      const f = files.get(key);
      return f && f.until > now() ? f.file : null;
    },
  };
}
