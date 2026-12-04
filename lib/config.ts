export type Region = "eu" | "us" | "kr" | "tw";

export interface AppConfig {
  clientId: string;
  clientSecret: string;
  region: Region;
  locale: string;
  dataDir: string;
}

const REGIONS: Region[] = ["eu", "us", "kr", "tw"];

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const clientId = env.BLIZZARD_CLIENT_ID?.trim();
  const clientSecret = env.BLIZZARD_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Faltan BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET en el entorno (.env)");
  }
  const region = (env.BLIZZARD_REGION?.trim() || "eu").toLowerCase() as Region;
  if (!REGIONS.includes(region)) {
    throw new Error(`BLIZZARD_REGION inválida: ${region} (usa eu, us, kr o tw)`);
  }
  return {
    clientId,
    clientSecret,
    region,
    locale: env.BLIZZARD_LOCALE?.trim() || "es_ES",
    dataDir: env.DATA_DIR?.trim() || "./data",
  };
}
