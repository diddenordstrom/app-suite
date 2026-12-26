import { useSyncExternalStore } from "react";
import type { PersonPatch } from "@/shared/api";
import { newPerson } from "@/shared/people";
import { DEFAULT_RULES } from "@/shared/rules";
import { ApiError, getHeap, getMe, sendOp, signOut as signOutOnServer, type User } from "./api";
import { turnOff } from "./lock";
import { applyOp, byNewest, noteOf, type Op, type World } from "./ops";
import { clearSnapshot, dequeue, enqueue, type QueuedOp, readQueue, readSnapshot, requeue, writeSnapshot } from "./phoneDb";

/** What the server last said, with the queue on top. */
export interface State extends World {
  /** undefined: not known yet. null: signed out. */
  user: User | null | undefined;
  /** Notes with something the server doesn't have yet. */
  unsent: ReadonlySet<string>;
  failed: number;
  loaded: boolean;
  /** Just done, and possible to take back from the message at the bottom. */
  undo: { text: string; back: () => void } | null;
}

const EMPTY: World = { notes: [], people: [], rules: DEFAULT_RULES };
let state: State = { user: undefined, ...EMPTY, unsent: new Set(), failed: 0, loaded: false, undo: null };
let server = EMPTY;
let queue: QueuedOp[] = [];
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);

/** As it is now, for what is done outside a render. */
export const now = (): State => state;

const mine = () => queue.filter((q) => q.userId === state.user?.id);
function show() {
  const q = mine();
  set({ ...q.reduce<World>((w, { op }) => applyOp(w, op), server), unsent: new Set(q.flatMap(({ op }) => noteOf(op) ?? [])), failed: q.filter((x) => x.failed).length });
}

/** Pictures the server may not have yet, as addresses; kept while the app is open so they don't blink when sent. */
const local = new Map<string, { data: string; small: string }>();
const jpeg = (b: ArrayBuffer) => URL.createObjectURL(new Blob([b], { type: "image/jpeg" }));
export function pictureUrl(note: string, pic: string, size: "data" | "small"): string {
  const waiting = queue.find((q) => q.op.kind === "picture" && q.op.picture.id === pic)?.op;
  if (waiting?.kind === "picture" && !local.has(pic)) local.set(pic, { data: jpeg(waiting.data), small: jpeg(waiting.small) });
  return local.get(pic)?.[size] ?? `/api/notes/${note}/pictures/${pic}${size === "small" ? "?small=1" : ""}`;
}

/** Counts up with every change, so an answer that was on its way when the user did something is not trusted. */
let changes = 0;

/** Does it: on the phone first (so it survives the app being closed), on screen, then on the server. */
export async function act(op: Op): Promise<void> {
  const userId = state.user!.id;
  changes++;
  const entry: QueuedOp = { n: 0, userId, op };
  try { entry.n = await enqueue({ userId, op }); } catch (err) { console.error("could not save on the phone", err); entry.n = -Date.now(); }
  queue.push(entry);
  show();
  void sync();
}

let undoTimer: ReturnType<typeof setTimeout> | undefined;
/** Says what was just done and offers to take it back. */
export function offerUndo(text: string, back: () => void) {
  clearTimeout(undoTimer);
  set({ undo: { text, back } });
  undoTimer = setTimeout(() => set({ undo: null }), 8000);
}
export function undo() {
  const { undo: u } = state;
  set({ undo: null });
  u?.back();
}

/** Changes a person's details; the person is added when there are none yet. */
export const savePerson = (tag: string, patch: PersonPatch) => act({ kind: "person", tag, patch, at: Date.now() });

/** Sends the queue in order. Stops when the server can't be reached; sets aside what it refuses. */
async function flush() {
  for (let q = mine().find((x) => !x.failed); q; q = mine().find((x) => !x.failed)) {
    try {
      await sendOp(q.op);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 0 || status === 401 || status >= 500 || status === 429) throw err;
      // Changing a note that is gone is not worth a warning; a note that can't be saved is.
      if (status !== 404 || q.op.kind === "text" || q.op.kind === "voice" || q.op.kind === "picture") {
        q.failed = true;
        if (q.n > 0) await requeue(q).catch(() => {});
        continue;
      }
    }
    queue = queue.filter((x) => x !== q);
    if (q.n > 0) await dequeue(q.n).catch(() => {});
    // Until the fresh list arrives, what was just sent stays on screen.
    server = applyOp(server, q.op);
  }
}

let syncing: Promise<void> | null = null;
let again = false;
export function sync(): Promise<void> {
  if (syncing) { again = true; return syncing; }
  return (syncing = (async () => {
    try {
      do {
        again = false;
        if (!state.user) return;
        await flush();
        const before = changes;
        const fresh = await getHeap();
        if (before !== changes) { again = true; continue; }
        // Again, in the phone's own time zone.
        server = { ...fresh, notes: byNewest(fresh.notes) };
        show();
        set({ loaded: true });
        await writeSnapshot({ user: state.user, ...server }).catch(() => {});
      } while (again);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) set({ user: null });
      show();
    } finally { syncing = null; }
  })());
}

export async function retryFailed() {
  for (const q of mine().filter((x) => x.failed)) { q.failed = false; if (q.n > 0) await requeue(q).catch(() => {}); }
  show();
  void sync();
}

/** False when something is still only on this phone; signing out would lose it. */
export async function signOut(): Promise<boolean> {
  await sync();
  if (mine().length) return false;
  await signOutOnServer();
  await clearSnapshot().catch(() => {});
  turnOff();
  location.href = "/";
  return true;
}

const POLL_MS = 4000;
let started = false;
/** Starts with what the phone has, so the app opens without a connection, then asks the server. */
export async function start() {
  if (started) return;
  started = true;
  const [snapshot, saved] = await Promise.all([readSnapshot().catch(() => undefined), readQueue().catch(() => [] as QueuedOp[])]);
  queue = saved;
  if (snapshot) { server = { notes: snapshot.notes.map((n) => ({ ...n, remindAt: n.remindAt ?? null, happenedOn: n.happenedOn ?? null })), // Saved by an earlier version, a person may lack what has been added since.
    people: snapshot.people.map((p) => ({ ...newPerson(p.tag, p.addedAt), ...p })), rules: { ...DEFAULT_RULES, ...snapshot.rules } }; set({ user: snapshot.user, loaded: true }); show(); }
  const refresh = async () => {
    try {
      const user = await getMe();
      if (user?.id !== state.user?.id) { server = EMPTY; set({ user, ...server, loaded: false }); if (!user) await clearSnapshot().catch(() => {}); }
      else set({ user });
    } catch { if (state.user === undefined) set({ user: null }); }
    await sync();
  };
  await refresh();
  window.addEventListener("online", () => void refresh());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void refresh(); });
  setInterval(() => {
    if (document.hidden || !state.user) return;
    if (mine().some((q) => !q.failed) || state.notes.some((n) => n.recordings.some((x) => x.status === "waiting"))) void sync();
  }, POLL_MS);
}
