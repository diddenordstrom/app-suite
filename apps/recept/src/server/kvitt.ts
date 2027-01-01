import type { KvittHousehold } from "../shared/api";
import type { Config } from "./config";
import { ApiError } from "./http";

export interface KvittItem { text: string; quantity: string | null; note: string | null }

/** Kvitt's door for this app (apps/kvitt/src/server/routes/recept.ts). The same sign-in means the same `sub` in both. */
export function createKvitt({ url, key }: Config["kvitt"], fetcher: typeof fetch = fetch) {
  async function ask<T>(path: string, body: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetcher(`${url}/api/recept/${path}`, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000), redirect: "error",
      });
    } catch { throw new ApiError(424, "kvitt can't be reached"); }
    if (!res.ok) throw new ApiError(424, `kvitt said no (${res.status})`);
    return (await res.json()) as T;
  }
  return {
    on: !!url && !!key,
    households: async (sub: string) => (await ask<{ households: KvittHousehold[] }>("households", { sub })).households,
    send: (sub: string, householdId: number, title: string, items: KvittItem[]) => ask<{ listId: number }>("list", { sub, householdId, title, items }),
  };
}
export type Kvitt = ReturnType<typeof createKvitt>;
