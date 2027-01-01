import { loadAuthConfig, type AuthConfig } from "@homelab/server-kit";

export interface Config extends AuthConfig {
  port: number;
  databasePath: string;
  /** Where "today" is, for what counts as cooked. */
  timeZone: string;
  /** The MCP endpoint and its OAuth server, for connecting Claude. Off by default in production. */
  mcpEnabled: boolean;
  /** Kvitt on the inside network and the key both apps share. Either one empty = the shopping list can only be copied. */
  kvitt: { url: string; key: string };
  /** What ICA's own app registers itself with (ica.ts). Not ours to publish, so it is kept with the secrets. Empty = no ICA. */
  icaAppSecret: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3800);
  if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer");
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  const auth = loadAuthConfig(env, { databasePath, publicUrl: "http://localhost:5240" });
  const key = env.KVITT_KEY ?? "";
  if (auth.production && key && key.length < 32) throw new Error("KVITT_KEY must be at least 32 characters");
  return {
    ...auth, port, databasePath, timeZone: env.TIME_ZONE || "Europe/Stockholm",
    mcpEnabled: env.MCP_ENABLED ? env.MCP_ENABLED === "true" : !auth.production,
    kvitt: { url: (env.KVITT_URL ?? "").replace(/\/$/, ""), key },
    icaAppSecret: env.ICA_APP_SECRET ?? "",
  };
}
