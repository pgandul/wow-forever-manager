interface ItemKind { inventoryType: string; itemClass: number; itemSubclass: number }

const WARRIOR = 1, PALADIN = 2, HUNTER = 3, ROGUE = 4, PRIEST = 5, SHAMAN = 7, MAGE = 8, WARLOCK = 9, DRUID = 11;

/** Clases que pueden llevar un arma de una mano en la mano secundaria (el Chamán solo con Mejora). */
export const DUAL_WIELD_CLASSES = [WARRIOR, ROGUE, HUNTER];
export const ENHANCEMENT_SPEC_ID = 373;

/** Subclases de arma: 0 hacha 1M, 1 hacha 2M, 2 arco, 3 arma de fuego, 4 maza 1M, 5 maza 2M, 6 asta, 7 espada 1M,
 *  8 espada 2M, 10 bastón, 13 puño, 15 daga, 16 arrojadiza, 18 ballesta, 19 varita. */
const WEAPONS: Record<number, number[]> = {
  [WARRIOR]: [0, 1, 4, 5, 6, 7, 8, 10, 13, 15, 2, 3, 18, 16],
  [PALADIN]: [0, 1, 4, 5, 6, 7, 8],
  [HUNTER]: [0, 1, 6, 7, 8, 10, 13, 15, 2, 3, 18, 16],
  [ROGUE]: [4, 7, 13, 15, 2, 3, 18, 16],
  [PRIEST]: [4, 10, 15, 19],
  [SHAMAN]: [0, 1, 4, 5, 10, 13, 15],
  [MAGE]: [7, 10, 15, 19],
  [WARLOCK]: [7, 10, 15, 19],
  [DRUID]: [4, 5, 6, 10, 13, 15],
};

/** Nivel mínimo al que la clase puede llevar el objeto (1 = siempre), o null si nunca. */
export function minLevelFor(classId: number, item: ItemKind): number | null {
  if (item.itemClass === 2) return WEAPONS[classId]?.includes(item.itemSubclass) ? 1 : null;
  if (item.itemClass !== 4) return null;
  if (item.inventoryType === "CLOAK") return 1;
  switch (item.itemSubclass) {
    case 0: // misceláneo: cuello, anillo, abalorio, sostenido en mano secundaria
    case 1: // tela
      return 1;
    case 2: // cuero
      return [MAGE, PRIEST, WARLOCK].includes(classId) ? null : 1;
    case 3: // malla
      if ([WARRIOR, PALADIN].includes(classId)) return 1;
      return [HUNTER, SHAMAN].includes(classId) ? 40 : null;
    case 4: // placas
      return [WARRIOR, PALADIN].includes(classId) ? 40 : null;
    case 6: // escudo
      return [WARRIOR, PALADIN, SHAMAN].includes(classId) ? 1 : null;
    default: // reliquias y otros
      return null;
  }
}
