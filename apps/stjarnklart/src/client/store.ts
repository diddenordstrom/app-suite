import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { cloudMap, type CloudsResponse, DEFAULT_PREFS, type Find, type Prefs } from "@/shared/api";
import type { Clouds } from "@/shared/night";
import type { Kp } from "@/shared/rare";
import { isTle, type Tle } from "@/shared/station";
import { createNight } from "@/shared/night";
import { hereId, placeOf } from "@/shared/places";
import type { Ring, Spot, SpotNight } from "@/shared/spots";
import { ApiError, dropFind, dropSpot, getAurora, getClouds, getLight, getMe, getNearby, getState, getStation, patchPrefs, putFind, putSpot, signOut as leave, type User } from "./api";
import { apply, type Kept, type Op, queue } from "./ops";

/*
 * What has been found, kept on the phone as well: where the sky is dark there is often no network, and nothing found
 * out there may be lost. What is done goes into a queue that is sent when it can be.
 */
interface Saved extends Kept { user: User | null; ops: Op[] }
interface State extends Kept { /** undefined: not known yet. */ user: User | null | undefined; offline: boolean }
const KEY = "stjarnklart";
const EMPTY: Saved = { user: null, finds: {}, prefs: DEFAULT_PREFS, spots: [], ops: [] };

function read(): Saved {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null; if (s?.user && s.finds && Array.isArray(s.ops)) return { ...EMPTY, ...s, prefs: { ...DEFAULT_PREFS, ...s.prefs } }; } catch { /* nothing kept, or blocked */ }
  return EMPTY;
}
let saved = read();
let state: State = { user: undefined, finds: saved.finds, prefs: saved.prefs, spots: saved.spots, offline: false };
const ears = new Set<() => void>();
function set(next: Partial<Saved>, more: Partial<State> = {}) {
  saved = { ...saved, ...next };
  state = { ...state, finds: saved.finds, prefs: saved.prefs, spots: saved.spots, ...more };
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* blocked: it lasts until the app is closed */ }
  ears.forEach((f) => f());
}
export const useStore = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => state);

const sendOp = (op: Op) => (op.kind === "save" ? putFind(op.find) : op.kind === "remove" ? dropFind(op.id) : op.kind === "spot" ? putSpot(op.spot) : op.kind === "unspot" ? dropSpot(op.id) : patchPrefs(op.patch));
let sending: Promise<void> | null = null;
async function flush() {
  while (saved.ops.length) {
    const op = saved.ops[0]!;
    try { await sendOp(op); } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      // Not to be had from the server now: it stays in the queue. What the server refuses would be refused again.
      if (status === 0 || status === 401 || status >= 500) throw e;
    }
    set({ ops: saved.ops.filter((o) => o !== op) });
  }
}
/** Send what is waiting, then take what the server has. One at a time. */
export function sync(): Promise<void> {
  sending ??= (async () => {
    try {
      const user = await getMe();
      if (!user) { set({}, { user: null, offline: false }); return; }
      // Someone else on this phone starts from what is theirs.
      if (saved.user && saved.user.id !== user.id) set({ ...EMPTY, user });
      await flush();
      const s = await getState();
      const fresh: Kept = { finds: Object.fromEntries(s.finds.map((f) => [f.id, f])), prefs: s.prefs, spots: s.spots };
      set({ user, ...saved.ops.reduce(apply, fresh) }, { user, offline: false });
    } catch (e) {
      // Without network it goes on with what the phone has.
      if (e instanceof ApiError && e.status === 401) set({}, { user: null });
      else set({}, { user: saved.user ?? state.user ?? null, offline: true });
    }
  })().finally(() => { sending = null; if (saved.ops.length && !state.offline && state.user) void sync(); });
  return sending;
}
function act(op: Op) { set({ ...apply(saved, op), ops: queue(saved.ops, op) }); void sync(); }
export const saveFind = (find: Find) => act({ kind: "save", find });
export const removeFind = (id: string) => act({ kind: "remove", id });
export const saveSpot = (spot: Spot) => act({ kind: "spot", spot });
export const removeSpot = (id: string) => act({ kind: "unspot", id });
export const setPrefs = (patch: Partial<Prefs>) => act({ kind: "prefs", patch });
export async function signOut() {
  await sync();
  // Signing out forgets the phone's copy, so nothing unsent may be in it.
  if (state.offline || saved.ops.length) throw new ApiError(0);
  await leave();
  set(EMPTY, { user: null });
}
export function start() {
  void sync();
  const again = () => { if (!document.hidden) void sync(); };
  addEventListener("online", again);
  document.addEventListener("visibilitychange", again);
  return () => { removeEventListener("online", again); document.removeEventListener("visibilitychange", again); };
}

const CLOUD_KEY = "stjarnklart-clouds";
/** The clouds over a town, the last ones kept for when there is no network. They are fetched anew now and then. */
export function useClouds(place: string, ready: boolean): { clouds: Clouds; loading: boolean } {
  const [got, setGot] = useState<{ place: string; clouds: Clouds } | null>(() => {
    try { const c = JSON.parse(localStorage.getItem(CLOUD_KEY) ?? "null") as CloudsResponse | null; if (c?.cover.length) return { place: c.place, clouds: cloudMap(c) }; } catch { /* none kept */ }
    return null;
  });
  useEffect(() => {
    if (!ready) return;
    let on = true;
    const ask = () => {
      if (document.hidden) return;
      getClouds(place).then((c) => {
        if (!on) return;
        setGot({ place, clouds: cloudMap(c) });
        if (c.cover.length) try { localStorage.setItem(CLOUD_KEY, JSON.stringify(c)); } catch { /* blocked */ }
      }, () => { if (on) setGot((g) => (g?.place === place ? g : { place, clouds: new Map() })); });
    };
    ask();
    const h = setInterval(ask, 30 * 60_000);
    document.addEventListener("visibilitychange", ask);
    return () => { on = false; clearInterval(h); document.removeEventListener("visibilitychange", ask); };
  }, [place, ready]);
  return got?.place === place ? { clouds: got.clouds, loading: false } : { clouds: new Map(), loading: true };
}

