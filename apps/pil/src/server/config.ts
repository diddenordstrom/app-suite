import { loadAuthConfig, type AuthConfig } from "@homelab/server-kit";

export interface Config extends AuthConfig {
  port: number;
  databasePath: string;
  /** E-mail addresses (lower case) of the people who may create and manage groups: `PIL_ADMIN_EMAILS`, comma-separated. */
  adminEmails: string[];
}

export const parseAdminEmails = (raw: string | undefined): string[] =>
  (raw ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3600);
  if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer");
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  const auth = loadAuthConfig(env, { databasePath, publicUrl: "http://localhost:5220" });
  // The session secret signs the sign-in cookie as well as the demo cookie; loadAuthConfig already insists on >= 32 chars in production.
  return { ...auth, port, databasePath, adminEmails: parseAdminEmails(env.PIL_ADMIN_EMAILS) };
}
