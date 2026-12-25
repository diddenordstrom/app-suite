import type { Push } from "@homelab/server-kit";
import { lineOf, parseList } from "../shared/list";
import { plain } from "../shared/markdown";
import type { Notes } from "./notes";

/** Tells of notes when their time comes. What nobody is told of on a device still waits on the heap's front. */
export function createReminders(notes: Notes, push: Pick<Push, "sendTo">, now = Date.now) {
  async function tick() {
    for (const n of notes.takeReminders(now())) {
      const title = lineOf(n.text).slice(0, 120);
      const left = parseList(n.text)?.items.filter((i) => !i.done).map((i) => i.text).join(", ");
      const rest = left ?? plain(n.text.slice(0, 600)).split("\n").slice(1).join(" ");
      await push.sendTo(n.userId, (lang) => ({ title: title || (lang === "sv" ? "En lapp" : "A note"), body: rest.slice(0, 160) || (lang === "sv" ? "Påminnelse" : "Reminder"), url: `/lapp/${n.id}`, tag: `notis-${n.id}` }));
    }
  }
  return { tick };
}
