import { createHash, randomBytes } from "node:crypto";
import { createCipher, foldLine, icalStamp, icalText } from "@homelab/server-kit";
import { eq } from "drizzle-orm";
import type { CalendarResponse } from "../shared/api";
import { type SkyEvent, yearOf } from "../shared/events";
import { eventWords } from "../shared/eventTexts";
import { addDays, local } from "../shared/night";
import { placeOf } from "../shared/places";
import type { Config } from "./config";
import type { Db } from "./db";
import { calendarFeeds as feeds } from "./db/schema";
import type { Store } from "./store";

type Lang = "sv" | "en";
const NAME: Record<Lang, string> = { sv: "Stjärnklart", en: "Stjärnklart, the sky" };
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Whole days, so that nothing collides with what is planned: the hour is in the text. */
export function calendarFile(events: SkyEvent[], lang: Lang, site: string, now: number): string {
  const day = (d: string) => d.replace(/-/g, ""), host = new URL(site).host;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//app-suite//Stjarnklart//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${icalText(NAME[lang])}`, "REFRESH-INTERVAL;VALUE=DURATION:P1D", "X-PUBLISHED-TTL:P1D"];
  for (const e of events) {
    const { title, text } = eventWords(e, lang), url = `${site}/?${e.item ? `sak=${e.item}` : "flik=framover"}`;
    lines.push("BEGIN:VEVENT", `UID:${e.id}@${host}`, `DTSTAMP:${icalStamp(now)}`, `DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${day(addDays(e.to ?? e.date, 1))}`, `SUMMARY:${icalText(title)}`, `DESCRIPTION:${icalText(`${text}\n\n${url}`)}`, `URL:${url}`, "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  return [...lines, "END:VCALENDAR"].map(foldLine).join("\r\n") + "\r\n";
}

export function createCalendar(db: Db, config: Config, store: Store, now: () => number) {
  const cipher = createCipher(config.sessionSecret), site = config.publicUrl.replace(/\/$/, "");
  // A year is the same all day for everyone in the same place.
  let kept: { date: string; years: Map<string, SkyEvent[]> } = { date: "", years: new Map() };
  const year = (place: string) => {
    const { date } = local(now());
    if (kept.date !== date) kept = { date, years: new Map() };
    let all = kept.years.get(place);
    if (!all) kept.years.set(place, (all = yearOf(date, placeOf(place)!)));
    return all;
  };
  const link = (userId: number): CalendarResponse => {
    const f = db.select().from(feeds).where(eq(feeds.userId, userId)).get();
    if (!f) return { enabled: false };
    // Another secret than it was made with: it can't be shown any more, so a new one has to be made.
    try { return { enabled: true, url: `${site}/api/calendar/${cipher.decrypt(f.tokenEnc)}/stjarnklart.ics`, fetchedAt: f.fetchedAt }; } catch { return { enabled: false }; }
  };
  return {
    link,
    /** Made anew, the old one stops working at once. */
    make(userId: number, lang: Lang): CalendarResponse {
      const token = randomBytes(24).toString("base64url"), v = { tokenHash: hash(token), tokenEnc: cipher.encrypt(token), lang, fetchedAt: null };
      db.insert(feeds).values({ userId, ...v }).onConflictDoUpdate({ target: feeds.userId, set: v }).run();
      return link(userId);
    },
    drop(userId: number) { db.delete(feeds).where(eq(feeds.userId, userId)).run(); },
    file(token: string): string | null {
      const f = db.select().from(feeds).where(eq(feeds.tokenHash, hash(token))).get();
      if (!f) return null;
      db.update(feeds).set({ fetchedAt: now() }).where(eq(feeds.userId, f.userId)).run();
      const { place, events } = store.prefs(f.userId);
      return calendarFile(year(place).filter((e) => events.includes(e.kind)), f.lang, site, now());
    },
  };
}
