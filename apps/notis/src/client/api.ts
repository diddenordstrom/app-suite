import type { NotesResponse } from "@/shared/api";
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
export const getNotes = async () => ((await (await send("/notes")).json()) as NotesResponse).notes;
export const signOut = () => send("/auth/logout", { method: "POST" });
export const loginHref = () => `/api/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`;
export const audioUrl = (id: string) => `/api/notes/${id}/audio`;
export const EXPORT_URL = "/api/export";

export function sendOp(op: Op): Promise<Response> {
  switch (op.kind) {
    case "text": return send(`/notes/${op.id}`, json("PUT", { text: op.text, tags: op.tags, createdAt: op.createdAt }));
    case "voice": {
      const query = new URLSearchParams([["createdAt", String(op.createdAt)], ...op.tags.map((t) => ["tag", t])]);
      return send(`/notes/${op.id}/audio?${query}`, { method: "PUT", headers: { "content-type": op.mime }, body: op.data });
    }
    case "update": return send(`/notes/${op.id}`, json("PATCH", { text: op.text, tags: op.tags }));
    case "split": return send(`/notes/${op.id}/split`, json("POST", { pieces: op.pieces }));
    case "remove": return send(`/notes/${op.id}`, { method: "DELETE" });
    case "restore": return send(`/notes/${op.note.id}/restore`, { method: "POST" });
    case "retry": return send(`/notes/${op.id}/retry`, { method: "POST" });
  }
}
