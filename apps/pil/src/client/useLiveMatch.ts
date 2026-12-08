import { useEffect, useRef } from "react";
import { liveMatchUrl } from "./api";
import type { GangMatch } from "./matchCache";

export type LiveMessage =
  | { type: "match"; match: GangMatch & { rev: number }; viewers: number; players: string[] }
  | { type: "viewers"; viewers: number; players: string[] }
  | { type: "deleted" };

function parse(data: string): LiveMessage | null {
  try {
    const m = JSON.parse(data) as LiveMessage;
    if (m.type === "deleted") return m;
    const presence = typeof m.viewers === "number" && Array.isArray(m.players);
    if (m.type === "viewers" && presence) return m;
    if (m.type === "match" && presence && m.match && Array.isArray(m.match.events) && typeof m.match.rev === "number") return m;
  } catch { /* a malformed message is skipped */ }
  return null;
}

/**
 * Follows a match on the server: the current copy on connect (and on every reconnect, which EventSource does by
 * itself), then every change another phone makes, the phones following (and which players they belong to) and
 * a cancel. `player` is who this phone is, if it said; changing it reconnects.
 */
export function useLiveMatch(code: string, id: string, player: string | null, onMessage: (m: LiveMessage) => void, enabled = true) {
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return;
    const es = new EventSource(liveMatchUrl(code, id) + (player ? `?player=${encodeURIComponent(player)}` : ""));
    es.onmessage = (e: MessageEvent<string>) => {
      const m = parse(e.data);
      if (!m) return;
      handler.current(m);
      if (m.type === "deleted") es.close();
    };
    return () => es.close();
  }, [code, id, player, enabled]);
}
