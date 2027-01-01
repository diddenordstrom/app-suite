import { loadAuthConfig, type AuthConfig } from "@homelab/server-kit";

export interface Config extends AuthConfig {
  port: number;
  databasePath: string;
  /** Audiobookshelf servers on this server's own network ("https://books.example.com"), which readers may connect to all the same. */
  audiobookshelf: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databasePath = env.DATABASE_PATH ?? "./data/app.db";
  return { ...loadAuthConfig(env, { databasePath, publicUrl: "http://localhost:5270" }), port: Number(env.PORT ?? 4100), databasePath,
    audiobookshelf: (env.AUDIOBOOKSHELF_TRUSTED ?? "").split(",").map((u) => u.trim()).filter(Boolean).map((u) => new URL(u).origin),
  };
}
