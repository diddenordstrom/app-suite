import fs from "node:fs";
import { loadAuthConfig, type AuthConfig } from "@homelab/server-kit";

export interface Config extends AuthConfig {
  port: number;
  databasePath: string;
  /**
   * Secret for encrypting Garmin keys at rest (D24). From RUNPLAN_MASTER_KEY or the file in RUNPLAN_MASTER_KEY_FILE:
   * the app was called runplan, and the variable kept its name so the deployed secret needs no change.
   */
  masterKey: string;
  garminBaseUrl: string;
  /**
   * Where the daily token request goes instead of Garmin, when Garmin refuses it from this server
   * (docs/decisions/fartlek-connectors.md). Only that request; the data calls still go to garminBaseUrl.
   */
  garminTokenUrl: string | null;
  /** Sent to the token relay as `X-Relay-Secret`, so only Fartlek can use it. */
  garminRelaySecret: string | null;
  intervalsBaseUrl: string;
  /**
   * Open-Meteo for the weather during runs (docs/decisions/fartlek-weather.md): recent days from the forecast
   * API, older ones from the archive. On in production unless WEATHER=off, off in development unless WEATHER=on
   * (so tests never call out), never in the demo.
   */
  weather: { enabled: boolean; forecastUrl: string; archiveUrl: string };
  /**
   * Who is responsible for the users' data on this server (the GDPR controller), shown in Settings: a name and how
   * to reach them, e.g. "Anna Svensson, anna@example.com". Null on a self-hosted copy that hasn't set it.
   */
  privacyController: string | null;
  /** The MCP endpoint and its OAuth server, for connecting Claude (read-only). Off by default in production. */
  mcpEnabled: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  const auth = loadAuthConfig(env, { databasePath, publicUrl: "http://localhost:5173" });
  const production = auth.production;
  const cfg: Config = {
    ...auth,
    port: Number(env.PORT ?? 3000),
    databasePath,
    masterKey: readSecret(env, "RUNPLAN_MASTER_KEY") ?? "",
    garminBaseUrl: (env.GARMIN_BASE_URL ?? "https://personal.connectapi.garmin.com").replace(/\/$/, ""),
    garminTokenUrl: env.GARMIN_TOKEN_URL?.trim() || null,
    garminRelaySecret: readSecret(env, "GARMIN_RELAY_SECRET") || null,
    mcpEnabled: auth.authMode !== "demo" && (env.MCP_ENABLED ? env.MCP_ENABLED === "true" : !production),
    privacyController: env.PRIVACY_CONTROLLER?.trim() || null,
    intervalsBaseUrl: (env.INTERVALS_BASE_URL ?? "https://intervals.icu").replace(/\/$/, ""),
    weather: {
      enabled: auth.authMode !== "demo" && (env.WEATHER ? env.WEATHER === "on" : production),
      forecastUrl: (env.OPEN_METEO_URL ?? "https://api.open-meteo.com").replace(/\/$/, ""),
      archiveUrl: (env.OPEN_METEO_ARCHIVE_URL ?? "https://archive-api.open-meteo.com").replace(/\/$/, ""),
    },
  };
  if (!cfg.masterKey) {
    if (production) throw new Error("RUNPLAN_MASTER_KEY (or RUNPLAN_MASTER_KEY_FILE) is required in production");
    cfg.masterKey = "dev-only-master-key";
  }
  if (production && cfg.masterKey.length < 32) throw new Error("RUNPLAN_MASTER_KEY must be at least 32 characters");
  return cfg;
}

function readSecret(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const file = env[`${name}_FILE`];
  if (file) return fs.readFileSync(file, "utf8").trim();
  return env[name] || undefined;
}
