/**
 * In-process pub/sub per match, for phones following a live match. Single server process, so no broker needed.
 * A phone may say which saved player it belongs to; `players` is who is following (unique ids, in no order).
 */
export interface Presence { viewers: number; players: string[] }

export type LiveMessage =
  | ({ type: "match"; match: unknown } & Presence)
  | ({ type: "viewers" } & Presence)
  | { type: "deleted" };

type Listener = { fn: (msg: LiveMessage) => void; player: string | null };

export class LiveBus {
  private listeners = new Map<string, Set<Listener>>();

  /** Presence as it is now; `plus` counts one more phone (one about to subscribe), with its player. */
  presence(matchId: string, plus?: { player: string | null }): Presence {
    const all = [...(this.listeners.get(matchId) ?? [])].map((l) => l.player);
    if (plus) all.push(plus.player);
    return { viewers: all.length, players: [...new Set(all.filter((p): p is string => p !== null))] };
  }

  subscribe(matchId: string, player: string | null, fn: (msg: LiveMessage) => void): () => void {
    let set = this.listeners.get(matchId);
    if (!set) this.listeners.set(matchId, (set = new Set()));
    const l: Listener = { fn, player };
    set.add(l);
    this.emit(matchId, { type: "viewers", ...this.presence(matchId) });
    return () => {
      set.delete(l);
      if (set.size === 0) this.listeners.delete(matchId);
      else this.emit(matchId, { type: "viewers", ...this.presence(matchId) });
    };
  }

  emit(matchId: string, msg: LiveMessage): void {
    for (const l of this.listeners.get(matchId) ?? []) l.fn(msg);
  }
}
