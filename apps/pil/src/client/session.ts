import type { Me } from "./api";
import { daysAgo, shortDate } from "./statsFormat";

export const ANONYMOUS: Me = { user: null, admin: false, authMode: null };

/** Reads the /api/me answer defensively: anything unexpected counts as signed out. */
export function parseMe(v: unknown): Me {
  if (!v || typeof v !== "object") return ANONYMOUS;
  const o = v as Record<string, unknown>;
  const u = o.user && typeof o.user === "object" ? (o.user as Record<string, unknown>) : null;
  const authMode = o.authMode === "dev" || o.authMode === "oidc" || o.authMode === "demo" ? o.authMode : null;
  return {
    user: u ? { name: typeof u.name === "string" ? u.name : null, email: typeof u.email === "string" ? u.email : null } : null,
    admin: !!u && o.admin === true,
    authMode,
  };
}

/** Full-page navigation target for signing in; the server sends the visitor back to `returnTo`. */
export const loginHref = (returnTo: string): string => `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

/** "i dag" / "i går" / "2 dec" for the admin list's last-active column. */
export function lastActiveText(ts: number, now: number, locale: string, words: { today: string; yesterday: string }): string {
  const d = daysAgo(ts, now);
  if (d <= 0) return words.today;
  if (d === 1) return words.yesterday;
  return shortDate(ts, now, locale);
}
