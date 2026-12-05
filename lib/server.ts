import "server-only";
import path from "node:path";
import { loadConfig } from "@/lib/config";
import { createCache, cached } from "@/lib/cache";
import { createBlizzardClient } from "@/lib/blizzard/client";
import { createCharacterApi, createProfileExtrasApi } from "@/lib/blizzard/character";
import { getItemTooltip, fetchTooltipJson, fetchWowheadTooltip } from "@/lib/wowhead/tooltip";
import { createCatalogStore, type CatalogStore } from "@/lib/catalog/store";
import { createCatalogJob, type CatalogJob } from "@/lib/catalog/job";
import { downloadCatalog } from "@/lib/catalog/download";
import type { CharacterServiceDeps } from "@/lib/characterService";
import { parseItemStats } from "@/lib/catalog/tooltipStats";
import type { UpgradeServiceDeps } from "@/lib/upgrades/service";
import { loadItemTooltipLines } from "@/lib/wowhead/itemTooltip";
import type { TooltipLine } from "@/lib/wowhead/tooltipLines";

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

let catalog: { store: CatalogStore; job: CatalogJob } | null = null;

export function getCatalog(): { store: CatalogStore; job: CatalogJob } {
  if (!catalog) {
    const cfg = loadConfig();
    const store = createCatalogStore(path.join(cfg.dataDir, "catalog.sqlite"));
    const client = createBlizzardClient(cfg);
    const job = createCatalogJob({
      store,
      run: (onProgress) => downloadCatalog({
        client, fetchTooltip: (id) => fetchTooltipJson(id), onProgress,
        fetchZone: (id) => fetchWowheadTooltip("zone", id, { locale: "es" }),
      }),
    });
    catalog = { store, job };
  }
  return catalog;
}

let upgrades: UpgradeServiceDeps | null = null;

export function getUpgradeServices(): UpgradeServiceDeps {
  if (!upgrades) {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    const client = createBlizzardClient(cfg);
    upgrades = {
      api: createCharacterApi(client, cache),
      extras: createProfileExtrasApi(client, cache),
      catalog: getCatalog().store,
      // Subir la versión de la clave cuando cambie la salida de parseItemStats.
      equippedStats: (id) => cached(cache, `wh:stats:v2:${id}`, null, async () => parseItemStats(await fetchTooltipJson(id))),
    };
  }
  return upgrades;
}

let tooltipService: { lines: (id: number) => Promise<TooltipLine[] | null> } | null = null;

export function getTooltipService(): { lines: (id: number) => Promise<TooltipLine[] | null> } {
  if (!tooltipService) {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    tooltipService = { lines: (id) => loadItemTooltipLines(id, { cache }) };
  }
  return tooltipService;
}
