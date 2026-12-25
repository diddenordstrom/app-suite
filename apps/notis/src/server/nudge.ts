import { dailyDue, type Push, type PushLang, type PushMessage } from "@homelab/server-kit";
import { type Suggestion, suggestions } from "../shared/people";
import type { Notes } from "./notes";
import type { People } from "./people";

/** Written here and not in the client's dictionaries, which read the language in the browser. */
const TEXT = {
  sv: {
    birthday: "{name} fyller år {when}", day: "{name}: {label} {when}", today: "i dag", week: "om en vecka", years: "{label}, {n} år,", thread: "Hör hur det gick för {name}", time: "Hör av dig till {name}", last: "Sist pratade ni om: {topics}", said: "Du berättade: {topics}", gifts: "Klappidé: {gifts}",
    weeks: "Det var {n} veckor sen.", never: "Säg hej!",
  },
  en: {
    birthday: "{name}'s birthday is {when}", day: "{name}: {label} {when}", today: "today", week: "in a week", years: "{label}, {n} years,", thread: "Ask {name} how it went", time: "Get in touch with {name}", last: "Last time you talked about: {topics}", said: "You said: {topics}", gifts: "Gift idea: {gifts}",
    weeks: "It's been {n} weeks.", never: "Say hello!",
  },
} as const;

export function nudgeText(s: Suggestion, lang: PushLang): PushMessage {
  const t = TEXT[lang];
  const topics = s.topics.map((x) => `“${x}”`).join(" · ");
  const body = (s.reason === "birthday" || s.reason === "day") && s.gifts.length ? t.gifts.replace("{gifts}", () => s.gifts[0])
    : topics ? (s.reason === "thread" ? t.said : t.last).replace("{topics}", () => topics)
      : s.days && s.days >= 14 && s.reason === "time" ? t.weeks.replace("{n}", String(Math.round(s.days / 7))) : t.never;
  const label = s.day && (s.day.years ? t.years.replace("{label}", () => s.day!.label).replace("{n}", String(s.day.years)) : s.day.label);
  return { title: t[s.reason].replace("{name}", () => s.name).replace("{label}", () => label ?? "").replace("{when}", s.days ? t.week : t.today), body, url: `/folk/${encodeURIComponent(s.name)}`, tag: "notis-nudge" };
}

/** Once a week one person; birthdays and other days a week ahead, in time for a present, and on the day; nothing at all when there is nobody to suggest. */
export function createNudge(notes: Notes, people: People, push: Pick<Push, "subscribedUsers" | "sendTo">, now = Date.now) {
  async function tick() {
    for (const userId of push.subscribedUsers()) {
      const { nudgeDay, nudgeTime, timeZone } = people.prefs(userId);
      if (nudgeDay === null) continue;
      const at = now();
      const { due, date } = dailyDue(new Date(at), timeZone, nudgeTime, people.nudgedOn(userId));
      if (!due) continue;
      // Marked first: better a nudge missed than the same one every minute.
      people.setNudged(userId, date);
      const all = suggestions(notes.list(userId), people.list(userId), { now: at, timeZone });
      const weekly = new Date(`${date}T00:00:00Z`).getUTCDay() === nudgeDay;
      const today = [0, 7].flatMap((ahead) => all.filter((s) => (s.reason === "birthday" || s.reason === "day") && s.days === ahead))[0] ?? (weekly ? all.find((s) => s.reason === "thread" || s.reason === "time") : undefined);
      if (today) await push.sendTo(userId, (lang) => nudgeText(today, lang));
    }
  }
  return { tick };
}
