import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { awayTooLong } from "@/shared/when";
import { getMe } from "./api";

/**
 * A lock on the app itself, for when somebody else holds the phone while it is open. The phone's own check (Face ID,
 * a finger, its passcode) through a passkey made only for this; nothing is sent anywhere, so it works offline. It is a
 * door, not a safe: what is kept on the phone is not encrypted by it. It is set for each phone.
 */
interface Lock { id: string; user: number; /** How long one can be away before it locks; 0: at once. */ minutes: number }
/** covered: out of sight, so that the notes are not in the picture the phone takes of the app. */
type Phase = "open" | "covered" | "locked";

const KEY = "notis:lock";
const AWAY = "notis:lock-away";
const TICKET = "notis:lock-ticket";
export const LOCK_MINUTES = [0, 1, 5, 15, 60] as const;

const get = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const put = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private mode: there is no lock */ } };
function read(): Lock | null {
  try {
    const l = JSON.parse(get(KEY) ?? "null") as Partial<Lock> | null;
    return l && typeof l.id === "string" && typeof l.user === "number" && typeof l.minutes === "number" ? (l as Lock) : null;
  } catch { return null; }
}

const expired = (l: Lock) => { const since = get(AWAY); return awayTooLong(l.minutes, since === null ? null : Number(since), Date.now()); };

interface State { lock: Lock | null; phase: Phase; /** Signing in again did not prove anything. */ refused: boolean }
const first = read();
let state: State = { lock: first, phase: first && expired(first) ? "locked" : "open", refused: false };
const listeners = new Set<() => void>();
function set(patch: Partial<State>) { state = { ...state, ...patch }; for (const l of listeners) l(); }
export const useLock = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
function opened() { put(AWAY, null); set({ phase: "open", refused: false }); }
if (state.phase === "open") put(AWAY, null);

const leave = () => {
  if (!state.lock || state.phase !== "open") return;
  put(AWAY, String(Date.now()));
  // At once: the phone takes its picture of the app right after this.
  flushSync(() => set({ phase: "covered" }));
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) leave();
  else if (state.lock && state.phase === "covered") { if (expired(state.lock)) set({ phase: "locked" }); else opened(); }
});
window.addEventListener("pagehide", leave);
// Back from another page without being loaded anew.
window.addEventListener("pageshow", (e) => { if (e.persisted && state.lock && state.phase === "covered") { if (expired(state.lock)) set({ phase: "locked" }); else opened(); } });

const random = () => crypto.getRandomValues(new Uint8Array(32));
const encode = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const canLock = async (): Promise<boolean> => {
  try { return "PublicKeyCredential" in window && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
};

/** Makes the passkey, which asks for the face once. Throws when the user says no. */
export async function turnOn(user: { id: number; name: string }, minutes: number) {
  const made = (await navigator.credentials.create({ publicKey: {
    challenge: random(), rp: { name: "Notis" },
    // The same every time, so that turning it on again replaces the passkey instead of adding one.
    user: { id: new TextEncoder().encode(`notis-lock-${user.id}`), name: `${user.name} (lås)`, displayName: "Notis (lås)" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "discouraged", userVerification: "required" },
    attestation: "none", timeout: 60_000,
  } })) as PublicKeyCredential | null;
  if (!made) throw new Error("no passkey");
  keep({ id: encode(made.rawId), user: user.id, minutes });
}
function keep(lock: Lock | null) { put(KEY, lock && JSON.stringify(lock)); if (!lock) put(AWAY, null); set({ lock }); }
export const setMinutes = (minutes: number) => { if (state.lock) keep({ ...state.lock, minutes }); };
export const turnOff = () => keep(null);

let asking = false;
/** Asks the phone who it is. False when it was not answered, or when the phone wants a tap first. */
export async function unlock(): Promise<boolean> {
  const { lock } = state;
  if (!lock || asking) return false;
  asking = true;
  try {
    const answer = (await navigator.credentials.get({ publicKey: { challenge: random(), allowCredentials: [{ type: "public-key", id: decode(lock.id), transports: ["internal"] }], userVerification: "required", timeout: 60_000 } })) as PublicKeyCredential | null;
    // Bit 2: the phone checked who it was, and not only that somebody was there.
    const seen = answer && (new Uint8Array((answer.response as AuthenticatorAssertionResponse).authenticatorData)[32] & 4) !== 0;
    if (seen) opened();
    return !!seen;
  } catch { return false; } finally { asking = false; }
}

/** The other way in: a new sign-in, which the server sees to that it is new. It comes back with the ticket. */
export function signInHref(): string {
  const ticket = encode(random().buffer).replace(/[^a-zA-Z0-9]/g, "");
  put(TICKET, ticket);
  const url = new URL(location.href);
  url.searchParams.set("olast", ticket);
  return `/api/auth/login?fresh=1&returnTo=${encodeURIComponent(url.pathname + url.search)}`;
}

/** Whether one just came back from it. The address is cleaned before anything reads it. */
async function back() {
  const url = new URL(location.href);
  const [ticket, stale] = [url.searchParams.get("olast"), url.searchParams.has("inte-ny")];
  if (!ticket && !stale) return;
  url.searchParams.delete("olast");
  url.searchParams.delete("inte-ny");
  history.replaceState(history.state, "", url);
  const kept = get(TICKET);
  put(TICKET, null);
  if (!state.lock || state.phase !== "locked") return;
  if (stale || !ticket || ticket !== kept) return set({ refused: true });
  // Someone else's account does not open this one's notes.
  try { if ((await getMe())?.id === state.lock.user) opened(); else set({ refused: true }); } catch { set({ refused: true }); }
}
void back();
