import { loadAuthConfig, type AuthConfig } from "@homelab/server-kit";

export interface Config extends AuthConfig {
  port: number;
  databasePath: string;
  /** The key Recept uses to add a week's shopping to a list (routes/recept.ts). Empty = that door is closed. */
  receptKey: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  const auth = loadAuthConfig(env, { databasePath, publicUrl: "http://localhost:5180" });
  const receptKey = env.RECEPT_KEY ?? "";
  if (auth.production && receptKey && receptKey.length < 32) throw new Error("RECEPT_KEY must be at least 32 characters");
  return { ...auth, port: Number(env.PORT ?? 3100), databasePath, receptKey };
}
