import type { BlizzardClient } from "@/lib/blizzard/client";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";
import { parseItemStats } from "@/lib/catalog/tooltipStats";
import { DUNGEONS } from "@/lib/dungeons/dungeons";
import { parseZoneTooltip, type ZoneInfo } from "@/lib/wowhead/zone";

export type Phase = "items" | "tooltips" | "recipes" | "zones";
export interface Progress { phase: Phase; done: number; total: number }
export interface DownloadDeps {
  client: BlizzardClient;
  fetchTooltip: (id: number) => Promise<unknown | null>;
  fetchZone?: (id: number) => Promise<unknown | null>;
  onProgress?: (p: Progress) => void;
  log?: (msg: string) => void;
  concurrency?: number;
  maxLevel?: number;
}

/** Herrería, Peletería, Sastrería, Ingeniería, Alquimia, Encantamiento. */
export const CRAFT_PROFESSIONS = [164, 165, 197, 202, 171, 333];
const EXCLUDED_INVENTORY = new Set(["BODY", "TABARD", "BAG", "AMMO", "QUIVER", "RELIC", "NON_EQUIP"]);

/** Objetos de prueba/placeholder: nivel requerido ≤ 1 pero estadísticas de banda (nivel de objeto alto). */
const PLACEHOLDER_MAX_REQUIRED_LEVEL = 1;
const PLACEHOLDER_MIN_ITEM_LEVEL = 20;

type Localized = Record<string, string | undefined>;
interface SearchResult {
  data: {
    id: number; name: Localized; level: number; required_level: number; is_equippable: boolean;
    inventory_type: { type: string }; item_class: { id: number }; item_subclass: { id: number }; quality: { type: string };
  };
}
interface SearchPage { pageCount?: number; resultCountCapped?: boolean; results: SearchResult[] }
interface Ref { id: number; name?: string }

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

