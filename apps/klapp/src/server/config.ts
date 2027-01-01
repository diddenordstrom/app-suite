export interface Config {
  port: number;
  databasePath: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer");
  return { port, databasePath: env.DATABASE_PATH ?? "./data/app.db" };
}
