import { useEffect, useRef } from "react";
import { liveMatchUrl } from "./api";
import type { GangMatch } from "./matchCache";

export type LiveMessage =
  | { type: "match"; match: GangMatch & { rev: number }; viewers: number }
  | { type: "viewers"; viewers: number }
  | { type: "deleted" };

function parse(data: string): LiveMessage | null {
  try {
    const m = JSON.parse(data) as LiveMessage;
    if (m.type === "deleted") return m;
    if (m.type === "viewers" && typeof m.viewers === "number") return m;
    if (m.type === "match" && typeof m.viewers === "number" && m.match && Array.isArray(m.match.events) && typeof m.match.rev === "number") return m;
  } catch { /* a malformed message is skipped */ }
  return null;
}

/**
 * Follows a match on the server: the current copy on connect (and on every reconnect, which EventSource does by
 * itself), then every change another phone makes, the number of phones following and a cancel.
 */
export function useLiveMatch(code: string, id: string, onMessage: (m: LiveMessage) => void, enabled = true) {
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return;
    const es = new EventSource(liveMatchUrl(code, id));
    es.onmessage = (e: MessageEvent<string>) => {
      const m = parse(e.data);
      if (!m) return;
      handler.current(m);
      if (m.type === "deleted") es.close();
    };
    return () => es.close();
  }, [code, id, enabled]);
}
