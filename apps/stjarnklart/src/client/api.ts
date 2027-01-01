import type { AuroraResponse, CalendarResponse, CloudsResponse, Find, LightResponse, NearbyResponse, Prefs, StateResponse, StationResponse } from "@/shared/api";

import type { Spot } from "@/shared/spots";

export interface User { id: number; name: string | null; email: string | null }

/** `status` 0: the server could not be reached. */
export class ApiError extends Error {
  constructor(readonly status: number) { super(`request failed (${status})`); }
}
async function send(path: string, method = "GET", body?: unknown): Promise<Response> {
  let res: Response;
  try { res = await fetch(`/api${path}`, { method, cache: "no-store", ...(body !== undefined && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }); } catch { throw new ApiError(0); }
  // The proxy in front of the app answers with these when the app itself is down.
  if ([502, 503, 504].includes(res.status) || res.status >= 520) throw new ApiError(0);
  if (!res.ok) throw new ApiError(res.status);
  return res;
}
export const getMe = async () => ((await (await send("/auth/me")).json()) as { user: User | null }).user;
export const getState = async () => (await (await send("/state")).json()) as StateResponse;
export const putFind = ({ id, ...f }: Find) => send(`/finds/${id}`, "PUT", f);
export const dropFind = (id: string) => send(`/finds/${id}`, "DELETE");
export const putSpot = ({ id, ...s }: Spot) => send(`/spots/${id}`, "PUT", s);
export const dropSpot = (id: string) => send(`/spots/${id}`, "DELETE");
export const getNearby = async (place: string) => (await (await send(`/nearby?place=${encodeURIComponent(place)}`)).json()) as NearbyResponse;
export const patchPrefs = (p: Partial<Prefs>) => send("/prefs", "PATCH", p);
export const getClouds = async (place: string) => (await (await send(`/clouds?place=${encodeURIComponent(place)}`)).json()) as CloudsResponse;
export const getAurora = async () => (await (await send("/aurora")).json()) as AuroraResponse;
export const getLight = async (place: string) => (await (await send(`/light?place=${encodeURIComponent(place)}`)).json()) as LightResponse;
export const getStation = async () => (await (await send("/station")).json()) as StationResponse;
/** The link the phone's own calendar subscribes to: looked up, made (anew) or turned off. */
export const calendarLink = async (method: "GET" | "POST" | "DELETE" = "GET", lang?: string) => (await (await send("/calendar", method, method === "POST" ? { lang } : undefined)).json()) as CalendarResponse;
export const signOut = () => send("/auth/logout", "POST");
export const loginHref = () => `/api/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`;
/** For the shared notifications card (@homelab/ui). */
export const pushRequest = async (path: string, o?: { method?: string; body?: unknown }): Promise<unknown> => (await send(path, o?.method, o?.method ? (o.body ?? {}) : undefined)).json();
