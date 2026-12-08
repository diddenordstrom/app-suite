import type { Gang, MatchConfig, Player } from "@/shared/api";
import type { TrainingMode, TrainingOptions } from "@/shared/training";
import type { MatchEvent } from "@/shared/match";
import { t } from "./i18n";
import type { GangMatch } from "./matchCache";

export type { Gang, Player };

export class ApiError extends Error {
  /** `data` is the error response's body, for the callers that read more than the message (a 409 on a match carries it). */
  constructor(message: string, readonly status: number, readonly data?: unknown) {
    super(message);
  }
}

function failureMessage(status: number, serverMsg: string | undefined): string {
  if (status === 404) return t("error.unknownCode");
  if (status === 409) return t("error.nameTaken");
  if (status === 429) return t("error.tooMany");
  if (status >= 500) return t("error.server");
  return serverMsg ?? t("error.requestFailed", { status });
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(t("error.network"), 0);
  }
  const data = (await res.json().catch(() => null)) as T | { error?: unknown } | null;
  if (!res.ok) {
    const msg = (data as { error?: unknown } | null)?.error;
    throw new ApiError(failureMessage(res.status, typeof msg === "string" ? msg : undefined), res.status, data);
  }
  return data as T;
}

const gangPath = (code: string) => `/gangs/${encodeURIComponent(code)}`;

/** Whether this visitor is in the demo (served from their own throwaway database). */
export const getDemo = () => call<{ demo: boolean }>("GET", "/health").then((h) => h.demo === true);
export const endDemoOnServer = () => call<unknown>("POST", "/auth/logout");

export interface Me { user: { name: string | null; email: string | null } | null; admin: boolean; authMode: "dev" | "oidc" | "demo" | null }
export const getMe = () => call<unknown>("GET", "/me");
/** What the admin list shows per gang. */
export interface AdminGang { id: string; name: string; code: string; createdAt: number; players: number; matches: number; lastActive: number }
export const adminGangs = () => call<AdminGang[]>("GET", "/admin/gangs");
const adminPath = (id: string) => `/admin/gangs/${encodeURIComponent(id)}`;
export const adminRenameGang = (id: string, name: string) => call<{ id: string; name: string; code: string }>("PATCH", adminPath(id), { name });
export const adminChangeCode = (id: string) => call<{ code: string }>("POST", `${adminPath(id)}/code`);
export const adminDeleteGang = (id: string) => call<unknown>("DELETE", adminPath(id));
export const signOutOnServer = () => call<unknown>("POST", "/auth/logout");

export const createGang = (name: string) => call<Gang>("POST", "/gangs", { name });
export const getGang = (code: string) => call<Gang>("GET", gangPath(code));
export const renameGang = (code: string, name: string) => call<Gang>("PATCH", gangPath(code), { name });
export const changeGangCode = (code: string) => call<{ code: string }>("POST", `${gangPath(code)}/code`);
export const addPlayer = (code: string, name: string) => call<Player>("POST", `${gangPath(code)}/players`, { name });
export const updatePlayer = (code: string, id: string, patch: { name?: string; archived?: boolean }) =>
  call<Player>("PATCH", `${gangPath(code)}/players/${encodeURIComponent(id)}`, patch);
/**
 * Saves the match. With `baseRev` (the server revision this phone last saw) the server refuses with 409 when
 * another phone changed the match since; the error's `data.match` is then the current copy.
 */
export const putMatch = (code: string, m: MatchConfig, baseRev?: number) =>
  call<GangMatch>("PUT", `${gangPath(code)}/matches/${encodeURIComponent(m.id)}`, { ...m, baseRev });
export const getMatch = (code: string, id: string) => call<GangMatch>("GET", `${gangPath(code)}/matches/${encodeURIComponent(id)}`);
/** Where a phone following a match gets its changes (Server-Sent Events, see the server's `/live`). */
export const liveMatchUrl = (code: string, id: string) => `/api${gangPath(code)}/matches/${encodeURIComponent(id)}/live`;
export const deleteMatch = (code: string, id: string) => call<unknown>("DELETE", `${gangPath(code)}/matches/${encodeURIComponent(id)}`);
export const getMatches = (code: string, since?: number) =>
  call<GangMatch[]>("GET", `${gangPath(code)}/matches${since === undefined ? "" : `?since=${since}`}`);

/** A training session as the client keeps it and the server's PUT /gangs/:code/trainings/:id takes it. */
export interface TrainingConfig {
  id: string;
  playerId: string;
  mode: TrainingMode;
  options: TrainingOptions;
  events: MatchEvent[];
  startedAt: number;
}
export type GangTraining = TrainingConfig & { updatedAt: number; finishedAt: number | null; score: number | null };

export const putTraining = (code: string, s: TrainingConfig) =>
  call<unknown>("PUT", `${gangPath(code)}/trainings/${encodeURIComponent(s.id)}`, { playerId: s.playerId, mode: s.mode, options: s.options, events: s.events, startedAt: s.startedAt });
export const deleteTraining = (code: string, id: string) => call<unknown>("DELETE", `${gangPath(code)}/trainings/${encodeURIComponent(id)}`);
export const getTrainings = (code: string, since?: number) =>
  call<GangTraining[]>("GET", `${gangPath(code)}/trainings${since === undefined ? "" : `?since=${since}`}`);
