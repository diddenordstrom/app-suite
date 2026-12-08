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
