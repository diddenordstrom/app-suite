import type { Gang, MatchConfig, Player } from "@/shared/api";
import { t } from "./i18n";
import type { GangMatch } from "./matchCache";

export type { Gang, Player };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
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
    throw new ApiError(failureMessage(res.status, typeof msg === "string" ? msg : undefined), res.status);
  }
  return data as T;
}

const gangPath = (code: string) => `/gangs/${encodeURIComponent(code)}`;

export const createGang = (name: string) => call<Gang>("POST", "/gangs", { name });
export const getGang = (code: string) => call<Gang>("GET", gangPath(code));
export const renameGang = (code: string, name: string) => call<Gang>("PATCH", gangPath(code), { name });
export const addPlayer = (code: string, name: string) => call<Player>("POST", `${gangPath(code)}/players`, { name });
export const updatePlayer = (code: string, id: string, patch: { name?: string; archived?: boolean }) =>
  call<Player>("PATCH", `${gangPath(code)}/players/${encodeURIComponent(id)}`, patch);
export const putMatch = (code: string, m: MatchConfig) => call<unknown>("PUT", `${gangPath(code)}/matches/${encodeURIComponent(m.id)}`, m);
export const deleteMatch = (code: string, id: string) => call<unknown>("DELETE", `${gangPath(code)}/matches/${encodeURIComponent(id)}`);
export const getMatches = (code: string, since?: number) =>
  call<GangMatch[]>("GET", `${gangPath(code)}/matches${since === undefined ? "" : `?since=${since}`}`);
