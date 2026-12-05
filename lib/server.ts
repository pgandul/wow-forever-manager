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

/**
 * Process-wide singletons kept on globalThis: Next dev re-evaluates this module when it compiles a new
 * route, which would otherwise orphan a running catalog download and allow a second concurrent one.
 */
const registry = globalThis as typeof globalThis & { __wowfServices?: Map<string, unknown> };
function singleton<T>(key: string, create: () => T): T {
  const map = (registry.__wowfServices ??= new Map<string, unknown>());
  if (!map.has(key)) map.set(key, create());
  return map.get(key) as T;
}

export function getServices(): CharacterServiceDeps {
  return singleton("services", () => {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    const api = createCharacterApi(createBlizzardClient(cfg), cache);
    return { api, tooltip: (id: number) => getItemTooltip(id, { cache }) };
  });
}

export function getCatalog(): { store: CatalogStore; job: CatalogJob } {
  return singleton("catalog", () => {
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
    return { store, job };
  });
}

export function getUpgradeServices(): UpgradeServiceDeps {
  return singleton("upgrades", (): UpgradeServiceDeps => {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    const client = createBlizzardClient(cfg);
    return {
      api: createCharacterApi(client, cache),
      extras: createProfileExtrasApi(client, cache),
      catalog: getCatalog().store,
      // Subir la versión de la clave cuando cambie la salida de parseItemStats.
      equippedStats: (id) => cached(cache, `wh:stats:v2:${id}`, null, async () => parseItemStats(await fetchTooltipJson(id))),
    };
  });
}

export function getTooltipService(): { lines: (id: number) => Promise<TooltipLine[] | null> } {
  return singleton("tooltips", () => {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    return { lines: (id: number) => loadItemTooltipLines(id, { cache }) };
  });
}
