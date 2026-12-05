import type { CatalogItem, ItemStats } from "@/lib/catalog/types";
import { weightsForGroup, type SpecWeights } from "@/lib/upgrades/weights";
import { DUAL_WIELD_CLASSES, ENHANCEMENT_SPEC_ID, minLevelFor } from "@/lib/upgrades/proficiency";
import { scoreItem } from "@/lib/upgrades/score";
import { iconUrl } from "@/lib/wowhead/tooltip";
import type { ZoneInfo } from "@/lib/wowhead/zone";

export type Source =
  | { kind: "drop"; npc: string; chance: number | null; zone: ZoneInfo | null }
  | { kind: "craft"; profession: string; known: boolean; reagents: { name: string; quantity: number }[] }
  | { kind: "other" };

export interface Suggestion {
  id: number; name: string; iconUrl: string | null; quality: string; itemLevel: number; requiredLevel: number;
  score: number; gain: number; duration: number; untilLevel: number; sources: Source[]; randomEnchant: boolean; wowheadUrl: string;
}

export interface SlotUpgrades {
  slot: string; label: string; equipped: { id: number; name: string; score: number } | null;
  now: Suggestion[]; soon: Suggestion[];
}

export interface EquippedForEngine { slot: string; id: number; name: string; inventoryType: string | null; stats: ItemStats }
export interface RecipeInfo { profession: string; known: boolean; reagents: { name: string; quantity: number }[] }
export interface EngineInput {
  level: number; classId: number; spec: SpecWeights; equipped: EquippedForEngine[];
  catalog: CatalogItem[]; recipes: Map<number, RecipeInfo[]>;
  bossZones?: Map<string, ZoneInfo>;
}

export const UPGRADE_SLOTS: { slot: string; label: string }[] = [
  { slot: "HEAD", label: "Cabeza" }, { slot: "NECK", label: "Cuello" }, { slot: "SHOULDER", label: "Hombros" },
  { slot: "BACK", label: "Espalda" }, { slot: "CHEST", label: "Pecho" }, { slot: "WRIST", label: "Muñecas" },
  { slot: "HANDS", label: "Manos" }, { slot: "WAIST", label: "Cintura" }, { slot: "LEGS", label: "Piernas" },
  { slot: "FEET", label: "Pies" }, { slot: "FINGER", label: "Anillos" }, { slot: "TRINKET", label: "Abalorios" },
  { slot: "MAIN_HAND", label: "Mano principal" }, { slot: "OFF_HAND", label: "Mano secundaria" },
  { slot: "RANGED", label: "A distancia" },
];

const MAX_LEVEL = 60;
const THRESHOLD = 1.1;
const SOON_WINDOW = 5;
const MAX_NOW = 3;
const MAX_SOON = 2;

const GROUP_OF: Record<string, string> = {
  HEAD: "HEAD", NECK: "NECK", SHOULDER: "SHOULDER", CLOAK: "BACK", CHEST: "CHEST", ROBE: "CHEST", WRIST: "WRIST",
  HAND: "HANDS", WAIST: "WAIST", LEGS: "LEGS", FEET: "FEET", FINGER: "FINGER", TRINKET: "TRINKET",
  WEAPON: "MAIN_HAND", WEAPONMAINHAND: "MAIN_HAND", TWOHWEAPON: "MAIN_HAND",
  SHIELD: "OFF_HAND", HOLDABLE: "OFF_HAND", WEAPONOFFHAND: "OFF_HAND",
  RANGED: "RANGED", RANGEDRIGHT: "RANGED", THROWN: "RANGED",
};

const round1 = (n: number) => Math.round(n * 10) / 10;
/** `best ≥ 1.10 × value` con tolerancia de coma flotante (1.1 × 10 = 11.000000000000002). */
const beats = (best: number, value: number) => best >= THRESHOLD * value - 1e-9;

interface Candidate { item: CatalogItem; effReq: number; value: number }

function groupsOf(item: CatalogItem, canDualWield: boolean): string[] {
  const g = GROUP_OF[item.inventoryType];
  if (!g) return [];
  return item.inventoryType === "WEAPON" && canDualWield ? [g, "OFF_HAND"] : [g];
}

function sources(item: CatalogItem, recipes: Map<number, RecipeInfo[]>, bossZones: Map<string, ZoneInfo>): Source[] {
  const out: Source[] = [];
  if (item.drop) out.push({ kind: "drop", npc: item.drop.npc, chance: item.drop.chance, zone: bossZones.get(item.drop.npc) ?? null });
  for (const r of recipes.get(item.id) ?? []) out.push({ kind: "craft", profession: r.profession, known: r.known, reagents: r.reagents });
  return out.length ? out : [{ kind: "other" }];
}

