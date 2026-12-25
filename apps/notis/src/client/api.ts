import type { CalendarEvent, NotesResponse, Prefs, Trashed } from "@/shared/api";
import type { Op } from "./ops";

export interface User { id: number; name: string | null; email: string | null }

/** `status` 0: the server could not be reached. */
export class ApiError extends Error {
  constructor(readonly status: number) { super(`request failed (${status})`); }
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try { res = await fetch(`/api${path}`, { cache: "no-store", ...init }); } catch { throw new ApiError(0); }
  // The proxy in front of the app answers with these when the app itself is down.
  if ([502, 503, 504].includes(res.status) || res.status >= 520) throw new ApiError(0);
  if (!res.ok) throw new ApiError(res.status);
  return res;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const getMe = async () => ((await (await send("/auth/me")).json()) as { user: User | null }).user;
export const getHeap = async () => (await (await send("/notes")).json()) as NotesResponse;
export const getTrash = async () => ((await (await send("/trash")).json()) as { trash: Trashed[] }).trash;
export const emptyTrash = () => send("/trash", { method: "DELETE" });
export const getPrefs = async () => (await (await send("/prefs")).json()) as Prefs;
export const savePrefs = async (patch: Partial<Prefs>) => (await (await send("/prefs", json("PATCH", patch))).json()) as Prefs;
/** For the shared notifications card (@homelab/ui). */
export const pushRequest = async (path: string, opts?: { method?: string; body?: unknown }): Promise<unknown> => (await send(path, opts?.method ? json(opts.method, opts.body ?? {}) : undefined)).json();
export interface Connections { url: string | null; connections: { clientId: string; name: string }[] }
export const getConnections = async () => (await (await send("/mcp/connections")).json()) as Connections;
export const disconnect = (id: string) => send(`/mcp/connections/${encodeURIComponent(id)}`, { method: "DELETE" });
export const signOut = () => send("/auth/logout", { method: "POST" });
export const loginHref = () => `/api/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`;
export const audioUrl = (note: string, rec: string) => `/api/notes/${note}/audio/${rec}`;
/** The words of a memo so far. Throws when there are none to be had now. */
export const sendLive = async (sound: Blob, signal: AbortSignal) => ((await (await send("/live", { method: "POST", headers: { "content-type": sound.type }, body: sound, signal })).json()) as { text: string }).text;
/** Where the phone's calendar can fetch an event, for ten minutes. */
export const calendarLink = async (note: string, event: CalendarEvent) => ((await (await send(`/notes/${note}/event`, json("POST", event))).json()) as { path: string }).path;
export const EXPORT_URL = "/api/export";

export function sendOp(op: Op): Promise<Response> {
  switch (op.kind) {
    case "text": return send(`/notes/${op.id}`, json("PUT", { text: op.text, tags: op.tags, createdAt: op.createdAt }));
    case "voice": {
      const query = new URLSearchParams([["createdAt", String(op.createdAt)], ...op.tags.map((t) => ["tag", t])]);
      return send(`/notes/${op.id}/audio/${op.rec}?${query}`, { method: "PUT", headers: { "content-type": op.mime }, body: op.data });
    }
    case "update": return send(`/notes/${op.id}`, json("PATCH", { text: op.text, base: op.base, tags: op.tags, links: op.links, remindAt: op.remindAt }));
    case "picture": {
      const { id, width, height } = op.picture;
      const query = new URLSearchParams([["width", String(width)], ["height", String(height)], ["createdAt", String(op.createdAt)], ...op.tags.map((t) => ["tag", t])]);
      const form = new FormData();
      form.set("data", new Blob([op.data], { type: "image/jpeg" }), "p.jpg");
      form.set("small", new Blob([op.small], { type: "image/jpeg" }), "s.jpg");
      return send(`/notes/${op.id}/pictures/${id}?${query}`, { method: "PUT", body: form });
    }
    case "unpicture": return send(`/notes/${op.id}/pictures/${op.pic}`, { method: "DELETE" });
    case "repicture": return send(`/notes/${op.id}/pictures/${op.picture.id}/restore`, { method: "POST" });
    case "rename": return send("/tags/rename", json("POST", { from: op.from, to: op.to }));
    case "dropTag": return send("/tags/drop", json("POST", { tag: op.tag }));
    case "tagMany": return send("/tags/many", json("POST", { tag: op.tag, ids: op.ids, off: op.off }));
    case "rules": return send("/rules", json("PUT", op.rules));
    case "split": return send(`/notes/${op.id}/split`, json("POST", { pieces: op.pieces }));
    case "remove": return send(`/notes/${op.id}`, { method: "DELETE" });
    case "restore": return send(`/notes/${op.note.id}/restore`, { method: "POST" });
    case "person": return send(`/people/${encodeURIComponent(op.tag)}`, json("PUT", op.patch));
    case "forget": return send(`/people/${encodeURIComponent(op.tag)}`, { method: "DELETE" });
    case "retry": return send(`/notes/${op.id}/audio/${op.rec}/retry`, { method: "POST" });
  }
}
