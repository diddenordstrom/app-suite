import { useSyncExternalStore } from "react";
import type { State } from "@/shared/api";
import { withDefaults } from "@/shared/staples";
import * as api from "./api";
import { t } from "./i18n";
import { drop, load, save } from "./keep";

interface Store {
  /** undefined = not known yet, null = signed out. */
  user: api.User | null | undefined;
  state: State | null;
  /** What is shown was kept on the phone; the server has not answered. */
  old: boolean;
}

/** The last state is kept on the phone, so a recipe can be read in a kitchen without a connection. */
const KEPT = "recept:state";
let store: Store = { user: undefined, state: null, old: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<Store>) => { store = { ...store, ...patch }; for (const l of listeners) l(); };
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => store);

let asked = 0;
/** Fetches everything anew. An answer that was overtaken by a later one is dropped. */
export async function refresh(): Promise<void> {
  const n = ++asked;
  const state = await api.getState();
  if (n !== asked) return;
  set({ state, old: false });
  save(KEPT, { user: store.user, state });
}

export async function start(): Promise<void> {
  const kept = load<{ user: api.User; state: State }>(KEPT);
  if (kept?.user && kept.state) set({ user: kept.user, state: { ...kept.state, recipes: kept.state.recipes.map((r) => ({ ...r, difficulty: r.difficulty ?? null, mine: r.mine ?? true, excluded: r.excluded ?? false, favourite: r.favourite ?? false, remarks: r.remarks ?? [] })), rights: kept.state.rights ?? { guest: kept.user.guest, admin: false }, meals: kept.state.meals.map((m) => ({ ...m, swapped: m.swapped ?? [] })), notes: kept.state.notes ?? [], ica: kept.state.ica ?? "off", periods: kept.state.periods ?? [], prefs: withDefaults(kept.state.prefs) } });
  try {
    const user = await api.getMe();
    if (!user || (kept && kept.user?.id !== user.id)) { drop(KEPT); set({ state: null }); }
    set({ user });
    if (user) await refresh();
  } catch { set(store.state ? { old: true } : { user: store.user ?? null }); }
}
/** Someone else in the household may have changed something meanwhile. */
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && store.user) refresh().catch(gone); });
window.addEventListener("online", () => { if (store.user) refresh().catch(gone); });
function gone(err: unknown) {
  if (err instanceof api.ApiError && err.status === 401) { drop(KEPT); set({ user: null, state: null }); } else set({ old: true });
}

/** Does something on the server and shows the outcome. What it throws is for the page to tell. */
export async function act<T>(what: Promise<T>): Promise<T> {
  try {
    const out = await what;
    await refresh().catch(gone);
    return out;
  } catch (err) { if (err instanceof api.ApiError && err.status === 401) gone(err); throw err; }
}
export async function signOut(): Promise<void> { await (store.user?.guest ? api.leaveAsGuest() : api.signOut()); drop(KEPT); set({ user: null, state: null }); }

export const problem = (err: unknown): string => {
  const status = err instanceof api.ApiError ? err.status : -1;
  return status === 0 ? t("error.network") : status === 404 ? t("error.notFound") : status >= 500 ? t("error.server") : t("error.generic");
};