export function computeUpgrades(input: EngineInput): SlotUpgrades[] {
  const { level, classId, spec, equipped, catalog, recipes } = input;
  const bossZones = input.bossZones ?? new Map<string, ZoneInfo>();
  const canDualWield = DUAL_WIELD_CLASSES.includes(classId) || spec.specId === ENHANCEMENT_SPEC_ID;
  const bySlot = new Map(equipped.map((e) => [e.slot, e]));
  const scoreOf = (e: EquippedForEngine | undefined, group: string) =>
    e ? scoreItem(e.stats, weightsForGroup(spec, group)) : 0;
  const equippedIds = new Set(equipped.map((e) => e.id));
  const mainIs2H = bySlot.get("MAIN_HAND")?.inventoryType === "TWOHWEAPON";

  return UPGRADE_SLOTS.map(({ slot: group, label }) => {
    // Lo equipado y la base de comparación del grupo
    let shown: EquippedForEngine | undefined;
    let base: number;
    let ohScore = 0;
    if (group === "FINGER" || group === "TRINKET") {
      const pair = [bySlot.get(`${group}_1`), bySlot.get(`${group}_2`)];
      const scored = pair.map((e) => ({ e, s: scoreOf(e, group) })).sort((a, b) => a.s - b.s);
      shown = scored[0].e;
      base = scored[0].s;
    } else if (group === "MAIN_HAND") {
      shown = bySlot.get("MAIN_HAND");
      ohScore = mainIs2H ? 0 : scoreOf(bySlot.get("OFF_HAND"), "OFF_HAND");
      base = scoreOf(shown, group) + ohScore;
    } else {
      shown = bySlot.get(group);
      base = scoreOf(shown, group);
    }
    const equippedView = shown ? { id: shown.id, name: shown.name, score: round1(scoreOf(shown, group)) } : null;
    if (group === "OFF_HAND" && mainIs2H) return { slot: group, label, equipped: equippedView, now: [], soon: [] };

    // Candidatos del grupo con su valor
    const weights = weightsForGroup(spec, group);
    const candidates: Candidate[] = [];
    for (const item of catalog) {
      if (equippedIds.has(item.id)) continue;
      if (item.classes && !item.classes.includes(classId)) continue;
      if (!groupsOf(item, canDualWield).includes(group)) continue;
      const min = minLevelFor(classId, item);
      if (min === null) continue;
      const own = scoreItem(item.stats, weights);
      const value = group === "MAIN_HAND" && item.inventoryType !== "TWOHWEAPON" ? own + ohScore : own;
      candidates.push({ item, effReq: Math.max(item.requiredLevel, min), value });
    }

    // best(n) para n = level..60
    const best = new Map<number, number>();
    for (let n = level; n <= MAX_LEVEL; n++) {
      let m = 0;
      for (const c of candidates) if (c.effReq <= n && c.value > m) m = c.value;
      best.set(n, m);
    }
    const duration = (c: Candidate): { duration: number; until: number } => {
      const start = Math.max(level, c.effReq);
      if (beats(best.get(start) ?? 0, c.value)) return { duration: 0, until: start - 1 };
      let end = MAX_LEVEL + 1;
      for (let n = start + 1; n <= MAX_LEVEL; n++) {
        if (beats(best.get(n) ?? 0, c.value)) { end = n; break; }
      }
      return { duration: end - start, until: end - 1 };
    };
    const toSuggestion = (c: Candidate): Suggestion => {
      const d = duration(c);
      return {
        id: c.item.id, name: c.item.name, iconUrl: c.item.icon ? iconUrl(c.item.icon) : null, quality: c.item.quality,
        itemLevel: c.item.itemLevel, requiredLevel: c.effReq, score: round1(c.value), gain: round1(c.value - base),
        duration: d.duration, untilLevel: d.until, sources: sources(c.item, recipes, bossZones), randomEnchant: c.item.randomEnchant,
        wowheadUrl: `https://www.wowhead.com/forever/item=${c.item.id}`,
      };
    };
    const order = (a: Suggestion, b: Suggestion) => b.duration - a.duration || b.gain - a.gain || a.id - b.id;

    const bestNow = Math.max(base, best.get(level) ?? 0);
    const now = candidates
      .filter((c) => c.effReq <= level && c.value > base)
      .map(toSuggestion)
      .filter((s) => s.duration >= 1)
      .sort(order)
      .slice(0, MAX_NOW);
    const soon = candidates
      .filter((c) => c.effReq > level && c.effReq <= level + SOON_WINDOW && c.value > bestNow)
      .map(toSuggestion)
      .filter((s) => s.duration >= 1)
      .sort(order)
      .slice(0, MAX_SOON);

    return { slot: group, label, equipped: equippedView, now, soon };
  });
}
