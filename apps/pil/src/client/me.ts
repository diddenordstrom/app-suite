/**
 * Who this phone belongs to in a gang: a saved player's id, or "skip" when the owner chose not to say. Asked
 * once, when a match opens; it marks the player as on a phone in a live match. Not a sign-in: anyone with the
 * code may play, so it is only a label.
 */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const defaultStore = (): Store | undefined => (typeof localStorage === "undefined" ? undefined : localStorage);
const key = (code: string) => `pil.me.${code}`;

export type Me = string | "skip";

export function readMe(code: string, store: Store | undefined = defaultStore()): Me | null {
  try { return store?.getItem(key(code)) || null; } catch { return null; }
}

export function writeMe(code: string, me: Me, store: Store | undefined = defaultStore()): void {
  try { store?.setItem(key(code), me); } catch { /* storage full or blocked: not fatal */ }
}

/** The saved player this phone belongs to, if it is still an active player of the gang. */
export function mePlayer<P extends { id: string; archived: boolean }>(me: Me | null, players: readonly P[]): P | null {
  return players.find((p) => p.id === me && !p.archived) ?? null;
}

/** Whether to ask: never answered, or the chosen player is gone or archived. */
export const shouldAsk = (me: Me | null, players: readonly { id: string; archived: boolean }[]): boolean =>
  me !== "skip" && !mePlayer(me, players);
