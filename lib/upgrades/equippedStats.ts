import type { ItemStats, StatKey } from "@/lib/catalog/types";

export interface RawStat { type?: { type?: string }; value?: number }

const MAPPED: Record<string, StatKey> = {
  STRENGTH: "str", AGILITY: "agi", STAMINA: "sta", INTELLECT: "int", SPIRIT: "spi", SPELL_POWER: "spellPower",
  BONUS_STAT_ARCANE_DAMAGE_DONE: "arcane", BONUS_STAT_FIRE_DAMAGE_DONE: "fire", BONUS_STAT_FROST_DAMAGE_DONE: "frost",
  BONUS_STAT_NATURE_DAMAGE_DONE: "nature", BONUS_STAT_SHADOW_DAMAGE_DONE: "shadow", BONUS_STAT_HOLY_DAMAGE_DONE: "holy",
};

/**
 * Estadísticas del tooltip sobrescritas por las de Blizzard para los tipos mapeados: así los objetos de
 * sufijo aleatorio (cuyo tooltip solo dice "<Random enchantment>") puntúan con lo que realmente tiran.
 */
export function mergeBlizzardStats(tooltipStats: ItemStats, raw: RawStat[] | undefined): ItemStats {
  const out: ItemStats = { ...tooltipStats };
  const seen = new Set<StatKey>();
  for (const s of raw ?? []) {
    const key = MAPPED[s.type?.type ?? ""];
    if (!key || typeof s.value !== "number") continue;
    out[key] = (seen.has(key) ? out[key] ?? 0 : 0) + s.value;
    seen.add(key);
  }
  return out;
}
