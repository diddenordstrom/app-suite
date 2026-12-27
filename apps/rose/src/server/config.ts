export interface Config {
  port: number;
  databasePath: string;
  /** Where a coffee can be bought; null when there is nowhere, and then nobody is asked. */
  coffeeUrl: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3900);
  if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer");
  const coffeeUrl = env.COFFEE_URL?.trim() || null;
  if (coffeeUrl && !/^https:\/\/\S+$/.test(coffeeUrl)) throw new Error("COFFEE_URL must be an https address");
  return { port, databasePath: env.DATABASE_PATH ?? "./data/app.db", coffeeUrl };
}
