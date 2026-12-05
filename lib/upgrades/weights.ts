import type { ItemStats } from "@/lib/catalog/types";

export interface SpecWeights {
  specId: number;
  classId: number;
  name: string;
  weights: ItemStats;
  /** El DPS de arma solo cuenta en el hueco A distancia (cazadores). */
  rangedDpsOnly?: boolean;
}

const MELEE: ItemStats = { str: 1, agi: 0.6, sta: 0.5, dps: 3, ap: 0.5, crit: 8, hit: 8, armor: 0.02 };
const ROGUE: ItemStats = { agi: 1, str: 0.4, sta: 0.5, dps: 3, ap: 0.5, crit: 8, hit: 8, armor: 0.02 };
const HUNTER: ItemStats = { agi: 1, sta: 0.5, int: 0.3, ap: 0.5, crit: 8, hit: 8, dps: 2, armor: 0.02 };
const HEALER: ItemStats = { int: 1, spi: 0.5, sta: 0.5, healing: 0.7, spellPower: 0.8, mp5: 1.5, spellCrit: 6, armor: 0.02 };
const mage = (school: "arcane" | "fire" | "frost"): ItemStats =>
  ({ int: 1, sta: 0.6, spi: 0.5, spellPower: 1, [school]: 0.9, spellCrit: 6, spellHit: 6, mp5: 1 });
const WARLOCK_SHADOW: ItemStats = { sta: 0.9, int: 0.8, spi: 0.5, spellPower: 1, shadow: 0.9, spellHit: 6, spellCrit: 4 };

/** Pesos para subir de nivel (aproximación propia). El primero de cada clase es su spec por defecto. */
export const SPEC_WEIGHTS: SpecWeights[] = [
  { specId: 26, classId: 1, name: "Guerrero Armas", weights: MELEE },
  { specId: 256, classId: 1, name: "Guerrero Furia", weights: MELEE },
  { specId: 257, classId: 1, name: "Guerrero Protección", weights: { sta: 1, str: 0.6, agi: 0.5, armor: 0.1, defense: 1, block: 0.3, dps: 1 } },
  { specId: 594, classId: 2, name: "Paladín Sagrado", weights: HEALER },
  { specId: 267, classId: 2, name: "Paladín Protección", weights: { sta: 1, str: 0.7, int: 0.3, armor: 0.08, defense: 1, block: 0.3, spellPower: 0.4, dps: 1 } },
  { specId: 184, classId: 2, name: "Paladín Reprensión", weights: { str: 1, sta: 0.5, agi: 0.4, int: 0.3, dps: 3, ap: 0.5, crit: 8, hit: 8, armor: 0.02 } },
  { specId: 50, classId: 3, name: "Cazador Bestias", weights: HUNTER, rangedDpsOnly: true },
  { specId: 163, classId: 3, name: "Cazador Puntería", weights: HUNTER, rangedDpsOnly: true },
  { specId: 51, classId: 3, name: "Cazador Supervivencia", weights: HUNTER, rangedDpsOnly: true },
  { specId: 253, classId: 4, name: "Pícaro Asesinato", weights: ROGUE },
  { specId: 38, classId: 4, name: "Pícaro Combate", weights: ROGUE },
  { specId: 39, classId: 4, name: "Pícaro Sutileza", weights: ROGUE },
  { specId: 613, classId: 5, name: "Sacerdote Disciplina", weights: { int: 1, spi: 0.9, sta: 0.5, healing: 0.7, spellPower: 0.8, mp5: 1.5, spellCrit: 6 } },
  { specId: 56, classId: 5, name: "Sacerdote Sagrado", weights: { int: 1, spi: 0.9, sta: 0.5, healing: 0.7, spellPower: 0.8, mp5: 1.5, spellCrit: 6 } },
  { specId: 78, classId: 5, name: "Sacerdote Sombras", weights: { spi: 1, int: 0.8, sta: 0.6, spellPower: 1, shadow: 0.9, spellHit: 6, spellCrit: 4 } },
  { specId: 375, classId: 7, name: "Chamán Elemental", weights: { int: 1, sta: 0.5, spi: 0.4, spellPower: 1, nature: 0.8, fire: 0.5, mp5: 1, spellCrit: 6, spellHit: 6, armor: 0.02 } },
  { specId: 373, classId: 7, name: "Chamán Mejora", weights: { str: 1, agi: 0.7, sta: 0.5, int: 0.3, dps: 3, ap: 0.5, crit: 8, hit: 8, armor: 0.02 } },
  { specId: 374, classId: 7, name: "Chamán Restauración", weights: HEALER },
  { specId: 237, classId: 8, name: "Mago Arcano", weights: mage("arcane") },
  { specId: 8, classId: 8, name: "Mago Fuego", weights: mage("fire") },
  { specId: 6, classId: 8, name: "Mago Escarcha", weights: mage("frost") },
  { specId: 355, classId: 9, name: "Brujo Aflicción", weights: WARLOCK_SHADOW },
  { specId: 354, classId: 9, name: "Brujo Demonología", weights: WARLOCK_SHADOW },
  { specId: 593, classId: 9, name: "Brujo Destrucción", weights: { sta: 0.9, int: 0.8, spi: 0.5, spellPower: 1, fire: 0.8, shadow: 0.6, spellCrit: 6, spellHit: 6 } },
  { specId: 574, classId: 11, name: "Druida Equilibrio", weights: { int: 1, spi: 0.5, sta: 0.5, spellPower: 1, nature: 0.8, arcane: 0.8, spellCrit: 6, spellHit: 6, armor: 0.02 } },
  { specId: 134, classId: 11, name: "Druida Feral", weights: { agi: 1, str: 1, sta: 0.7, armor: 0.03, ap: 0.5, crit: 8, hit: 8 } },
  { specId: 573, classId: 11, name: "Druida Restauración", weights: { int: 1, spi: 0.6, sta: 0.5, healing: 0.7, spellPower: 0.8, mp5: 1.5, spellCrit: 6 } },
];

export function weightsFor(classId: number, specId: number | null): { spec: SpecWeights; detected: boolean } {
  const exact = SPEC_WEIGHTS.find((s) => s.specId === specId && s.classId === classId);
  if (exact) return { spec: exact, detected: true };
  const fallback = SPEC_WEIGHTS.find((s) => s.classId === classId) ?? SPEC_WEIGHTS[0];
  return { spec: fallback, detected: false };
}

export function weightsForGroup(spec: SpecWeights, group: string): ItemStats {
  if (!spec.rangedDpsOnly || group === "RANGED") return spec.weights;
  const { dps: _dps, ...rest } = spec.weights;
  return rest;
}
