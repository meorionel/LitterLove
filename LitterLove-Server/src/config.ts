export function readConfig(env: Record<string, string | undefined> = process.env) {
  const portText = env.PORT ?? "3000";
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  const databasePath = env.DATABASE_PATH ?? "./data/litterlove.sqlite";
  if (!databasePath.trim()) throw new Error("DATABASE_PATH cannot be empty");
  return { apiKey: env.API_KEY ?? "", port, hostname: env.HOST ?? "0.0.0.0", databasePath };
}