const STATION_KEY = "stjarnklart-station";
/** The space station's orbit, the last one kept for when there is no network: it is good for days. */
export function useStation(): Tle | null {
  const [tle, setTle] = useState<Tle | null>(() => { try { const v: unknown = JSON.parse(localStorage.getItem(STATION_KEY) ?? "null"); return isTle(v) ? v : null; } catch { return null; } });
  useEffect(() => {
    let on = true;
    const ask = () => { getStation().then((s) => { if (!on || !s.tle) return; setTle((old) => (old?.[0] === s.tle![0] ? old : s.tle)); try { localStorage.setItem(STATION_KEY, JSON.stringify(s.tle)); } catch { /* blocked */ } }, () => {}); };
    ask();
    const h = setInterval(ask, 6 * 3600_000);
    return () => { on = false; clearInterval(h); };
  }, []);
  return tle;
}

const LIGHT_KEY = "stjarnklart-lights";
/** What was known last of the light over each place, which is good: it changes once a year. */
const lights = ((): Map<string, number> => { try { const v: unknown = JSON.parse(localStorage.getItem(LIGHT_KEY) ?? "[]"); return new Map(Array.isArray(v) ? (v as [string, number][]).filter((x) => typeof x?.[1] === "number") : []); } catch { return new Map(); } })();
async function askLight(place: string): Promise<number | null> {
  const { ratio } = await getLight(place);
  if (ratio !== null) { lights.delete(place); lights.set(place, ratio); try { localStorage.setItem(LIGHT_KEY, JSON.stringify([...lights].slice(-40))); } catch { /* blocked */ } }
  return ratio;
}
/** How bright the sky is over a place. */
export function useLight(place: string): number | null {
  const [, again] = useState(0);
  useEffect(() => { let on = true; askLight(place).then(() => { if (on) again((n) => n + 1); }, () => {}); return () => { on = false; }; }, [place]);
  return lights.get(place) ?? null;
}

/** The night over each of the places one has saved, with the clouds there and not at home. */
export function useSpotNights(spots: Spot[], date: string): SpotNight[] {
  const [clouds, setClouds] = useState<Record<string, Clouds>>({}), key = spots.map((s) => hereId(s.lat, s.lon)).join(" ");
  useEffect(() => {
    let on = true;
    for (const id of new Set(key.split(" ").filter(Boolean))) void Promise.allSettled([askLight(id), getClouds(id)]).then(([, c]) => { if (on) setClouds((old) => ({ ...old, [id]: c.status === "fulfilled" ? cloudMap(c.value) : (old[id] ?? new Map()) })); });
    return () => { on = false; };
  }, [key, date]);
  return useMemo(() => spots.map((spot) => { const place = placeOf(hereId(spot.lat, spot.lon))!; return { spot, ratio: lights.get(place.id) ?? null, night: createNight(date, place, clouds[place.id]) }; }), [spots, date, clouds]);
}
/** Which way it gets darker from a place. Null while it is being worked out. */
export function useNearby(place: string): Ring[] | null {
  const [got, setGot] = useState<{ place: string; rings: Ring[] } | null>(null);
  useEffect(() => { let on = true; getNearby(place).then((n) => { if (on) setGot(n); }, () => { if (on) setGot({ place, rings: [] }); }); return () => { on = false; }; }, [place]);
  return got?.place === place ? got.rings : null;
}

const SEAT_KEY = "stjarnklart-seat";
/** Out at one of the places: for the rest of the night everything is reckoned from there, and home stays home. */
export function useSeat(spots: Spot[], night: string): [Spot | null, (s: Spot | null) => void] {
  const [seat, setSeat] = useState<{ id: string; night: string } | null>(() => { try { return JSON.parse(localStorage.getItem(SEAT_KEY) ?? "null") as { id: string; night: string } | null; } catch { return null; } });
  const sit = (s: Spot | null) => { const v = s && { id: s.id, night }; setSeat(v); try { if (v) localStorage.setItem(SEAT_KEY, JSON.stringify(v)); else localStorage.removeItem(SEAT_KEY); } catch { /* blocked */ } };
  return [seat?.night === night ? (spots.find((s) => s.id === seat.id) ?? null) : null, sit];
}

/** The forecast for northern lights, a few hours old at most. Not kept: an old one is worth nothing. */
export function useAurora(): Kp {
  const [kp, setKp] = useState<Kp>([]);
  useEffect(() => {
    let on = true;
    const ask = () => { if (!document.hidden) getAurora().then((a) => { if (on) setKp(a.kp); }, () => {}); };
    ask();
    const h = setInterval(ask, 30 * 60_000);
    document.addEventListener("visibilitychange", ask);
    return () => { on = false; clearInterval(h); document.removeEventListener("visibilitychange", ask); };
  }, []);
  return kp;
}
