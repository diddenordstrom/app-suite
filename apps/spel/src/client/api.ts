import type { ErrorCode, Mode, Room } from "@/shared/api";

export class ApiError extends Error {
  constructor(readonly code: ErrorCode | "network") { super(code); }
}
const path = (code: string) => `/api/rooms/${encodeURIComponent(code)}`;

async function call<T>(method: string, url: string, key: string | null, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (key) headers["x-key"] = key;
  let res: Response;
  // keepalive: the press that starts a round also opens Spotify, which may put this page to sleep at once.
  try { res = await fetch(url, { method, headers, keepalive: true, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new ApiError("network"); }
  const data = (await res.json().catch(() => null)) as T | { error?: ErrorCode } | null;
  if (!res.ok || data === null) throw new ApiError((data as { error?: ErrorCode } | null)?.error ?? "server");
  return data as T;
}

export const createRoom = (mode: Mode, solo: boolean) => call<{ code: string; key: string }>("POST", "/api/rooms", null, { mode, solo });
export const getRoom = (code: string, key: string | null) => call<Room>("GET", path(code), key);
export const joinRoom = (code: string, name: string) => call<{ key: string }>("POST", `${path(code)}/players`, null, { name });
export type Action = "begin" | "skip" | "again" | "remove" | "leave" | "place" | "hint" | "answer" | "hurry" | "buy";
export const act = (code: string, key: string | null, action: Action, body: object) => call<Room>("POST", `${path(code)}/${action}`, key, body);
export const liveUrl = (code: string, key: string | null) => `${path(code)}/live${key ? `?key=${encodeURIComponent(key)}` : ""}`;