export async function downloadCatalog(deps: DownloadDeps): Promise<{ items: CatalogItem[]; recipes: RecipeRow[]; zones: ZoneInfo[] }> {
  const { client, fetchTooltip } = deps;
  const report = deps.onProgress ?? (() => {});
  const log = deps.log ?? ((m: string) => console.warn("[catalog]", m));
  const size = deps.concurrency ?? 4;
  const maxLevel = deps.maxLevel ?? 60;

  // 1. Objetos por nivel requerido (un error aquí aborta la descarga)
  const byId = new Map<number, CatalogItem>();
  // Blizzard recorta la búsqueda a 1000 resultados; si ocurre, se repite el nivel por calidad.
  const QUALITIES = ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"];
  const search = async (base: string) => {
    const found: SearchResult["data"][] = [];
    let capped = false;
    for (let page = 1; ; page++) {
      const res = await client.fetchJson<SearchPage>(`${base}&orderby=id&_page=${page}`, "static");
      if (res.resultCountCapped) capped = true;
      for (const { data } of res.results) found.push(data);
      if (page >= (res.pageCount ?? 1)) break;
    }
    return { found, capped };
  };
  const add = (list: SearchResult["data"][]) => {
    for (const d of list) {
      if (!d.is_equippable || d.quality.type === "POOR" || EXCLUDED_INVENTORY.has(d.inventory_type.type)) continue;
      if (d.required_level <= PLACEHOLDER_MAX_REQUIRED_LEVEL && d.level > PLACEHOLDER_MIN_ITEM_LEVEL) continue;
      byId.set(d.id, {
        id: d.id, name: d.name.es_ES ?? d.name.en_US ?? `#${d.id}`, icon: null, quality: d.quality.type,
        itemLevel: d.level, requiredLevel: d.required_level, inventoryType: d.inventory_type.type,
        itemClass: d.item_class.id, itemSubclass: d.item_subclass.id, stats: {}, drop: null, randomEnchant: false,
        classes: null,
      });
    }
  };
  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    const base = `/data/wow/search/item?required_level=${lvl}&is_equippable=true`;
    const plain = await search(base);
    if (!plain.capped) {
      add(plain.found);
    } else {
      for (const quality of QUALITIES) {
        const r = await search(`${base}&quality.type=${quality}`);
        if (r.capped) log(`nivel ${lvl}, calidad ${quality}: resultados recortados por Blizzard`);
        add(r.found);
      }
    }
    report({ phase: "items", done: lvl, total: maxLevel });
  }
  const items = [...byId.values()].sort((a, b) => a.id - b.id);

  // 2. Tooltips de Wowhead (un fallo deja el objeto sin estadísticas)
  let done = 0;
  await pool(items, size, async (item) => {
    let parsed: ReturnType<typeof parseItemStats> = null;
    try {
      parsed = parseItemStats(await fetchTooltip(item.id));
    } catch (err) {
      log(`tooltip ${item.id}: ${(err as Error).message}`);
      report({ phase: "tooltips", done: ++done, total: items.length });
      return;
    }
    if (parsed) {
      item.icon = parsed.icon;
      item.stats = parsed.stats;
      item.drop = parsed.drop;
      item.randomEnchant = parsed.randomEnchant;
      item.classes = parsed.classes;
    } else {
      log(`tooltip ${item.id} no disponible`);
    }
    report({ phase: "tooltips", done: ++done, total: items.length });
  });

  // 3. Recetas (los fallos se registran y se continúa)
  const recipes: RecipeRow[] = [];
  const seen = new Set<number>();
  const refs: { recipeId: number; professionId: number; professionName: string }[] = [];
  try {
    const index = await client.fetchJson<{ professions: Ref[] }>("/data/wow/profession/index", "static");
    for (const p of index.professions.filter((x) => CRAFT_PROFESSIONS.includes(x.id))) {
      try {
        const prof = await client.fetchJson<{ name: string; skill_tiers?: Ref[] }>(`/data/wow/profession/${p.id}`, "static");
        for (const tier of prof.skill_tiers ?? []) {
          const t = await client.fetchJson<{ categories?: { recipes: Ref[] }[] }>(
            `/data/wow/profession/${p.id}/skill-tier/${tier.id}`, "static",
          );
          for (const c of t.categories ?? []) {
            for (const r of c.recipes) if (!seen.has(r.id)) {
              seen.add(r.id);
              refs.push({ recipeId: r.id, professionId: p.id, professionName: prof.name });
            }
          }
        }
      } catch (err) {
        log(`profesión ${p.id}: ${(err as Error).message}`);
      }
    }
  } catch (err) {
    log(`índice de profesiones: ${(err as Error).message}`);
  }
  done = 0;
  await pool(refs, size, async (ref) => {
    try {
      const r = await client.fetchJson<{ crafted_item?: Ref; reagents?: { reagent: Ref; quantity: number }[] }>(
        `/data/wow/recipe/${ref.recipeId}`, "static",
      );
      const itemId = r.crafted_item?.id;
      if (itemId && byId.has(itemId)) {
        recipes.push({
          ...ref, itemId,
          reagents: (r.reagents ?? []).map((x) => ({ id: x.reagent.id, name: x.reagent.name ?? "", quantity: x.quantity })),
        });
      }
    } catch (err) {
      log(`receta ${ref.recipeId}: ${(err as Error).message}`);
    }
    report({ phase: "recipes", done: ++done, total: refs.length });
  });
  recipes.sort((a, b) => a.recipeId - b.recipeId);

  // 4. Zone tooltips for the curated dungeons (failures are logged and skipped)
  const zones: ZoneInfo[] = [];
  if (deps.fetchZone) {
    const fetchZone = deps.fetchZone;
    done = 0;
    await pool(DUNGEONS, size, async ({ zoneId }) => {
      try {
        const zone = parseZoneTooltip(zoneId, await fetchZone(zoneId));
        if (zone) zones.push(zone);
        else log(`zone ${zoneId} unavailable`);
      } catch (err) {
        log(`zone ${zoneId}: ${(err as Error).message}`);
      }
      report({ phase: "zones", done: ++done, total: DUNGEONS.length });
    });
    zones.sort((a, b) => a.id - b.id);
  }
  return { items, recipes, zones };
}
