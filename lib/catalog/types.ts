export const STAT_KEYS = [
  "str", "agi", "sta", "int", "spi", "armor", "dps", "ap", "spellPower", "healing",
  "arcane", "fire", "frost", "nature", "shadow", "holy",
  "crit", "hit", "spellCrit", "spellHit", "mp5", "defense", "block",
] as const;
export type StatKey = (typeof STAT_KEYS)[number];
/** Estadísticas de un objeto; una clave ausente vale 0. */
export type ItemStats = Partial<Record<StatKey, number>>;

export interface DropInfo { npc: string; chance: number | null }

export interface CatalogItem {
  id: number;
  name: string;
  icon: string | null;
  quality: string;
  itemLevel: number;
  requiredLevel: number;
  inventoryType: string;
  itemClass: number;
  itemSubclass: number;
  stats: ItemStats;
  drop: DropInfo | null;
  randomEnchant: boolean;
  /** Ids de clase permitidas; null = sin restricción. */
  classes: number[] | null;
}

export interface RecipeRow {
  recipeId: number;
  professionId: number;
  professionName: string;
  itemId: number;
  reagents: { id: number; name: string; quantity: number }[];
}
