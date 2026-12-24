import type { Note } from "@/shared/api";
import type { User } from "./api";
import type { Op } from "./ops";

/** What is kept on the phone (IndexedDB): the last heap seen, and the ops the server doesn't have yet. */
export interface QueuedOp { n: number; userId: number; op: Op; /** The server refused it; kept until the user tries again. */ failed?: boolean }
export interface Snapshot { user: User; notes: Note[] }

let opening: Promise<IDBDatabase> | undefined;
const open = () => (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open("notis", 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore("kv");
    r.result.createObjectStore("queue", { keyPath: "n", autoIncrement: true });
  };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => { opening = undefined; reject(r.error); };
}));

async function run<T>(store: "kv" | "queue", mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(store, mode);
  const req = f(tx.objectStore(store));
  return new Promise<T>((resolve, reject) => {
    // Done when the transaction is, not the request: only then is it on disk.
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const readSnapshot = () => run<Snapshot | undefined>("kv", "readonly", (s) => s.get("snapshot"));
export const writeSnapshot = (v: Snapshot) => run("kv", "readwrite", (s) => s.put(v, "snapshot"));
export const clearSnapshot = () => run("kv", "readwrite", (s) => s.delete("snapshot"));
export const readQueue = () => run<QueuedOp[]>("queue", "readonly", (s) => s.getAll());
export const enqueue = (q: Omit<QueuedOp, "n">) => run("queue", "readwrite", (s) => s.add(q)) as Promise<number>;
export const requeue = (q: QueuedOp) => run("queue", "readwrite", (s) => s.put(q));
export const dequeue = (n: number) => run("queue", "readwrite", (s) => s.delete(n));
