import "server-only";
import path from "node:path";
import { loadConfig } from "@/lib/config";
import { createCache } from "@/lib/cache";
import { createBlizzardClient } from "@/lib/blizzard/client";
import { createCharacterApi } from "@/lib/blizzard/character";
import { getItemTooltip } from "@/lib/wowhead/tooltip";
import type { CharacterServiceDeps } from "@/lib/characterService";

let services: CharacterServiceDeps | null = null;

export function getServices(): CharacterServiceDeps {
  if (!services) {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    const api = createCharacterApi(createBlizzardClient(cfg), cache);
    services = { api, tooltip: (id) => getItemTooltip(id, { cache }) };
  }
  return services;
}
