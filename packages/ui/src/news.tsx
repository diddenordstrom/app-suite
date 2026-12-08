import { useEffect, useState } from "react";
import { tShared } from "@homelab/i18n";
import { Dialog } from "./Dialog";
import { Button } from "./components";
import { useTour, type Tour } from "./tour";

/**
 * "What's new": a short note shown once after a release, with an optional spotlight tour behind
 * "Show me". Entries are written per app, newest first, in Swedish (the apps' home language; the
 * buttons around them are translated as usual). Seen entries are stored like tours (`news-<id>`),
 * so an app that keeps tours on the server shows each note once per user, not once per device.
 */
export interface NewsEntry {
  /** Stable id, e.g. `2026-11-11-steg`; lowercase letters, digits and dashes. */
  id: string;
  date: string;
  title: string;
  items: string[];
  /**
   * The "Show me" walkthrough, built when it starts. It may be async, so a tour can look up what to
   * show (the user's latest structured run, say) and fall back to an explaining card.
   */
  tour?: () => Tour | Promise<Tour>;
}

export const newsSeenId = (e: NewsEntry) => `news-${e.id}`;

/**
 * A new user: the first-login tour (`after`) isn't done and no note was ever seen. Someone who pressed
 * "Show the tour again" also lacks the tour, but keeps the notes they read, so they don't count as new.
 */
export const isNewUser = (seen: string[], after: string) => !seen.includes(after) && !seen.some((id) => id.startsWith("news-"));

/**
 * What the popup does with what the user has seen. Nothing while seen is loading or the first-login
 * tour isn't done. `wasNew`: the user was new earlier in this visit and has just finished or skipped
 * that tour; every entry there is now is marked seen instead of shown, since a new user learns the app
 * from the tour, not from notes about changes they never lived through. Later entries show as usual.
 * Everyone else gets the newest entry once.
 */
export function whatsNewFor(seen: string[] | null, entries: NewsEntry[], after: string, wasNew: boolean): { show: NewsEntry | null; markSeen: string[] } {
  if (!seen || !seen.includes(after)) return { show: null, markSeen: [] };
  if (wasNew) return { show: null, markSeen: entries.map(newsSeenId).filter((id) => !seen.includes(id)) };
  const latest = entries[0];
  return { show: latest && !seen.includes(newsSeenId(latest)) ? latest : null, markSeen: [] };
}

/**
 * Shows the newest entry once, when it hasn't been seen and no tour is running. `after`: only for
 * users who have finished that tour; a user who was new when it ran never gets the entries there were
 * then (see `whatsNewFor`).
 */
export function WhatsNew({ app, entries, after = "onboarding" }: { app: string; entries: NewsEntry[]; after?: string }) {
  const { seen, active, start, markSeen } = useTour();
  const [closed, setClosed] = useState(false);
  const [wasNew, setWasNew] = useState(false);
  if (!wasNew && seen && isNewUser(seen, after)) setWasNew(true);
  const { show: latest, markSeen: toMark } = whatsNewFor(seen, entries, after, wasNew);
  const toMarkKey = toMark.join(",");
  useEffect(() => {
    if (toMarkKey) toMarkKey.split(",").forEach(markSeen);
  }, [toMarkKey, markSeen]);
  if (!latest || closed || active) return null;

  const close = () => { setClosed(true); markSeen(newsSeenId(latest)); };
  const showMe = () => { close(); if (latest.tour) void Promise.resolve(latest.tour()).then(start).catch(() => {}); };
  return (
    <Dialog open onClose={close} title={tShared("news.title", { app })}>
      <NewsBody entry={latest} />
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={close}>{tShared("news.close")}</Button>
        {latest.tour && <Button onClick={showMe}>{tShared("news.showMe")}</Button>}
      </div>
    </Dialog>
  );
}

function NewsBody({ entry }: { entry: NewsEntry }) {
  return (
    <div className="space-y-2">
      <div>
        <div className="font-semibold">{entry.title}</div>
        <div className="text-xs text-muted-foreground">{entry.date}</div>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm">{entry.items.map((it) => <li key={it}>{it}</li>)}</ul>
    </div>
  );
}

/** Every entry, for a "What's new" section in Settings; each with its own "Show me". */
export function NewsList({ entries, limit = 5 }: { entries: NewsEntry[]; limit?: number }) {
  const { start } = useTour();
  return (
    <ul className="space-y-4">
      {entries.slice(0, limit).map((e) => (
        <li key={e.id} className="space-y-2">
          <NewsBody entry={e} />
          {e.tour && <Button variant="outline" className="h-8 text-xs" onClick={() => void Promise.resolve(e.tour!()).then(start).catch(() => {})}>{tShared("news.showMe")}</Button>}
        </li>
      ))}
    </ul>
  );
}
