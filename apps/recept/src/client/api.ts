import type { Course, Draft, KvittHousehold, LinkInfo, Meal, NoteKind, Prefs, RecipeInput, SendRequest, Span, State, Swapped } from "@/shared/api";

export interface User { id: number; name: string | null; email: string | null; /** Came in by the household's link. */ guest: boolean }

/** `status` 0: the server could not be reached. */
export class ApiError extends Error {
  constructor(readonly status: number, message = `request failed (${status})`) { super(message); }
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try { res = await fetch(`/api${path}`, { cache: "no-store", ...init }); } catch { throw new ApiError(0); }
  // The proxy in front of the app answers with these when the app itself is down.
  if ([502, 503, 504].includes(res.status) || res.status >= 520) throw new ApiError(0);
  if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => null)) as { error?: string } | null)?.error);
  return res;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const read = async <T>(path: string, init?: RequestInit): Promise<T> => (await send(path, init)).json() as Promise<T>;

export const getMe = async () => (await read<{ user: User | null }>("/me")).user;
export const getState = () => read<State>("/state");
export const signOut = () => send("/auth/logout", { method: "POST" });
export const leaveAsGuest = () => send("/guest", { method: "DELETE" });
export const loginHref = () => `/api/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`;

export const readLink = (url: string) => read<Draft>("/link", json("POST", { url }));
export const addRecipe = async (r: RecipeInput & { imageUrl?: string | null }) => (await read<{ id: number }>("/recipes", json("POST", r))).id;
export const saveRecipe = (id: number, r: RecipeInput) => send(`/recipes/${id}`, json("PUT", r));
export const removeRecipe = (id: number) => send(`/recipes/${id}`, { method: "DELETE" });
/** null takes the tag away from every recipe. */
export const changeTag = (from: string, to: string | null) => send("/tags", json("POST", { from, to }));
export const saveRemark = (id: number, comment: string) => send(`/recipes/${id}/remark`, json("PUT", { comment }));
export const setExcluded = (id: number, excluded: boolean) => send(`/recipes/${id}/excluded`, json("PUT", { excluded }));
export const setFavourite = (id: number, favourite: boolean) => send(`/recipes/${id}/favourite`, json("PUT", { favourite }));
export const pictureUrl = (id: number, version: number) => `/api/recipes/${id}/picture?v=${version}`;
export const savePicture = (id: number, data: Blob) => send(`/recipes/${id}/picture`, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: data });
export const removePicture = (id: number) => send(`/recipes/${id}/picture`, { method: "DELETE" });

export const addMeal = async (m: { recipeId: number; date: string; servings: number; cooked?: boolean; swapped?: Swapped[] }) => (await read<{ id: number }>("/meals", json("POST", m))).id;
export const changeMeal = (id: number, to: { date?: string; servings?: number; course?: Course; /** `on`: something else is used for the ingredient. */ swap?: Swapped & { on: boolean } }) => send(`/meals/${id}`, json("PATCH", to));
/** The two change days with each other. */
export const tradeMeals = (id: number, other: number) => send(`/meals/${id}/trade`, json("POST", { with: other }));
export const setThawed = (id: number, done: boolean) => send(`/meals/${id}/thawed`, json("PUT", { done }));
export const planWeeks = (start: string, weeks: number, meals: { recipeId: number; date: string; servings: number }[]) => send("/periods", json("POST", { start, weeks, meals }));
export const savePrefs = (p: Pick<Prefs, "people" | "lunches"> & { weeks?: number; lessWaste?: boolean; frozen?: Partial<Prefs["frozen"]> }) => send("/prefs", json("PUT", p));
/** What they don't eat and when they shop; only what is given is changed. */
export const saveHabits = (h: Partial<Pick<Prefs, "avoid" | "lactoseFree" | "shopping">>) => send("/habits", json("PUT", h));
/** The note on how it works is read. */
export const closeIntro = () => send("/intro", { method: "POST" });
export const setStaple = (s: { name: string; easy?: boolean; out?: boolean; remove?: boolean }) => send("/staples", json("POST", s));
export const buyAgain = (span: Span) => send("/shopping/again", json("POST", span));
export const getReminder = async () => (await read<{ time: string }>("/reminder")).time;
export const saveReminder = (time: string) => send("/reminder", json("PUT", { time }));
/** So that the server can tell the phone when a timer runs out while the app is closed. */
export const putTimer = (id: string, recipe: number, step: number, left: number) => send(`/timers/${id}`, json("PUT", { recipe, step, left }));
export const dropTimer = (id: string) => send(`/timers/${id}`, { method: "DELETE" });
/** For the shared notification hook (usePush). */
export const pushRequest = (path: string, o: { method?: string; body?: unknown } = {}) => read<unknown>(path, o.method ? json(o.method, o.body ?? {}) : undefined);
export const setNote = (date: string, kind: NoteKind | null) => send(`/days/${date}`, json("PUT", { kind }));
export const clearWeek = (monday: string) => send(`/periods/${monday}`, { method: "DELETE" });
export const removeMeal = (id: number) => send(`/meals/${id}`, { method: "DELETE" });
/** Puts back one that was just taken off, with what was bought and thawed for it. */
export const restoreMeal = ({ recipeId, date, servings, course, sent, freshSent, thawed, swapped }: Meal) => send("/meals", json("POST", { recipeId, date, servings, course, swapped, was: { sent, freshSent, thawed } }));
export const getKvitt = async () => (await read<{ households: KvittHousehold[] }>("/kvitt")).households;
export const sendToIca = (r: SendRequest) => read<{ sent: number }>("/ica/list", json("POST", r));
export const connectIca = (number: string, pin: string) => send("/ica/account", json("POST", { number, pin }));
export const disconnectIca = () => send("/ica/account", { method: "DELETE" });
export const sendToKvitt = (r: SendRequest & { householdId: number }) => read<{ sent: number }>("/kvitt", json("POST", r));

export const EXPORT_URL = "/api/export";
export const getInvite = async () => (await read<{ inviteUrl: string }>("/household")).inviteUrl;
export const newInvite = async () => (await read<{ inviteUrl: string }>("/household/invite", { method: "POST" })).inviteUrl;
export const removeMember = (id: number) => send(`/household/members/${id}`, { method: "DELETE" });
export const getLink = (code: string) => read<LinkInfo>(`/guest/${encodeURIComponent(code)}`);
export const enterAsGuest = (code: string, name: string) => send(`/guest/${encodeURIComponent(code)}`, json("POST", { name }));
export const join = (code: string) => send(`/join/${encodeURIComponent(code)}`, { method: "POST" });

export interface Connections { url: string | null; connections: { clientId: string; name: string }[] }
export const getConnections = () => read<Connections>("/mcp/connections");
export const disconnect = (id: string) => send(`/mcp/connections/${encodeURIComponent(id)}`, { method: "DELETE" });
