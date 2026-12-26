import { dailyDue, type Push, type PushLang, type PushMessage } from "@homelab/server-kit";
import { DIARY } from "../shared/api";
import { QUESTIONS, questionOf } from "../shared/diary";
import { tagKey } from "../shared/tags";
import { localDay } from "../shared/when";
import type { Notes } from "./notes";
import type { People } from "./people";

/** Written here and not in the client's dictionaries, which read the language in the browser. */
const TEXT = {
  sv: { title: "Skriv dagens lapp", enough: "En mening räcker." },
  en: { title: "Write today's note", enough: "One sentence is enough." },
} as const;
/** Asks what the page will ask that day. */
export const diaryText = (day: string) => (lang: PushLang): PushMessage => ({ title: TEXT[lang].title, body: `${QUESTIONS[questionOf(day)][lang]} ${TEXT[lang].enough}`, url: `/lapp/ny?tagg=${encodeURIComponent(DIARY)}`, tag: "notis-diary" });

/** A question at the time the user picked, on days without a diary note yet. Says nothing of the days that were missed. */
export function createDiary(notes: Pick<Notes, "list">, people: People, push: Pick<Push, "subscribedUsers" | "sendTo">, now = Date.now) {
  async function tick() {
    for (const userId of push.subscribedUsers()) {
      const { diaryTime, timeZone } = people.prefs(userId);
      const at = now();
      const { due, date } = dailyDue(new Date(at), timeZone, diaryTime, people.diaryOn(userId));
      if (!due) continue;
      // Marked first: better one missed than the same one every minute.
      people.setDiaryOn(userId, date);
      const written = notes.list(userId).some((n) => localDay(n.createdAt, timeZone) === date && n.tags.some((t) => tagKey(t) === tagKey(DIARY)));
      if (!written) await push.sendTo(userId, diaryText(date));
    }
  }
  return { tick };
}
