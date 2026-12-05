import type { CharacterApi, ProfileExtrasApi } from "@/lib/blizzard/character";
import type { CatalogStore } from "@/lib/catalog/store";
import type { ParsedTooltip } from "@/lib/catalog/tooltipStats";
import { DUNGEONS } from "@/lib/dungeons/dungeons";
import type { ZoneInfo } from "@/lib/wowhead/zone";
import { computeUpgrades, type RecipeInfo, type SlotUpgrades } from "@/lib/upgrades/engine";
import { mergeBlizzardStats } from "@/lib/upgrades/equippedStats";
import { weightsFor } from "@/lib/upgrades/weights";

export class CatalogMissingError extends Error {
  constructor() {
    super("No hay catálogo descargado");
    this.name = "CatalogMissingError";
  }
}

export interface UpgradesView { spec: { id: number; name: string; detected: boolean }; level: number; slots: SlotUpgrades[] }

export interface UpgradeServiceDeps {
  api: Pick<CharacterApi, "getProfile" | "getEquipment">;
  extras: ProfileExtrasApi;
  catalog: Pick<CatalogStore, "info" | "items" | "recipesByItem" | "zones">;
  equippedStats: (id: number) => Promise<ParsedTooltip | null>;
}

export function buildBossZones(zones: Map<number, ZoneInfo>): Map<string, ZoneInfo> {
  const out = new Map<string, ZoneInfo>();
  for (const d of DUNGEONS) {
    const zone = zones.get(d.zoneId);
    if (zone) for (const boss of d.bosses) out.set(boss, zone);
  }
  return out;
}

export async function loadUpgrades(slug: string, deps: UpgradeServiceDeps): Promise<UpgradesView> {
  if (!deps.catalog.info()) throw new CatalogMissingError();
  const [profile, equipment, specs, profs] = await Promise.all([
    deps.api.getProfile(slug),
    deps.api.getEquipment(slug),
    deps.extras.getSpecializations(slug).catch(() => null),
    deps.extras.getProfessions(slug).catch(() => null),
  ]);

  const classId = profile.character_class?.id ?? 0;
  const activeSpecId =
    specs?.specialization_groups?.find((g) => g.is_active)?.specializations?.[0]?.specialization?.id ?? null;
  const { spec, detected } = weightsFor(classId, activeSpecId);

  const known = new Set<number>();
  for (const p of [...(profs?.primaries ?? []), ...(profs?.secondaries ?? [])]) {
    for (const t of p.tiers ?? []) for (const r of t.known_recipes ?? []) known.add(r.id);
  }
  const recipes = new Map<number, RecipeInfo[]>();
  for (const [itemId, rows] of deps.catalog.recipesByItem()) {
    recipes.set(itemId, rows.map((r) => ({ profession: r.professionName, known: known.has(r.recipeId),
      reagents: r.reagents.map(({ name, quantity }) => ({ name, quantity })),
    })));
  }

  const equipped = await Promise.all(
    (equipment.equipped_items ?? []).map(async (i) => ({
      slot: i.slot.type ?? "",
      id: i.item.id,
      name: i.name ?? `#${i.item.id}`,
      inventoryType: i.inventory_type?.type ?? null,
      stats: mergeBlizzardStats((await deps.equippedStats(i.item.id).catch(() => null))?.stats ?? {}, i.stats),
    })),
  );

  return {
    spec: { id: spec.specId, name: spec.name, detected },
    level: profile.level,
    slots: computeUpgrades({ level: profile.level, classId, spec, equipped, catalog: deps.catalog.items(), recipes, bossZones: buildBossZones(deps.catalog.zones()) }),
  };
}
