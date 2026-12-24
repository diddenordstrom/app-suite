import { loadAuthConfig, type AuthConfig } from "@homelab/server-kit";

export interface Config extends AuthConfig {
  port: number;
  databasePath: string;
  /** The transcription service (services/transcribe). Empty = recordings are kept and wait. */
  transcribeUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3700);
  if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer");
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  return {
    ...loadAuthConfig(env, { databasePath, publicUrl: "http://localhost:5230" }),
    port, databasePath, transcribeUrl: (env.TRANSCRIBE_URL ?? "").replace(/\/$/, ""),
  };
}
