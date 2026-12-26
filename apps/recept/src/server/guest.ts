import type { Context } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { AuthUser } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Kitchen } from "./kitchen";

const COOKIE = "gast";
// The longest a browser keeps one; it starts over with every visit.
const MAX_AGE = 400 * 24 * 3600;

/**
 * People who come in by the household's link, without an account. The signed cookie says who they are and which link
 * they used; when the link is changed it no longer fits, and everyone who came by the old one is out.
 */
export function createGuests(kitchen: Kitchen, config: Config) {
  const options = { httpOnly: true, sameSite: "Lax" as const, secure: config.production, path: "/", maxAge: MAX_AGE };
  return {
    async current(c: Context): Promise<AuthUser | null> {
      const [id = "", code = ""] = ((await getSignedCookie(c, config.sessionSecret, COOKIE)) || "").split(".");
      return code ? kitchen.guest(Number(id), code) : null;
    },
    enter: (c: Context, userId: number, code: string) => setSignedCookie(c, COOKIE, `${userId}.${code}`, config.sessionSecret, options),
    leave: (c: Context) => { deleteCookie(c, COOKIE, { path: "/" }); },
  };
}
