import type { ErrorCode, NewDraw, Slip, TomteView } from "@/shared/api";

export class ApiError extends Error {
  constructor(readonly code: ErrorCode | "network") { super(code); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new ApiError("network"); }
  const data = (await res.json().catch(() => null)) as T | { error?: ErrorCode } | null;
  if (!res.ok || data === null) throw new ApiError((data as { error?: ErrorCode } | null)?.error ?? "server");
  return data as T;
}
const e = encodeURIComponent;

export const createDraw = (d: NewDraw) => call<{ token: string }>("POST", "/draws", d);
export const getDraw = (token: string) => call<TomteView>("GET", `/draws/${e(token)}`);
/** With `dry` nothing changes: it only says how many slips would. */
export const addPerson = (token: string, p: { name?: string; apart: string[]; dry?: boolean }) => call<{ changes: number; id?: string }>("POST", `/draws/${e(token)}/people`, p);
export const removePerson = (token: string, id: string, dry = false) => call<{ changes: number }>("POST", `/draws/${e(token)}/people/${e(id)}/leave`, { dry });

const slip = (token: string) => `/slips/${e(token)}`;
export const getSlip = (token: string) => call<Slip>("GET", slip(token));
export const openSlip = (token: string) => call<Slip>("POST", `${slip(token)}/open`);
export const saveWishes = (token: string, wishes: string[]) => call<Slip>("PUT", `${slip(token)}/wishes`, { wishes });
export const setBought = (token: string, bought: boolean) => call<Slip>("PUT", `${slip(token)}/bought`, { bought });
export const setHelper = (token: string, h: { id?: string; name?: string; owes: number | null }) => call<Slip>("PUT", `${slip(token)}/helper`, h);
export const setPaid = (token: string) => call<Slip>("POST", `${slip(token)}/paid`);
