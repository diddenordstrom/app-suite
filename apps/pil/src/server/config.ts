import { demoConfig } from "@homelab/server-kit";

export interface Config {
  port: number;
  databasePath: string;
  publicUrl: string;
  /** Signs the demo cookie. Pil has no sign-in, so this is all it is for. */
  sessionSecret: string;
  production: boolean;
  /** Demo mode: each visitor gets their own throwaway database (docs/decisions/demo-mode.md). */
  demo: { enabled: boolean; dir: string };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3600);
  if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer");
  const production = env.NODE_ENV === "production";
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  const demo = demoConfig(env, databasePath, production);
  if (production && demo.enabled && (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32))
    throw new Error("SESSION_SECRET (>= 32 chars) is required in production when DEMO_ENABLED=true");
  return { port, databasePath, publicUrl: env.PUBLIC_URL ?? "http://localhost:5220", sessionSecret: env.SESSION_SECRET ?? "dev-secret", production, demo };
}
