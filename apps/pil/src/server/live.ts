/** In-process pub/sub per match, for phones following a live match. Single server process, so no broker needed. */
export type LiveMessage =
  | { type: "match"; match: unknown; viewers: number }
  | { type: "viewers"; viewers: number }
  | { type: "deleted" };

type Listener = (msg: LiveMessage) => void;

export class LiveBus {
  private listeners = new Map<string, Set<Listener>>();

  subscribe(matchId: string, fn: Listener): () => void {
    let set = this.listeners.get(matchId);
    if (!set) this.listeners.set(matchId, (set = new Set()));
    set.add(fn);
    this.emit(matchId, { type: "viewers", viewers: set.size });
    return () => {
      set.delete(fn);
      if (set.size === 0) this.listeners.delete(matchId);
      else this.emit(matchId, { type: "viewers", viewers: set.size });
    };
  }

  emit(matchId: string, msg: LiveMessage): void {
    for (const fn of this.listeners.get(matchId) ?? []) fn(msg);
  }

  viewers(matchId: string): number {
    return this.listeners.get(matchId)?.size ?? 0;
  }
}
