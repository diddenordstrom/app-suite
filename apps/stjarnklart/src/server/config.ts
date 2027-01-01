import { loadAuthConfig, type AuthConfig } from "@homelab/server-kit";

export interface Config extends AuthConfig {
  port: number;
  databasePath: string;
  /** Where cloud cover is fetched from. */
  forecastUrl: string;
  /** Where the space station's orbit is fetched from. */
  orbitUrl: string;
  /** Where the light pollution atlas is. */
  atlasUrl: string;
  /** Where the forecast for northern lights is. */
  spaceWeatherUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 4300);
  if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer");
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  return { ...loadAuthConfig(env, { databasePath, publicUrl: "http://localhost:5290" }), port, databasePath, forecastUrl: (env.OPEN_METEO_URL ?? "https://api.open-meteo.com").replace(/\/$/, ""), orbitUrl: (env.CELESTRAK_URL ?? "https://celestrak.org").replace(/\/$/, ""), atlasUrl: (env.LIGHT_ATLAS_URL ?? "https://djlorenz.github.io").replace(/\/$/, ""), spaceWeatherUrl: (env.SPACE_WEATHER_URL ?? "https://services.swpc.noaa.gov").replace(/\/$/, "") };
}
