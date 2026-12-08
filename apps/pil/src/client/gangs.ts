/** The gangs this device has joined, most recent first, kept in localStorage. */
export interface Remembered {
  code: string;
  name: string;
}

const KEY = "pil.gangs";

type Store = Pick<Storage, "getItem" | "setItem">;
const defaultStore = (): Store | undefined => (typeof localStorage === "undefined" ? undefined : localStorage);

export function readGangs(store: Store | undefined = defaultStore()): Remembered[] {
  try {
    const v: unknown = JSON.parse(store?.getItem(KEY) ?? "[]");
    if (!Array.isArray(v)) return [];
    return v.filter((g): g is Remembered => !!g && typeof g.code === "string" && typeof g.name === "string");
  } catch {
    return [];
  }
}

function write(list: Remembered[], store: Store | undefined) {
  try { store?.setItem(KEY, JSON.stringify(list)); } catch { /* storage full or blocked: not fatal */ }
  return list;
}

/** Put a gang first (adding it or updating its name). */
export function rememberGang(g: Remembered, store: Store | undefined = defaultStore()): Remembered[] {
  return write([g, ...readGangs(store).filter((x) => x.code !== g.code)], store);
}

export function forgetGang(code: string, store: Store | undefined = defaultStore()): Remembered[] {
  return write(readGangs(store).filter((x) => x.code !== code), store);
}

/** Every localStorage key that is namespaced by a gang code, as a prefix before the code. */
const CODE_KEY_PREFIXES = ["pil.active.", "pil.setup.", "pil.training.active.", "pil.training.setup.", "pil.matches.", "pil.trainings.", "pil.statPlayer.", "pil.me."];

type MoveStore = Store & Pick<Storage, "removeItem">;

/**
 * The gang's code was replaced on the server: swap it in the remembered list (same name, same place) and move
 * everything stored under the old code to the new one.
 */
export function migrateGangCode(oldCode: string, newCode: string, store: MoveStore | undefined = typeof localStorage === "undefined" ? undefined : localStorage): Remembered[] {
  if (oldCode === newCode) return readGangs(store);
  for (const prefix of CODE_KEY_PREFIXES) {
    try {
      const v = store?.getItem(prefix + oldCode);
      if (v === null || v === undefined) continue;
      store?.setItem(prefix + newCode, v);
      store?.removeItem(prefix + oldCode);
    } catch { /* storage full or blocked: not fatal */ }
  }
  const list = readGangs(store);
  const mine = list.find((g) => g.code === oldCode);
  if (!mine) return list;
  return write(list.filter((g) => g.code !== newCode).map((g) => (g.code === oldCode ? { ...g, code: newCode } : g)), store);
}

/** Drops everything this device keeps for a gang code (the demo gang's cached matches and so on). */
export function forgetGangData(code: string, store: MoveStore | undefined = typeof localStorage === "undefined" ? undefined : localStorage): void {
  for (const prefix of CODE_KEY_PREFIXES) {
    try { store?.removeItem(prefix + code); } catch { /* storage blocked: not fatal */ }
  }
}
