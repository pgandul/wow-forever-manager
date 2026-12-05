# Mejoras de equipo — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pestaña "Mejoras" que sugiere equipo por hueco según nivel, especialización y equipo actual, priorizando las piezas que más niveles duran como mejor opción.

**Architecture:** Un catálogo local (`data/catalog.sqlite`) se descarga bajo demanda desde Blizzard (búsqueda de objetos por nivel y recetas) y Wowhead (tooltips con estadísticas y botín). Un motor puro puntúa los candidatos con pesos por especialización y calcula su duración. Dos rutas API (estado y descarga del catálogo, y sugerencias por personaje) alimentan la pestaña nueva.

**Tech Stack:** Next.js 15.5 App Router, React 19, TypeScript 5.9, better-sqlite3, vitest 3.

**Spec:** `docs/superpowers/specs/2026-12-05-mejoras-equipo-design.md`

## Global Constraints

- Un objeto deja de durar cuando aparece otro con valor `≥ 1.10 ×` el suyo.
- Sugerencias "ya": como mucho 3 por hueco, `required ≤ nivel`. "Próximas": como mucho 2 por hueco, `nivel < required ≤ nivel + 5`.
- Orden: duración (de mayor a menor), luego ganancia (de mayor a menor), luego id (de menor a mayor).
- Catálogo en `data/catalog.sqlite`, separado de `data/cache.sqlite`. No se sube al repo (`data/` ya está en `.gitignore`).
- Como mucho 4 peticiones simultáneas de tooltips o recetas durante la descarga.
- Si la búsqueda de Blizzard o el token fallan, la descarga se aborta y se conserva el catálogo anterior. Si falla un tooltip, una receta o una profesión, se registra y se continúa.
- `409 { error: "catalog_missing" }` cuando no hay catálogo. 400/404/502/500 igual que en `/api/character/[slug]`.
- Interfaz en español, estilo visual actual (`.panel`, `.btn`, `.btn-ghost`, `.chip`, colores `--q-*`). Sin dependencias nuevas.
- Secretos: nunca se imprimen ni se escriben en fixtures.

## Mapa de archivos

| Archivo | Responsabilidad |
|---|---|
| `lib/catalog/types.ts` | Tipos compartidos: `StatKey`, `ItemStats`, `DropInfo`, `CatalogItem`, `RecipeRow` |
| `lib/catalog/tooltipStats.ts` | `tooltipText`, `parseItemStats` (puro) |
| `lib/wowhead/tooltip.ts` | + `fetchTooltipJson` (refactor de `getItemTooltip` para usarlo) |
| `lib/upgrades/weights.ts` | Pesos por spec, `weightsFor`, `weightsForGroup` |
| `lib/upgrades/proficiency.ts` | `minLevelFor(classId, item)` |
| `lib/upgrades/score.ts` | `scoreItem` |
| `lib/upgrades/engine.ts` | `computeUpgrades` (puro) |
| `lib/catalog/store.ts` | SQLite del catálogo |
| `lib/catalog/download.ts` | `downloadCatalog` |
| `lib/catalog/job.ts` | `createCatalogJob` |
| `lib/blizzard/character.ts` | + `createProfileExtrasApi` (especializaciones y profesiones) |
| `lib/upgrades/service.ts` | `loadUpgrades`, `CatalogMissingError` |
| `lib/server.ts` | + `getCatalog()`, `getUpgradeServices()` |
| `app/api/catalog/route.ts` | GET estado / POST iniciar |
| `app/api/character/[slug]/upgrades/route.ts` | GET sugerencias |
| `components/UpgradesPanel.tsx`, `components/CatalogStatus.tsx`, `components/UpgradeCard.tsx`, `components/CharacterHeader.tsx`, `components/Armory.tsx`, `app/globals.css` | Interfaz |

Los fixtures reales ya están en el repo, en `tests/fixtures/tooltips/{2141,2446,250521,253963,3108,5766,6460,7349,9769}.json`, `tests/fixtures/catalog/{search-22,recipe-1353,profession-165,skill-tier-165,profession-index}.json`, `tests/fixtures/specializations.json` y `tests/fixtures/professions.json`.

---

### Task 1: Tipos y parser de estadísticas del tooltip

**Files:**
- Create: `lib/catalog/types.ts`, `lib/catalog/tooltipStats.ts`
- Modify: `lib/wowhead/tooltip.ts`
- Test: `tests/tooltipStats.test.ts`

**Interfaces:**
- Produces: tipos de `lib/catalog/types.ts`; `tooltipText(html: string): string`; `parseItemStats(json: unknown): ParsedTooltip | null`; `fetchTooltipJson(id: number, fetchFn?: typeof fetch): Promise<unknown | null>`.

- [ ] **Step 1: Crear `lib/catalog/types.ts`**

```ts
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
}

export interface RecipeRow {
  recipeId: number;
  professionId: number;
  professionName: string;
  itemId: number;
  reagents: { id: number; name: string; quantity: number }[];
}
```

- [ ] **Step 2: Escribir el test que falla, `tests/tooltipStats.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { parseItemStats, tooltipText } from "@/lib/catalog/tooltipStats";
import cobrahn from "./fixtures/tooltips/6460.json";
import wizardRobe from "./fixtures/tooltips/5766.json";
import acolyte from "./fixtures/tooltips/250521.json";
import silkyGown from "./fixtures/tooltips/253963.json";
import greenweave from "./fixtures/tooltips/9769.json";
import throwingDagger from "./fixtures/tooltips/3108.json";
import kiteShield from "./fixtures/tooltips/2446.json";
import herbalist from "./fixtures/tooltips/7349.json";
import cuirboulli from "./fixtures/tooltips/2141.json";

describe("tooltipText", () => {
  it("quita etiquetas, une líneas y decodifica entidades", () => {
    expect(tooltipText("<b>A</b><br>+5 <span>Stamina</span><br/>&lt;Random enchantment&gt;")).toBe(
      "A\n+5 Stamina\n<Random enchantment>",
    );
  });
});

describe("parseItemStats", () => {
  it("atributos, armadura y botín", () => {
    expect(parseItemStats(cobrahn)).toEqual({
      icon: "inv_belt_03",
      stats: { armor: 107, str: 7, agi: 3 },
      drop: { npc: "Lord Cobrahn", chance: 30.43 },
      randomEnchant: false,
    });
  });
  it("poder de hechizos genérico", () => {
    expect(parseItemStats(wizardRobe)?.stats).toEqual({ armor: 41, int: 8, spellPower: 5 });
  });
  it("sanación y daño separados", () => {
    expect(parseItemStats(acolyte)?.stats).toEqual({ armor: 208, sta: 6, int: 7, healing: 15, spellPower: 7 });
  });
  it("daño de escuela", () => {
    expect(parseItemStats(silkyGown)?.stats).toEqual({ armor: 45, sta: 6, int: 7, spi: 4, frost: 13 });
  });
  it("encantamiento aleatorio sin estadísticas fijas", () => {
    expect(parseItemStats(greenweave)).toMatchObject({ stats: {}, randomEnchant: true, drop: null });
  });
  it("DPS de arma", () => {
    expect(parseItemStats(throwingDagger)?.stats).toEqual({ dps: 11.67 });
  });
  it("escudo con bloqueo", () => {
    expect(parseItemStats(kiteShield)?.stats).toEqual({ armor: 491, block: 9 });
  });
  it("ignora líneas no reconocidas", () => {
    expect(parseItemStats(herbalist)?.stats).toEqual({ armor: 55 });
  });
  it("sin botín si el tooltip no lo dice", () => {
    expect(parseItemStats(cuirboulli)).toMatchObject({ stats: { armor: 84 }, drop: null });
  });
  it("null si no es un tooltip", () => {
    expect(parseItemStats(null)).toBeNull();
    expect(parseItemStats({ foo: 1 })).toBeNull();
  });
});
```

- [ ] **Step 3: Comprobar que falla**

Run: `npx vitest run tests/tooltipStats.test.ts`
Expected: FAIL (no se puede resolver `@/lib/catalog/tooltipStats`).

- [ ] **Step 4: Implementar `lib/catalog/tooltipStats.ts`**

```ts
import type { DropInfo, ItemStats, StatKey } from "@/lib/catalog/types";

export interface ParsedTooltip {
  icon: string | null;
  stats: ItemStats;
  drop: DropInfo | null;
  randomEnchant: boolean;
}

const ICON_RE = /^[a-z0-9_-]+$/i;
const ATTR: Record<string, StatKey> = { Strength: "str", Agility: "agi", Stamina: "sta", Intellect: "int", Spirit: "spi" };
const SCHOOL: Record<string, StatKey> = {
  Arcane: "arcane", Fire: "fire", Frost: "frost", Nature: "nature", Shadow: "shadow", Holy: "holy",
};

/** Texto plano del HTML del tooltip: una línea por <br> o celda, sin etiquetas ni comentarios. */
export function tooltipText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/(td|th|tr|div|table)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function add(stats: ItemStats, key: StatKey, value: number) {
  stats[key] = Math.round(((stats[key] ?? 0) + value) * 100) / 100;
}

type Rule = [RegExp, (m: RegExpMatchArray, s: ItemStats) => void];
const RULES: Rule[] = [
  [/^\+(\d+) (Strength|Agility|Stamina|Intellect|Spirit)$/, (m, s) => add(s, ATTR[m[2]], +m[1])],
  [/^\+?(\d+) Armor$/, (m, s) => add(s, "armor", +m[1])],
  [/^\((\d+(?:\.\d+)?) damage per second\)$/, (m, s) => add(s, "dps", +m[1])],
  [/^(\d+) Block$/, (m, s) => add(s, "block", +m[1])],
  [/^Equip: Increases damage and healing done by magical spells and effects by up to (\d+)/, (m, s) => add(s, "spellPower", +m[1])],
  [
    /^Equip: Increases healing done by up to (\d+) and damage done by up to (\d+) for all magical spells and effects/,
    (m, s) => { add(s, "healing", +m[1] - +m[2]); add(s, "spellPower", +m[2]); },
  ],
  [/^Equip: Increases damage done by (Arcane|Fire|Frost|Nature|Shadow|Holy) spells and effects by up to (\d+)/, (m, s) => add(s, SCHOOL[m[1]], +m[2])],
  [/^Equip: Increases healing done by spells and effects by up to (\d+)/, (m, s) => add(s, "healing", +m[1])],
  [/^Equip: \+(\d+) Attack Power/, (m, s) => add(s, "ap", +m[1])],
  [/^Equip: Improves your chance to hit with spells by (\d+)%/, (m, s) => add(s, "spellHit", +m[1])],
  [/^Equip: Improves your chance to get a critical strike with spells by (\d+)%/, (m, s) => add(s, "spellCrit", +m[1])],
  [/^Equip: Improves your chance to hit by (\d+)%/, (m, s) => add(s, "hit", +m[1])],
  [/^Equip: Improves your chance to get a critical strike by (\d+)%/, (m, s) => add(s, "crit", +m[1])],
  [/^Equip: Restores (\d+) mana per 5 sec/, (m, s) => add(s, "mp5", +m[1])],
  [/^Equip: Increased Defense \+(\d+)/, (m, s) => add(s, "defense", +m[1])],
];

export function parseItemStats(json: unknown): ParsedTooltip | null {
  if (!json || typeof json !== "object") return null;
  const o = json as { icon?: unknown; tooltip?: unknown };
  if (typeof o.tooltip !== "string") return null;
  const text = tooltipText(o.tooltip);
  const stats: ItemStats = {};
  for (const line of text.split("\n")) {
    for (const [re, apply] of RULES) {
      const m = line.match(re);
      if (m) { apply(m, stats); break; }
    }
  }
  const npc = text.match(/^Dropped by: (.+)$/m);
  const chance = text.match(/^Drop Chance: (\d+(?:\.\d+)?)%$/m);
  return {
    icon: typeof o.icon === "string" && ICON_RE.test(o.icon) ? o.icon.toLowerCase() : null,
    stats,
    drop: npc ? { npc: npc[1], chance: chance ? Number(chance[1]) : null } : null,
    randomEnchant: text.includes("<Random enchantment>"),
  };
}
```

- [ ] **Step 5: Añadir `fetchTooltipJson` en `lib/wowhead/tooltip.ts` y usarlo en `getItemTooltip`**

Sustituir la función `getItemTooltip` actual por:

```ts
/** JSON del tooltip de Wowhead Forever, o null si falla (red, timeout o respuesta no OK). */
export async function fetchTooltipJson(id: number, fetchFn: typeof fetch = fetch): Promise<unknown | null> {
  try {
    const res = await fetchFn(`https://nether.wowhead.com/forever/tooltip/item/${id}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function getItemTooltip(
  id: number,
  deps: { cache: Cache; fetchFn?: typeof fetch },
): Promise<WowheadItemInfo | null> {
  const key = `wh:item:${id}`;
  const hit = deps.cache.get<WowheadItemInfo>(key);
  if (hit) return hit;
  const info = parseTooltip(await fetchTooltipJson(id, deps.fetchFn));
  if (info) deps.cache.set(key, info, null);
  return info;
}
```

- [ ] **Step 6: Ejecutar los tests**

Run: `npx vitest run tests/tooltipStats.test.ts tests/wowhead.test.ts && npm run typecheck`
Expected: todos PASS (el comportamiento de `wowhead.test.ts` no cambia) y typecheck limpio.

- [ ] **Step 7: Commit**

```bash
git add lib/catalog/types.ts lib/catalog/tooltipStats.ts lib/wowhead/tooltip.ts tests/tooltipStats.test.ts tests/fixtures/tooltips
git commit -m "feat: parser de estadísticas y botín de tooltips de Wowhead"
```

---

### Task 2: Pesos, competencias y puntuación

**Files:**
- Create: `lib/upgrades/weights.ts`, `lib/upgrades/proficiency.ts`, `lib/upgrades/score.ts`
- Test: `tests/upgradesRules.test.ts`

**Interfaces:**
- Consumes: `ItemStats`, `StatKey` (Task 1).
- Produces:
  - `interface SpecWeights { specId: number; classId: number; name: string; weights: ItemStats; rangedDpsOnly?: boolean }`
  - `SPEC_WEIGHTS: SpecWeights[]`
  - `weightsFor(classId: number, specId: number | null): { spec: SpecWeights; detected: boolean }`
  - `weightsForGroup(spec: SpecWeights, group: string): ItemStats`
  - `minLevelFor(classId: number, item: { inventoryType: string; itemClass: number; itemSubclass: number }): number | null`: nivel mínimo al que la clase puede llevarlo (1 si siempre puede); `null` si nunca.
  - `DUAL_WIELD_CLASSES: number[]`, `ENHANCEMENT_SPEC_ID = 373`
  - `scoreItem(stats: ItemStats, weights: ItemStats): number` (redondeado a 2 decimales)

- [ ] **Step 1: Escribir el test que falla, `tests/upgradesRules.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { SPEC_WEIGHTS, weightsFor, weightsForGroup } from "@/lib/upgrades/weights";
import { minLevelFor } from "@/lib/upgrades/proficiency";
import { scoreItem } from "@/lib/upgrades/score";

const armor = (sub: number, inv = "CHEST") => ({ inventoryType: inv, itemClass: 4, itemSubclass: sub });
const weapon = (sub: number, inv = "WEAPON") => ({ inventoryType: inv, itemClass: 2, itemSubclass: sub });

describe("weights", () => {
  it("cubre las 27 especializaciones de Forever", () => {
    expect(SPEC_WEIGHTS).toHaveLength(27);
    expect(new Set(SPEC_WEIGHTS.map((s) => s.specId)).size).toBe(27);
  });
  it("elige la spec detectada", () => {
    expect(weightsFor(8, 6)).toMatchObject({ spec: { name: "Mago Escarcha" }, detected: true });
  });
  it("usa la primera spec de la clase si no se detecta o no cuadra", () => {
    expect(weightsFor(8, null)).toMatchObject({ spec: { name: "Mago Arcano" }, detected: false });
    expect(weightsFor(8, 26)).toMatchObject({ spec: { name: "Mago Arcano" }, detected: false });
  });
  it("cazador: DPS solo en el arma a distancia", () => {
    const hunter = weightsFor(3, 50).spec;
    expect(weightsForGroup(hunter, "RANGED").dps).toBe(2);
    expect(weightsForGroup(hunter, "MAIN_HAND").dps).toBeUndefined();
  });
});

describe("minLevelFor", () => {
  it("mago: tela sí, cuero nunca", () => {
    expect(minLevelFor(8, armor(1))).toBe(1);
    expect(minLevelFor(8, armor(2))).toBeNull();
  });
  it("cazador: malla desde 40; guerrero: placas desde 40", () => {
    expect(minLevelFor(3, armor(3))).toBe(40);
    expect(minLevelFor(1, armor(3))).toBe(1);
    expect(minLevelFor(1, armor(4))).toBe(40);
    expect(minLevelFor(3, armor(4))).toBeNull();
  });
  it("capas, cuellos, anillos y misceláneos para todos", () => {
    expect(minLevelFor(8, armor(1, "CLOAK"))).toBe(1);
    expect(minLevelFor(4, armor(0, "FINGER"))).toBe(1);
  });
  it("escudos solo guerrero, paladín y chamán", () => {
    expect(minLevelFor(7, armor(6, "SHIELD"))).toBe(1);
    expect(minLevelFor(8, armor(6, "SHIELD"))).toBeNull();
  });
  it("armas según la tabla de clase", () => {
    expect(minLevelFor(4, weapon(10, "TWOHWEAPON"))).toBeNull();
    expect(minLevelFor(8, weapon(10, "TWOHWEAPON"))).toBe(1);
    expect(minLevelFor(8, weapon(19, "RANGEDRIGHT"))).toBe(1);
    expect(minLevelFor(1, weapon(19, "RANGEDRIGHT"))).toBeNull();
  });
  it("otras clases de objeto nunca", () => {
    expect(minLevelFor(1, { inventoryType: "RELIC", itemClass: 4, itemSubclass: 7 })).toBeNull();
  });
});

describe("scoreItem", () => {
  it("suma ponderada; ignora estadísticas sin peso", () => {
    const frost = weightsFor(8, 6).spec.weights;
    // int 7*1 + sta 6*0.6 + spi 4*0.5 + frost 13*0.9 = 7 + 3.6 + 2 + 11.7
    expect(scoreItem({ int: 7, sta: 6, spi: 4, frost: 13, str: 9 }, frost)).toBe(24.3);
  });
  it("una escuela sin peso no cuenta", () => {
    const fire = weightsFor(8, 8).spec.weights;
    expect(scoreItem({ frost: 13 }, fire)).toBe(0);
  });
});
```

- [ ] **Step 2: Comprobar que falla**

Run: `npx vitest run tests/upgradesRules.test.ts`
Expected: FAIL (módulos inexistentes).

- [ ] **Step 3: Implementar `lib/upgrades/weights.ts`**

```ts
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
```

- [ ] **Step 4: Implementar `lib/upgrades/proficiency.ts`**

```ts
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
```

- [ ] **Step 5: Implementar `lib/upgrades/score.ts`**

```ts
import { STAT_KEYS, type ItemStats } from "@/lib/catalog/types";

export function scoreItem(stats: ItemStats, weights: ItemStats): number {
  let total = 0;
  for (const key of STAT_KEYS) total += (stats[key] ?? 0) * (weights[key] ?? 0);
  return Math.round(total * 100) / 100;
}
```

- [ ] **Step 6: Ejecutar los tests**

Run: `npx vitest run tests/upgradesRules.test.ts && npm run typecheck`
Expected: PASS y typecheck limpio.

- [ ] **Step 7: Commit**

```bash
git add lib/upgrades/weights.ts lib/upgrades/proficiency.ts lib/upgrades/score.ts tests/upgradesRules.test.ts
git commit -m "feat: pesos por especialización, competencias de clase y puntuación"
```

---

### Task 3: Motor de sugerencias

**Files:**
- Create: `lib/upgrades/engine.ts`
- Test: `tests/upgradesEngine.test.ts`

**Interfaces:**
- Consumes: `CatalogItem`, `ItemStats` (Task 1); `SpecWeights`, `weightsForGroup`, `minLevelFor`, `DUAL_WIELD_CLASSES`, `ENHANCEMENT_SPEC_ID`, `scoreItem` (Task 2); `iconUrl` from `@/lib/wowhead/tooltip`.
- Produces:

```ts
export type Source =
  | { kind: "drop"; npc: string; chance: number | null }
  | { kind: "craft"; profession: string; known: boolean }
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
export interface RecipeInfo { profession: string; known: boolean }
export interface EngineInput {
  level: number; classId: number; spec: SpecWeights; equipped: EquippedForEngine[];
  catalog: CatalogItem[]; recipes: Map<number, RecipeInfo[]>;
}
export function computeUpgrades(input: EngineInput): SlotUpgrades[];
export const UPGRADE_SLOTS: { slot: string; label: string }[];
```

Semántica (de la spec, adaptada al hueco de arma): el **valor** de un candidato es su puntuación con los pesos del grupo. En MAIN_HAND, un candidato de una mano suma además la puntuación de OFF_HAND equipada. La **base** es la puntuación de lo equipado en ese grupo: el peor anillo o abalorio; en MAIN_HAND, `MH + OH`. La ganancia es `valor − base`. La duración usa los valores. `effReq = max(requiredLevel, minLevelFor)`.

- [ ] **Step 1: Escribir el test que falla, `tests/upgradesEngine.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { computeUpgrades, type EngineInput, type EquippedForEngine } from "@/lib/upgrades/engine";
import type { CatalogItem } from "@/lib/catalog/types";
import type { SpecWeights } from "@/lib/upgrades/weights";

const SPEC: SpecWeights = { specId: 6, classId: 8, name: "Test", weights: { int: 1 } };

let nextId = 1000;
function item(p: Partial<CatalogItem> & { int?: number }): CatalogItem {
  const { int, ...rest } = p;
  return {
    id: nextId++, name: "x", icon: null, quality: "UNCOMMON", itemLevel: 20, requiredLevel: 20,
    inventoryType: "HEAD", itemClass: 4, itemSubclass: 1, stats: { int: int ?? 0 }, drop: null, randomEnchant: false,
    ...rest,
  };
}
function eq(slot: string, int: number, inventoryType = slot): EquippedForEngine {
  return { slot, id: nextId++, name: `eq-${slot}`, inventoryType, stats: { int } };
}
function run(p: Partial<EngineInput>) {
  return computeUpgrades({ level: 20, classId: 8, spec: SPEC, equipped: [], catalog: [], recipes: new Map(), ...p });
}
const slot = (res: ReturnType<typeof run>, s: string) => res.find((x) => x.slot === s)!;

describe("computeUpgrades", () => {
  it("lista los 15 huecos sin camisa ni tabardo", () => {
    expect(run({}).map((s) => s.slot)).toEqual([
      "HEAD", "NECK", "SHOULDER", "BACK", "CHEST", "WRIST", "HANDS", "WAIST", "LEGS", "FEET",
      "FINGER", "TRINKET", "MAIN_HAND", "OFF_HAND", "RANGED",
    ]);
  });

  it("duración hasta que aparece algo ≥10% mejor", () => {
    const a = item({ int: 10, requiredLevel: 18 });
    const b = item({ int: 10.5, requiredLevel: 22 }); // +5%: no corta
    const c = item({ int: 11, requiredLevel: 25 });   // +10%: corta en 25
    const s = slot(run({ catalog: [a, b, c] }), "HEAD");
    expect(s.now).toHaveLength(1);
    expect(s.now[0]).toMatchObject({ id: a.id, duration: 5, untilLevel: 24, gain: 10, score: 10 });
  });

  it("duración 0 si ya hay algo ≥10% mejor disponible, y no se sugiere", () => {
    const weak = item({ int: 10, requiredLevel: 15 });
    const strong = item({ int: 20, requiredLevel: 16 });
    const s = slot(run({ catalog: [weak, strong] }), "HEAD");
    expect(s.now.map((x) => x.id)).toEqual([strong.id]);
    expect(s.now[0]).toMatchObject({ duration: 41, untilLevel: 60 });
  });

  it("ordena por duración y luego por ganancia; máximo 3", () => {
    const long = item({ int: 12, requiredLevel: 10 });   // dura hasta que llega 14 (≥13.2) en 30 → 10 niveles
    const best = item({ int: 13, requiredLevel: 12 });   // corta 14.3? no hay → dura 41
    const c = item({ int: 12.5, requiredLevel: 11 });
    const d = item({ int: 12.2, requiredLevel: 11 });
    const late = item({ int: 14, requiredLevel: 30 });
    const s = slot(run({ catalog: [long, best, c, d, late] }), "HEAD");
    expect(s.now).toHaveLength(3);
    expect(s.now[0].id).toBe(best.id);
    expect(s.now.map((x) => x.duration)).toEqual([...s.now.map((x) => x.duration)].sort((x, y) => y - x));
  });

  it("solo sugiere si supera lo equipado", () => {
    const s = slot(run({ equipped: [eq("HEAD", 15)], catalog: [item({ int: 12, requiredLevel: 10 })] }), "HEAD");
    expect(s.now).toEqual([]);
    expect(s.equipped).toMatchObject({ name: "eq-HEAD", score: 15 });
  });

  it("anillos: compara con el peor equipado", () => {
    const ring = item({ int: 8, requiredLevel: 15, inventoryType: "FINGER", itemSubclass: 0 });
    const s = slot(run({ equipped: [eq("FINGER_1", 20), eq("FINGER_2", 5)], catalog: [ring] }), "FINGER");
    expect(s.equipped).toMatchObject({ score: 5 });
    expect(s.now[0]).toMatchObject({ id: ring.id, gain: 3 });
  });

  it("dos manos se compara con MH + OH", () => {
    const staff = item({ int: 14, requiredLevel: 15, inventoryType: "TWOHWEAPON", itemClass: 2, itemSubclass: 10 });
    const res = run({ equipped: [eq("MAIN_HAND", 8, "WEAPONMAINHAND"), eq("OFF_HAND", 4, "HOLDABLE")], catalog: [staff] });
    expect(slot(res, "MAIN_HAND").now[0]).toMatchObject({ id: staff.id, gain: 2 });
  });

  it("una mano suma la OH equipada", () => {
    const sword = item({ int: 10, requiredLevel: 15, inventoryType: "WEAPONMAINHAND", itemClass: 2, itemSubclass: 7 });
    const res = run({ equipped: [eq("MAIN_HAND", 8, "WEAPONMAINHAND"), eq("OFF_HAND", 4, "HOLDABLE")], catalog: [sword] });
    expect(slot(res, "MAIN_HAND").now[0]).toMatchObject({ id: sword.id, gain: 2, score: 14 });
  });

  it("sin sugerencias de OFF_HAND si lleva arma a dos manos", () => {
    const orb = item({ int: 50, requiredLevel: 15, inventoryType: "HOLDABLE", itemSubclass: 0 });
    const res = run({ equipped: [eq("MAIN_HAND", 8, "TWOHWEAPON")], catalog: [orb] });
    expect(slot(res, "OFF_HAND")).toMatchObject({ now: [], soon: [] });
  });

  it("filtra por competencia: el mago no recibe cuero", () => {
    const leather = item({ int: 30, requiredLevel: 15, itemSubclass: 2 });
    expect(slot(run({ catalog: [leather] }), "HEAD").now).toEqual([]);
  });

  it("próximos: solo si superan lo disponible ya; máximo 2", () => {
    const nowBest = item({ int: 10, requiredLevel: 18 });
    const worseSoon = item({ int: 9, requiredLevel: 22 });
    const soon1 = item({ int: 12, requiredLevel: 22 });
    const soon2 = item({ int: 13, requiredLevel: 24 });
    const soon3 = item({ int: 11, requiredLevel: 25 });
    const tooFar = item({ int: 40, requiredLevel: 26 });
    const s = slot(run({ catalog: [nowBest, worseSoon, soon1, soon2, soon3, tooFar] }), "HEAD");
    expect(s.soon).toHaveLength(2);
    expect(s.soon.map((x) => x.id)).not.toContain(worseSoon.id);
    expect(s.soon.map((x) => x.id)).not.toContain(tooFar.id);
  });

  it("orígenes: botín, receta conocida y otro", () => {
    const dropped = item({ int: 11, requiredLevel: 10, drop: { npc: "Lord Cobrahn", chance: 30.43 } });
    const crafted = item({ int: 11, requiredLevel: 10, inventoryType: "HAND" });
    const other = item({ int: 11, requiredLevel: 10, inventoryType: "FEET" });
    const res = run({
      catalog: [dropped, crafted, other],
      recipes: new Map([[crafted.id, [{ profession: "Sastrería", known: true }]]]),
    });
    expect(slot(res, "HEAD").now[0].sources).toEqual([{ kind: "drop", npc: "Lord Cobrahn", chance: 30.43 }]);
    expect(slot(res, "HANDS").now[0].sources).toEqual([{ kind: "craft", profession: "Sastrería", known: true }]);
    expect(slot(res, "FEET").now[0].sources).toEqual([{ kind: "other" }]);
    expect(slot(res, "FEET").now[0].wowheadUrl).toBe(`https://www.wowhead.com/forever/item=${other.id}`);
  });

  it("nivel 60: sin próximos", () => {
    const s = slot(run({ level: 60, catalog: [item({ int: 5, requiredLevel: 60 })] }), "HEAD");
    expect(s.soon).toEqual([]);
    expect(s.now[0]).toMatchObject({ duration: 1, untilLevel: 60 });
  });
});
```

- [ ] **Step 2: Comprobar que falla**

Run: `npx vitest run tests/upgradesEngine.test.ts`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `lib/upgrades/engine.ts`**

```ts
import type { CatalogItem, ItemStats } from "@/lib/catalog/types";
import { weightsForGroup, type SpecWeights } from "@/lib/upgrades/weights";
import { DUAL_WIELD_CLASSES, ENHANCEMENT_SPEC_ID, minLevelFor } from "@/lib/upgrades/proficiency";
import { scoreItem } from "@/lib/upgrades/score";
import { iconUrl } from "@/lib/wowhead/tooltip";

export type Source =
  | { kind: "drop"; npc: string; chance: number | null }
  | { kind: "craft"; profession: string; known: boolean }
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
export interface RecipeInfo { profession: string; known: boolean }
export interface EngineInput {
  level: number; classId: number; spec: SpecWeights; equipped: EquippedForEngine[];
  catalog: CatalogItem[]; recipes: Map<number, RecipeInfo[]>;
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

function sources(item: CatalogItem, recipes: Map<number, RecipeInfo[]>): Source[] {
  const out: Source[] = [];
  if (item.drop) out.push({ kind: "drop", npc: item.drop.npc, chance: item.drop.chance });
  for (const r of recipes.get(item.id) ?? []) out.push({ kind: "craft", profession: r.profession, known: r.known });
  return out.length ? out : [{ kind: "other" }];
}

export function computeUpgrades(input: EngineInput): SlotUpgrades[] {
  const { level, classId, spec, equipped, catalog, recipes } = input;
  const canDualWield = DUAL_WIELD_CLASSES.includes(classId) || spec.specId === ENHANCEMENT_SPEC_ID;
  const bySlot = new Map(equipped.map((e) => [e.slot, e]));
  const scoreOf = (e: EquippedForEngine | undefined, group: string) =>
    e ? scoreItem(e.stats, weightsForGroup(spec, group)) : 0;
  const mainIs2H = bySlot.get("MAIN_HAND")?.inventoryType === "TWOHWEAPON";

  return UPGRADE_SLOTS.map(({ slot: group, label }) => {
    // Lo equipado y la base de comparación del grupo
    let shown: EquippedForEngine | undefined;
    let base: number;
    let ohScore = 0;
    if (group === "FINGER" || group === "TRINKET") {
      const pair = [bySlot.get(`${group}_1`), bySlot.get(`${group}_2`)];
      const scored = pair.map((e) => ({ e, s: scoreOf(e, group) })).sort((a, b) => a.s - b.s);
      shown = scored[0].e ?? scored[1].e;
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
        duration: d.duration, untilLevel: d.until, sources: sources(c.item, recipes), randomEnchant: c.item.randomEnchant,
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
```

- [ ] **Step 4: Ejecutar los tests y ajustar solo las expectativas de los comentarios aritméticos si un caso de prueba estaba mal planteado (no la semántica de la spec)**

Run: `npx vitest run tests/upgradesEngine.test.ts && npm run typecheck`
Expected: PASS y typecheck limpio. Si un test falla, primero comprueba a mano la aritmética del caso (umbral `≥ 1.10 ×`, `end − start`, `untilLevel = end − 1`). Corrige el caso de prueba solo si su aritmética era errónea, y explícalo en el informe.

- [ ] **Step 5: Commit**

```bash
git add lib/upgrades/engine.ts tests/upgradesEngine.test.ts
git commit -m "feat: motor de sugerencias con duración y prioridad"
```

---

### Task 4: Almacén y descarga del catálogo

**Files:**
- Create: `lib/catalog/store.ts`, `lib/catalog/download.ts`
- Test: `tests/catalogStore.test.ts`, `tests/catalogDownload.test.ts`

**Interfaces:**
- Consumes: `CatalogItem`, `RecipeRow` (Task 1); `parseItemStats` (Task 1); `BlizzardClient`, `NotFoundError`, `UpstreamError` from `@/lib/blizzard/client`.
- Produces:

```ts
// store.ts
export interface CatalogInfo { downloadedAt: string; itemCount: number }
export interface CatalogStore {
  info(): CatalogInfo | null;
  items(): CatalogItem[];
  recipesByItem(): Map<number, RecipeRow[]>;
  replaceAll(items: CatalogItem[], recipes: RecipeRow[], downloadedAt: string): void;
}
export function createCatalogStore(file: string): CatalogStore;
// download.ts
export type Phase = "items" | "tooltips" | "recipes";
export interface Progress { phase: Phase; done: number; total: number }
export interface DownloadDeps {
  client: BlizzardClient;
  fetchTooltip: (id: number) => Promise<unknown | null>;
  onProgress?: (p: Progress) => void;
  log?: (msg: string) => void;
  concurrency?: number; // por defecto 4
  maxLevel?: number;    // por defecto 60 (los tests usan menos)
}
export async function downloadCatalog(deps: DownloadDeps): Promise<{ items: CatalogItem[]; recipes: RecipeRow[] }>;
export const CRAFT_PROFESSIONS: number[]; // [164, 165, 197, 202, 171, 333]
```

- [ ] **Step 1: Escribir el test del almacén, `tests/catalogStore.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { createCatalogStore } from "@/lib/catalog/store";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";

const item = (id: number): CatalogItem => ({
  id, name: `Item ${id}`, icon: "inv_x", quality: "RARE", itemLevel: 27, requiredLevel: 22, inventoryType: "CHEST",
  itemClass: 4, itemSubclass: 1, stats: { int: 7, frost: 13 }, drop: id === 1 ? { npc: "Boss", chance: 12.5 } : null,
  randomEnchant: id === 2,
});
const recipe: RecipeRow = { recipeId: 9, professionId: 197, professionName: "Sastrería", itemId: 2, reagents: [{ id: 5, name: "Tela", quantity: 3 }] };

describe("catalog store", () => {
  it("vacío al principio", () => {
    const s = createCatalogStore(":memory:");
    expect(s.info()).toBeNull();
    expect(s.items()).toEqual([]);
  });
  it("replaceAll guarda y sustituye por completo", () => {
    const s = createCatalogStore(":memory:");
    s.replaceAll([item(1), item(2)], [recipe], "2026-12-05T10:00:00.000Z");
    expect(s.info()).toEqual({ downloadedAt: "2026-12-05T10:00:00.000Z", itemCount: 2 });
    expect(s.items()).toEqual([item(1), item(2)]);
    expect(s.recipesByItem().get(2)).toEqual([recipe]);
    s.replaceAll([item(3)], [], "2026-12-06T10:00:00.000Z");
    expect(s.items().map((i) => i.id)).toEqual([3]);
    expect(s.recipesByItem().size).toBe(0);
    expect(s.info()?.itemCount).toBe(1);
  });
});
```

- [ ] **Step 2: Escribir el test de la descarga, `tests/catalogDownload.test.ts`**

```ts
import { describe, it, expect, vi } from "vitest";
import { downloadCatalog } from "@/lib/catalog/download";
import { NotFoundError, UpstreamError, type BlizzardClient } from "@/lib/blizzard/client";
import search22 from "./fixtures/catalog/search-22.json";
import professionIndex from "./fixtures/catalog/profession-index.json";
import profession165 from "./fixtures/catalog/profession-165.json";
import skillTier165 from "./fixtures/catalog/skill-tier-165.json";
import recipe1353 from "./fixtures/catalog/recipe-1353.json";
import robeTooltip from "./fixtures/tooltips/5766.json";

const EMPTY = { page: 1, pageSize: 0, maxPageSize: 100, pageCount: 0, results: [] };

function makeClient(over: Partial<Record<string, unknown>> = {}): BlizzardClient & { fetchJson: ReturnType<typeof vi.fn> } {
  const fetchJson = vi.fn(async (path: string) => {
    if (path in over) {
      const v = over[path];
      if (v instanceof Error) throw v;
      return v;
    }
    if (path.startsWith("/data/wow/search/item")) return path.includes("required_level=2&") ? search22 : EMPTY;
    if (path === "/data/wow/profession/index") return professionIndex;
    if (path === "/data/wow/profession/165") return profession165;
    if (path.startsWith("/data/wow/profession/165/skill-tier/")) return skillTier165;
    if (path.startsWith("/data/wow/profession/")) throw new NotFoundError(path);
    if (path === "/data/wow/recipe/1353") return { ...recipe1353, crafted_item: { ...recipe1353.crafted_item, id: 5766 } };
    if (path.startsWith("/data/wow/recipe/")) throw new NotFoundError(path);
    throw new Error(`inesperado ${path}`);
  });
  return { fetchJson } as never;
}

describe("downloadCatalog", () => {
  it("recorre niveles, filtra, añade tooltips y recetas", async () => {
    const client = makeClient();
    const fetchTooltip = vi.fn(async (id: number) => (id === 5766 ? robeTooltip : null));
    const progress = vi.fn();
    const { items, recipes } = await downloadCatalog({ client, fetchTooltip, onProgress: progress, maxLevel: 3 });

    expect(client.fetchJson).toHaveBeenCalledWith(
      "/data/wow/search/item?required_level=1&is_equippable=true&orderby=id&_page=1", "static",
    );
    // el fixture tiene 1 POOR (1755) que se descarta; quedan 2141, 2446, 5766, 7958, 9769
    expect(items.map((i) => i.id)).toEqual([2141, 2446, 5766, 7958, 9769]);
    const robe = items.find((i) => i.id === 5766)!;
    expect(robe).toMatchObject({
      name: "Toga de zahorí inferior", icon: "inv_chest_cloth_17", itemLevel: 27, requiredLevel: 22,
      inventoryType: "ROBE", itemClass: 4, itemSubclass: 1, stats: { armor: 41, int: 8, spellPower: 5 },
    });
    expect(items.find((i) => i.id === 2141)!.stats).toEqual({}); // tooltip fallido: sin estadísticas
    expect(recipes).toEqual([
      expect.objectContaining({ recipeId: 1353, professionId: 165, itemId: 5766, professionName: "Peletería" }),
    ]);
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: "tooltips" }));
  });

  it("aborta si falla la búsqueda de Blizzard", async () => {
    const client = makeClient({
      "/data/wow/search/item?required_level=1&is_equippable=true&orderby=id&_page=1": new UpstreamError("boom", 503),
    });
    await expect(downloadCatalog({ client, fetchTooltip: async () => null, maxLevel: 2 })).rejects.toBeInstanceOf(UpstreamError);
  });

  it("si falla el índice de profesiones, sigue sin recetas", async () => {
    const client = makeClient({ "/data/wow/profession/index": new UpstreamError("x", 500) });
    const log = vi.fn();
    const { items, recipes } = await downloadCatalog({ client, fetchTooltip: async () => null, maxLevel: 2, log });
    expect(items.length).toBe(5);
    expect(recipes).toEqual([]);
    expect(log).toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Comprobar que fallan**

Run: `npx vitest run tests/catalogStore.test.ts tests/catalogDownload.test.ts`
Expected: FAIL (módulos inexistentes).

- [ ] **Step 4: Implementar `lib/catalog/store.ts`**

```ts
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";

export interface CatalogInfo { downloadedAt: string; itemCount: number }
export interface CatalogStore {
  info(): CatalogInfo | null;
  items(): CatalogItem[];
  recipesByItem(): Map<number, RecipeRow[]>;
  replaceAll(items: CatalogItem[], recipes: RecipeRow[], downloadedAt: string): void;
}

interface ItemRow {
  id: number; name_es: string; item_level: number; required_level: number; inventory_type: string;
  item_class: number; item_subclass: number; quality: string; icon: string | null; stats_json: string;
  drop_npc: string | null; drop_chance: number | null; random_enchant: number;
}
interface RecipeDbRow { recipe_id: number; profession_id: number; profession_name: string; item_id: number; reagents_json: string }

export function createCatalogStore(file: string): CatalogStore {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY, name_es TEXT NOT NULL, item_level INTEGER NOT NULL, required_level INTEGER NOT NULL,
      inventory_type TEXT NOT NULL, item_class INTEGER NOT NULL, item_subclass INTEGER NOT NULL, quality TEXT NOT NULL,
      icon TEXT, stats_json TEXT NOT NULL, drop_npc TEXT, drop_chance REAL, random_enchant INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recipes (
      recipe_id INTEGER PRIMARY KEY, profession_id INTEGER NOT NULL, profession_name TEXT NOT NULL,
      item_id INTEGER NOT NULL, reagents_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  const insItem = db.prepare(`INSERT INTO items VALUES (@id, @name_es, @item_level, @required_level, @inventory_type,
    @item_class, @item_subclass, @quality, @icon, @stats_json, @drop_npc, @drop_chance, @random_enchant)`);
  const insRecipe = db.prepare("INSERT INTO recipes VALUES (@recipe_id, @profession_id, @profession_name, @item_id, @reagents_json)");
  const setMeta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");

  const replace = db.transaction((items: CatalogItem[], recipes: RecipeRow[], downloadedAt: string) => {
    db.exec("DELETE FROM items; DELETE FROM recipes;");
    for (const i of items) {
      insItem.run({
        id: i.id, name_es: i.name, item_level: i.itemLevel, required_level: i.requiredLevel, inventory_type: i.inventoryType,
        item_class: i.itemClass, item_subclass: i.itemSubclass, quality: i.quality, icon: i.icon,
        stats_json: JSON.stringify(i.stats), drop_npc: i.drop?.npc ?? null, drop_chance: i.drop?.chance ?? null,
        random_enchant: i.randomEnchant ? 1 : 0,
      });
    }
    for (const r of recipes) {
      insRecipe.run({
        recipe_id: r.recipeId, profession_id: r.professionId, profession_name: r.professionName,
        item_id: r.itemId, reagents_json: JSON.stringify(r.reagents),
      });
    }
    setMeta.run("downloaded_at", downloadedAt);
    setMeta.run("item_count", String(items.length));
  });

  return {
    info() {
      const rows = db.prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[];
      const m = new Map(rows.map((r) => [r.key, r.value]));
      const at = m.get("downloaded_at");
      return at ? { downloadedAt: at, itemCount: Number(m.get("item_count") ?? 0) } : null;
    },
    items() {
      return (db.prepare("SELECT * FROM items ORDER BY id").all() as ItemRow[]).map((r) => ({
        id: r.id, name: r.name_es, icon: r.icon, quality: r.quality, itemLevel: r.item_level, requiredLevel: r.required_level,
        inventoryType: r.inventory_type, itemClass: r.item_class, itemSubclass: r.item_subclass,
        stats: JSON.parse(r.stats_json), drop: r.drop_npc ? { npc: r.drop_npc, chance: r.drop_chance } : null,
        randomEnchant: r.random_enchant === 1,
      }));
    },
    recipesByItem() {
      const map = new Map<number, RecipeRow[]>();
      for (const r of db.prepare("SELECT * FROM recipes ORDER BY recipe_id").all() as RecipeDbRow[]) {
        const row: RecipeRow = {
          recipeId: r.recipe_id, professionId: r.profession_id, professionName: r.profession_name,
          itemId: r.item_id, reagents: JSON.parse(r.reagents_json),
        };
        map.set(r.item_id, [...(map.get(r.item_id) ?? []), row]);
      }
      return map;
    },
    replaceAll: (items, recipes, downloadedAt) => replace(items, recipes, downloadedAt),
  };
}
```

- [ ] **Step 5: Implementar `lib/catalog/download.ts`**

```ts
import type { BlizzardClient } from "@/lib/blizzard/client";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";
import { parseItemStats } from "@/lib/catalog/tooltipStats";

export type Phase = "items" | "tooltips" | "recipes";
export interface Progress { phase: Phase; done: number; total: number }
export interface DownloadDeps {
  client: BlizzardClient;
  fetchTooltip: (id: number) => Promise<unknown | null>;
  onProgress?: (p: Progress) => void;
  log?: (msg: string) => void;
  concurrency?: number;
  maxLevel?: number;
}

/** Herrería, Peletería, Sastrería, Ingeniería, Alquimia, Encantamiento. */
export const CRAFT_PROFESSIONS = [164, 165, 197, 202, 171, 333];
const EXCLUDED_INVENTORY = new Set(["BODY", "TABARD", "BAG", "AMMO", "QUIVER", "RELIC", "NON_EQUIP"]);

type Localized = Record<string, string | undefined>;
interface SearchResult {
  data: {
    id: number; name: Localized; level: number; required_level: number; is_equippable: boolean;
    inventory_type: { type: string }; item_class: { id: number }; item_subclass: { id: number }; quality: { type: string };
  };
}
interface SearchPage { pageCount: number; resultCountCapped?: boolean; results: SearchResult[] }
interface Ref { id: number; name?: string }

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

export async function downloadCatalog(deps: DownloadDeps): Promise<{ items: CatalogItem[]; recipes: RecipeRow[] }> {
  const { client, fetchTooltip } = deps;
  const report = deps.onProgress ?? (() => {});
  const log = deps.log ?? ((m: string) => console.warn("[catalog]", m));
  const size = deps.concurrency ?? 4;
  const maxLevel = deps.maxLevel ?? 60;

  // 1. Objetos por nivel requerido (un error aquí aborta la descarga)
  const byId = new Map<number, CatalogItem>();
  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    for (let page = 1; ; page++) {
      const res = await client.fetchJson<SearchPage>(
        `/data/wow/search/item?required_level=${lvl}&is_equippable=true&orderby=id&_page=${page}`, "static",
      );
      if (res.resultCountCapped) log(`nivel ${lvl}: resultados recortados por Blizzard`);
      for (const { data: d } of res.results) {
        if (!d.is_equippable || d.quality.type === "POOR" || EXCLUDED_INVENTORY.has(d.inventory_type.type)) continue;
        byId.set(d.id, {
          id: d.id, name: d.name.es_ES ?? d.name.en_US ?? `#${d.id}`, icon: null, quality: d.quality.type,
          itemLevel: d.level, requiredLevel: d.required_level, inventoryType: d.inventory_type.type,
          itemClass: d.item_class.id, itemSubclass: d.item_subclass.id, stats: {}, drop: null, randomEnchant: false,
        });
      }
      if (page >= res.pageCount) break;
    }
    report({ phase: "items", done: lvl, total: maxLevel });
  }
  const items = [...byId.values()].sort((a, b) => a.id - b.id);

  // 2. Tooltips de Wowhead (un fallo deja el objeto sin estadísticas)
  let done = 0;
  await pool(items, size, async (item) => {
    const parsed = parseItemStats(await fetchTooltip(item.id));
    if (parsed) {
      item.icon = parsed.icon;
      item.stats = parsed.stats;
      item.drop = parsed.drop;
      item.randomEnchant = parsed.randomEnchant;
    } else {
      log(`tooltip ${item.id} no disponible`);
    }
    report({ phase: "tooltips", done: ++done, total: items.length });
  });

  // 3. Recetas (los fallos se registran y se continúa)
  const recipes: RecipeRow[] = [];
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
            for (const r of c.recipes) refs.push({ recipeId: r.id, professionId: p.id, professionName: prof.name });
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
  return { items, recipes };
}
```

- [ ] **Step 6: Ejecutar los tests**

Run: `npx vitest run tests/catalogStore.test.ts tests/catalogDownload.test.ts && npm run typecheck`
Expected: PASS y typecheck limpio.

- [ ] **Step 7: Commit**

```bash
git add lib/catalog/store.ts lib/catalog/download.ts tests/catalogStore.test.ts tests/catalogDownload.test.ts tests/fixtures/catalog
git commit -m "feat: almacén SQLite y descarga del catálogo de objetos y recetas"
```

---

### Task 5: Trabajo de descarga y API del catálogo

**Files:**
- Create: `lib/catalog/job.ts`, `app/api/catalog/route.ts`
- Modify: `lib/server.ts`
- Test: `tests/catalogJob.test.ts`

**Interfaces:**
- Consumes: `CatalogStore` (Task 4), `downloadCatalog`, `Progress`, `Phase` (Task 4), `fetchTooltipJson` (Task 1), `createBlizzardClient`, `loadConfig`.
- Produces:

```ts
export interface JobStatus {
  state: "idle" | "running" | "error"; phase: Phase | null; done: number; total: number;
  error: string | null; downloadedAt: string | null; itemCount: number;
}
export interface CatalogJob { status(): JobStatus; start(): JobStatus }
export function createCatalogJob(deps: {
  store: CatalogStore;
  run: (onProgress: (p: Progress) => void) => Promise<{ items: CatalogItem[]; recipes: RecipeRow[] }>;
  now?: () => Date;
}): CatalogJob;
// lib/server.ts
export function getCatalog(): { store: CatalogStore; job: CatalogJob };
```

- [ ] **Step 1: Escribir el test que falla, `tests/catalogJob.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { createCatalogJob } from "@/lib/catalog/job";
import { createCatalogStore } from "@/lib/catalog/store";
import type { CatalogItem } from "@/lib/catalog/types";

const item: CatalogItem = {
  id: 1, name: "A", icon: null, quality: "RARE", itemLevel: 10, requiredLevel: 5, inventoryType: "HEAD",
  itemClass: 4, itemSubclass: 1, stats: {}, drop: null, randomEnchant: false,
};

function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe("catalog job", () => {
  it("idle sin catálogo; running con progreso; idle con fecha al terminar", async () => {
    const store = createCatalogStore(":memory:");
    const d = deferred<{ items: CatalogItem[]; recipes: [] }>();
    let report!: (p: { phase: "tooltips"; done: number; total: number }) => void;
    let runs = 0;
    const job = createCatalogJob({
      store, now: () => new Date("2026-12-05T10:00:00Z"),
      run: (onProgress) => { runs++; report = onProgress; return d.promise; },
    });
    expect(job.status()).toMatchObject({ state: "idle", downloadedAt: null, itemCount: 0 });
    expect(job.start()).toMatchObject({ state: "running" });
    expect(job.start()).toMatchObject({ state: "running" });
    expect(runs).toBe(1); // no permite dos descargas a la vez
    report({ phase: "tooltips", done: 3, total: 10 });
    expect(job.status()).toMatchObject({ phase: "tooltips", done: 3, total: 10 });
    d.resolve({ items: [item], recipes: [] });
    await d.promise; await Promise.resolve(); await Promise.resolve();
    expect(job.status()).toMatchObject({ state: "idle", downloadedAt: "2026-12-05T10:00:00.000Z", itemCount: 1, error: null });
  });

  it("error: conserva el catálogo anterior", async () => {
    const store = createCatalogStore(":memory:");
    store.replaceAll([item], [], "2026-12-01T00:00:00.000Z");
    const d = deferred<never>();
    const job = createCatalogJob({ store, run: () => d.promise });
    job.start();
    d.reject(new Error("Blizzard respondió 503"));
    await d.promise.catch(() => {}); await Promise.resolve(); await Promise.resolve();
    expect(job.status()).toMatchObject({
      state: "error", error: "Blizzard respondió 503", downloadedAt: "2026-12-01T00:00:00.000Z", itemCount: 1,
    });
  });
});
```

- [ ] **Step 2: Comprobar que falla**

Run: `npx vitest run tests/catalogJob.test.ts`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `lib/catalog/job.ts`**

```ts
import type { CatalogStore } from "@/lib/catalog/store";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";
import type { Phase, Progress } from "@/lib/catalog/download";

export interface JobStatus {
  state: "idle" | "running" | "error"; phase: Phase | null; done: number; total: number;
  error: string | null; downloadedAt: string | null; itemCount: number;
}
export interface CatalogJob { status(): JobStatus; start(): JobStatus }

export function createCatalogJob(deps: {
  store: CatalogStore;
  run: (onProgress: (p: Progress) => void) => Promise<{ items: CatalogItem[]; recipes: RecipeRow[] }>;
  now?: () => Date;
}): CatalogJob {
  const now = deps.now ?? (() => new Date());
  let state: JobStatus["state"] = "idle";
  let progress: Progress | null = null;
  let error: string | null = null;

  const status = (): JobStatus => {
    const info = deps.store.info();
    return {
      state, phase: progress?.phase ?? null, done: progress?.done ?? 0, total: progress?.total ?? 0, error,
      downloadedAt: info?.downloadedAt ?? null, itemCount: info?.itemCount ?? 0,
    };
  };

  return {
    status,
    start() {
      if (state === "running") return status();
      state = "running";
      progress = null;
      error = null;
      deps.run((p) => { progress = p; })
        .then(({ items, recipes }) => {
          deps.store.replaceAll(items, recipes, now().toISOString());
          state = "idle";
          progress = null;
        })
        .catch((err: unknown) => {
          state = "error";
          error = err instanceof Error ? err.message : String(err);
          console.warn("[catalog] descarga fallida:", error);
        });
      return status();
    },
  };
}
```

- [ ] **Step 4: Ampliar `lib/server.ts`**

Añadir estos imports y la función al final del archivo, sin tocar `getServices`:

```ts
import { createCatalogStore, type CatalogStore } from "@/lib/catalog/store";
import { createCatalogJob, type CatalogJob } from "@/lib/catalog/job";
import { downloadCatalog } from "@/lib/catalog/download";
import { fetchTooltipJson } from "@/lib/wowhead/tooltip";

let catalog: { store: CatalogStore; job: CatalogJob } | null = null;

export function getCatalog(): { store: CatalogStore; job: CatalogJob } {
  if (!catalog) {
    const cfg = loadConfig();
    const store = createCatalogStore(path.join(cfg.dataDir, "catalog.sqlite"));
    const client = createBlizzardClient(cfg);
    const job = createCatalogJob({
      store,
      run: (onProgress) => downloadCatalog({ client, fetchTooltip: (id) => fetchTooltipJson(id), onProgress }),
    });
    catalog = { store, job };
  }
  return catalog;
}
```

(Fusiona el import de `getItemTooltip` existente con `fetchTooltipJson` en una sola línea.)

- [ ] **Step 5: Crear `app/api/catalog/route.ts`**

```ts
import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return NextResponse.json(getCatalog().job.status());
}

export function POST() {
  return NextResponse.json(getCatalog().job.start(), { status: 202 });
}
```

- [ ] **Step 6: Ejecutar los tests**

Run: `npx vitest run tests/catalogJob.test.ts && npm run typecheck`
Expected: PASS y typecheck limpio.

- [ ] **Step 7: Commit**

```bash
git add lib/catalog/job.ts app/api/catalog/route.ts lib/server.ts tests/catalogJob.test.ts
git commit -m "feat: trabajo de descarga del catálogo y API de estado"
```

---

### Task 6: Servicio y API de sugerencias

**Files:**
- Modify: `lib/blizzard/character.ts`, `lib/server.ts`
- Create: `lib/upgrades/service.ts`, `app/api/character/[slug]/upgrades/route.ts`
- Test: `tests/upgradesService.test.ts`

**Interfaces:**
- Consumes: `CharacterApi` (`getProfile`, `getEquipment`), `RawProfile`, `RawEquipment` (existing); `CatalogStore` (Task 4); `computeUpgrades`, `SlotUpgrades` (Task 3); `weightsFor` (Task 2); `parseItemStats`, `ParsedTooltip` (Task 1); `fetchTooltipJson` (Task 1); `cached` from `@/lib/cache`.
- Produces:

```ts
// lib/blizzard/character.ts
export interface RawSpecializations {
  specialization_groups?: { is_active?: boolean; specializations?: { specialization?: { id?: number; name?: string } }[] }[];
}
export interface RawProfessions {
  primaries?: { tiers?: { known_recipes?: { id: number }[] }[] }[];
  secondaries?: { tiers?: { known_recipes?: { id: number }[] }[] }[];
}
export interface ProfileExtrasApi {
  getSpecializations(slug: string): Promise<RawSpecializations>;
  getProfessions(slug: string): Promise<RawProfessions>;
}
export function createProfileExtrasApi(client: BlizzardClient, cache: Cache): ProfileExtrasApi;
// lib/upgrades/service.ts
export class CatalogMissingError extends Error {}
export interface UpgradesView { spec: { id: number; name: string; detected: boolean }; level: number; slots: SlotUpgrades[] }
export interface UpgradeServiceDeps {
  api: Pick<CharacterApi, "getProfile" | "getEquipment">;
  extras: ProfileExtrasApi;
  catalog: Pick<CatalogStore, "info" | "items" | "recipesByItem">;
  equippedStats: (id: number) => Promise<ParsedTooltip | null>;
}
export async function loadUpgrades(slug: string, deps: UpgradeServiceDeps): Promise<UpgradesView>;
// lib/server.ts
export function getUpgradeServices(): UpgradeServiceDeps;
```

- [ ] **Step 1: Escribir el test que falla, `tests/upgradesService.test.ts`**

```ts
import { describe, it, expect, vi } from "vitest";
import profile from "./fixtures/profile.json";
import equipment from "./fixtures/equipment.json";
import specializations from "./fixtures/specializations.json";
import professions from "./fixtures/professions.json";
import { loadUpgrades, CatalogMissingError, type UpgradeServiceDeps } from "@/lib/upgrades/service";
import { NotFoundError } from "@/lib/blizzard/client";
import type { RawEquipment, RawProfile } from "@/lib/model";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";

const knownRecipeId = professions.primaries[0].tiers[0].known_recipes[0].id;

const hood: CatalogItem = {
  id: 999001, name: "Capucha", icon: null, quality: "RARE", itemLevel: 30, requiredLevel: 25, inventoryType: "HEAD",
  itemClass: 4, itemSubclass: 1, stats: { int: 50 }, drop: null, randomEnchant: false,
};
const recipe: RecipeRow = { recipeId: knownRecipeId, professionId: 197, professionName: "Sastrería", itemId: hood.id, reagents: [] };

function deps(over: Partial<UpgradeServiceDeps> = {}): UpgradeServiceDeps {
  return {
    api: {
      getProfile: vi.fn(async () => profile as unknown as RawProfile),
      getEquipment: vi.fn(async () => equipment as unknown as RawEquipment),
    },
    extras: {
      getSpecializations: vi.fn(async () => specializations),
      getProfessions: vi.fn(async () => professions),
    },
    catalog: {
      info: () => ({ downloadedAt: "2026-12-05T10:00:00.000Z", itemCount: 1 }),
      items: () => [hood],
      recipesByItem: () => new Map([[hood.id, [recipe]]]),
    },
    equippedStats: vi.fn(async () => ({ icon: null, stats: { int: 1 }, drop: null, randomEnchant: false })),
    ...over,
  };
}

describe("loadUpgrades", () => {
  it("usa la spec activa, puntúa lo equipado y marca recetas conocidas", async () => {
    const view = await loadUpgrades("morwyn-glenwood", deps());
    expect(view.spec).toEqual({ id: 6, name: "Mago Escarcha", detected: true });
    expect(view.level).toBe((profile as unknown as RawProfile).level);
    const head = view.slots.find((s) => s.slot === "HEAD")!;
    expect(head.now[0]).toMatchObject({ id: hood.id, sources: [{ kind: "craft", profession: "Sastrería", known: true }] });
  });
  it("409 lógico: sin catálogo lanza CatalogMissingError", async () => {
    const d = deps({ catalog: { info: () => null, items: () => [], recipesByItem: () => new Map() } });
    await expect(loadUpgrades("morwyn-glenwood", d)).rejects.toBeInstanceOf(CatalogMissingError);
  });
  it("si fallan spec y profesiones, sigue con la spec por defecto y recetas desconocidas", async () => {
    const d = deps({
      extras: {
        getSpecializations: vi.fn(async () => { throw new Error("x"); }),
        getProfessions: vi.fn(async () => { throw new Error("y"); }),
      },
    });
    const view = await loadUpgrades("morwyn-glenwood", d);
    expect(view.spec).toMatchObject({ name: "Mago Arcano", detected: false });
    const head = view.slots.find((s) => s.slot === "HEAD")!;
    expect(head.now[0].sources).toEqual([{ kind: "craft", profession: "Sastrería", known: false }]);
  });
  it("propaga NotFoundError del perfil", async () => {
    const d = deps();
    (d.api.getProfile as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new NotFoundError("x"));
    await expect(loadUpgrades("a-b", d)).rejects.toBeInstanceOf(NotFoundError);
  });
});
```

El fixture de Morwyn es de nivel 25, así que `hood` (nivel requerido 25) entra en "ya".

- [ ] **Step 2: Comprobar que falla**

Run: `npx vitest run tests/upgradesService.test.ts`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Añadir `createProfileExtrasApi` en `lib/blizzard/character.ts`**

Añadir al final del archivo (los tipos y la función de la sección Interfaces):

```ts
export interface RawSpecializations {
  specialization_groups?: { is_active?: boolean; specializations?: { specialization?: { id?: number; name?: string } }[] }[];
}
export interface RawProfessions {
  primaries?: { tiers?: { known_recipes?: { id: number }[] }[] }[];
  secondaries?: { tiers?: { known_recipes?: { id: number }[] }[] }[];
}
export interface ProfileExtrasApi {
  getSpecializations(slug: string): Promise<RawSpecializations>;
  getProfessions(slug: string): Promise<RawProfessions>;
}

export function createProfileExtrasApi(client: BlizzardClient, cache: Cache): ProfileExtrasApi {
  const base = (slug: string) => `/profile/wow/character/${encodeURIComponent(slug)}`;
  return {
    getSpecializations: (slug) =>
      cached(cache, `bz:specs:${slug}`, TTL, () => client.fetchJson<RawSpecializations>(`${base(slug)}/specializations`, "profile")),
    getProfessions: (slug) =>
      cached(cache, `bz:profs:${slug}`, TTL, () => client.fetchJson<RawProfessions>(`${base(slug)}/professions`, "profile")),
  };
}
```

- [ ] **Step 4: Implementar `lib/upgrades/service.ts`**

```ts
import type { CharacterApi, ProfileExtrasApi } from "@/lib/blizzard/character";
import type { CatalogStore } from "@/lib/catalog/store";
import type { ParsedTooltip } from "@/lib/catalog/tooltipStats";
import { computeUpgrades, type RecipeInfo, type SlotUpgrades } from "@/lib/upgrades/engine";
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
  catalog: Pick<CatalogStore, "info" | "items" | "recipesByItem">;
  equippedStats: (id: number) => Promise<ParsedTooltip | null>;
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
    recipes.set(itemId, rows.map((r) => ({ profession: r.professionName, known: known.has(r.recipeId) })));
  }

  const equipped = await Promise.all(
    (equipment.equipped_items ?? []).map(async (i) => ({
      slot: i.slot.type ?? "",
      id: i.item.id,
      name: i.name ?? `#${i.item.id}`,
      inventoryType: i.inventory_type?.type ?? null,
      stats: (await deps.equippedStats(i.item.id).catch(() => null))?.stats ?? {},
    })),
  );

  return {
    spec: { id: spec.specId, name: spec.name, detected },
    level: profile.level,
    slots: computeUpgrades({ level: profile.level, classId, spec, equipped, catalog: deps.catalog.items(), recipes }),
  };
}
```

- [ ] **Step 5: Añadir `getUpgradeServices` en `lib/server.ts`**

```ts
import { cached } from "@/lib/cache";
import { createProfileExtrasApi } from "@/lib/blizzard/character";
import { parseItemStats } from "@/lib/catalog/tooltipStats";
import type { UpgradeServiceDeps } from "@/lib/upgrades/service";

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
      equippedStats: (id) => cached(cache, `wh:stats:${id}`, null, async () => parseItemStats(await fetchTooltipJson(id))),
    };
  }
  return upgrades;
}
```

(Fusiona los imports con los existentes. `cached` no guarda en caché un `null`: `cache.get` lo trata como fallo y se reintenta la próxima vez, que es lo que queremos para tooltips fallidos.)

- [ ] **Step 6: Crear `app/api/character/[slug]/upgrades/route.ts`**

```ts
import { NextResponse } from "next/server";
import { isValidSlug } from "@/lib/slug";
import { NotFoundError, UpstreamError } from "@/lib/blizzard/client";
import { CatalogMissingError, loadUpgrades } from "@/lib/upgrades/service";
import { getUpgradeServices } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = decode((await params).slug).toLowerCase();
  if (!isValidSlug(slug)) return NextResponse.json({ error: "invalid_slug" }, { status: 400 });
  try {
    return NextResponse.json(await loadUpgrades(slug, getUpgradeServices()));
  } catch (err) {
    if (err instanceof CatalogMissingError) return NextResponse.json({ error: "catalog_missing" }, { status: 409 });
    if (err instanceof NotFoundError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (err instanceof UpstreamError) {
      console.warn("[api/upgrades]", err.message);
      return NextResponse.json({ error: "upstream" }, { status: 502 });
    }
    console.error("[api/upgrades]", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
```

- [ ] **Step 7: Ejecutar los tests**

Run: `npm test && npm run typecheck`
Expected: toda la suite PASS y typecheck limpio.

- [ ] **Step 8: Commit**

```bash
git add lib/blizzard/character.ts lib/upgrades/service.ts lib/server.ts "app/api/character/[slug]/upgrades/route.ts" tests/upgradesService.test.ts tests/fixtures/specializations.json tests/fixtures/professions.json
git commit -m "feat: servicio y API de sugerencias de mejoras"
```

---

### Task 7: Pestaña "Mejoras" en la interfaz

**Files:**
- Create: `components/UpgradesPanel.tsx`, `components/CatalogStatus.tsx`, `components/UpgradeCard.tsx`
- Modify: `components/CharacterHeader.tsx`, `components/Armory.tsx`, `app/globals.css`

**Interfaces:**
- Consumes: `UpgradesView` (Task 6), `Suggestion`, `Source`, `SlotUpgrades` (Task 3), `JobStatus` (Task 5); rutas `GET/POST /api/catalog` y `GET /api/character/[slug]/upgrades`.

- [ ] **Step 1: `components/CharacterHeader.tsx`: aceptar `children` para las pestañas dentro de la cabecera**

Así el selector existente `.char-header + .panel` sigue aplicando al panel siguiente.

```tsx
import type { ReactNode } from "react";
import type { CharacterView } from "@/lib/model";
import { classColor } from "@/lib/classColors";

export default function CharacterHeader({ view, children }: { view: CharacterView; children?: ReactNode }) {
  return (
    <header className="char-header">
      <h1>{view.name} {view.surname}</h1>
      <p>
        Nivel {view.level} · {view.race} ·{" "}
        <span style={{ color: classColor(view.classId), fontWeight: 600 }}>{view.className}</span>
        {view.guild ? <> · &lsaquo;{view.guild}&rsaquo;</> : null} · {view.factionName}
      </p>
      {children}
    </header>
  );
}
```

- [ ] **Step 2: `components/UpgradeCard.tsx`**

```tsx
import type { Source, Suggestion } from "@/lib/upgrades/engine";

function sourceText(s: Source): string {
  if (s.kind === "drop") return `Botín: ${s.npc}${s.chance !== null ? ` (${s.chance.toLocaleString("es-ES")} %)` : ""}`;
  if (s.kind === "craft") return `Fabricable: ${s.profession}${s.known ? " ✓ conocida" : ""}`;
  return "Otro origen";
}

export default function UpgradeCard({ s }: { s: Suggestion }) {
  const q = `var(--q-${s.quality.toLowerCase()}, #fff)`;
  return (
    <div className="upgrade-card" style={{ ["--q" as string]: q }}>
      <div className="slot-icon">{s.iconUrl ? <img src={s.iconUrl} alt="" width={36} height={36} /> : null}</div>
      <div className="upgrade-body">
        <a className="slot-name" href={s.wowheadUrl} target="_blank" rel="noreferrer">{s.name}</a>
        <div className="upgrade-meta">
          <span className="upgrade-gain">+{s.gain.toLocaleString("es-ES")} pts</span>
          {" · "}mejor durante {s.duration} {s.duration === 1 ? "nivel" : "niveles"} (hasta el {s.untilLevel})
          {" · "}ilvl {s.itemLevel} · nivel {s.requiredLevel}
        </div>
        <div className="upgrade-sources">
          {s.sources.map((src, i) => (
            <span key={i} className={`source source-${src.kind}${src.kind === "craft" && src.known ? " known" : ""}`}>
              {sourceText(src)}
            </span>
          ))}
          {s.randomEnchant && <span className="source">Variante aleatoria</span>}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: `components/CatalogStatus.tsx`**

```tsx
"use client";
import { useEffect, useRef, useState } from "react";
import type { JobStatus } from "@/lib/catalog/job";

const PHASE: Record<string, string> = { items: "Objetos por nivel", tooltips: "Estadísticas (Wowhead)", recipes: "Recetas" };

export default function CatalogStatus({ onReady }: { onReady: () => void }) {
  const [status, setStatus] = useState<JobStatus | null>(null);
  const wasRunning = useRef(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const s = (await (await fetch("/api/catalog")).json()) as JobStatus;
        if (!alive) return;
        setStatus(s);
        if (wasRunning.current && s.state === "idle") onReady();
        wasRunning.current = s.state === "running";
        if (s.state === "running") timer = setTimeout(poll, 2000);
      } catch {
        if (alive) timer = setTimeout(poll, 5000);
      }
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [onReady, status?.state === "running"]); // reinicia el sondeo al empezar una descarga

  async function start() {
    const s = (await (await fetch("/api/catalog", { method: "POST" })).json()) as JobStatus;
    setStatus(s);
  }

  if (!status) return <div className="catalog-status">Comprobando catálogo…</div>;
  if (status.state === "running") {
    const pct = status.total ? Math.round((status.done / status.total) * 100) : 0;
    return (
      <div className="catalog-status">
        <span>Descargando catálogo · {status.phase ? PHASE[status.phase] : "Preparando"} · {status.done}/{status.total}</span>
        <div className="progress"><div style={{ width: `${pct}%` }} /></div>
      </div>
    );
  }
  return (
    <div className="catalog-status">
      {status.downloadedAt ? (
        <span>
          Catálogo del {new Date(status.downloadedAt).toLocaleDateString("es-ES")} · {status.itemCount.toLocaleString("es-ES")} objetos
        </span>
      ) : (
        <span>Para sugerir mejoras hace falta descargar el catálogo de objetos (tarda unos minutos).</span>
      )}
      {status.state === "error" && <span className="form-error">La última descarga falló: {status.error}</span>}
      <button className="btn-ghost" type="button" onClick={start}>
        {status.downloadedAt ? "Actualizar" : "Descargar catálogo"}
      </button>
    </div>
  );
}
```

- [ ] **Step 4: `components/UpgradesPanel.tsx`**

```tsx
"use client";
import { useCallback, useEffect, useState } from "react";
import type { UpgradesView } from "@/lib/upgrades/service";
import type { Source, Suggestion } from "@/lib/upgrades/engine";
import CatalogStatus from "@/components/CatalogStatus";
import UpgradeCard from "@/components/UpgradeCard";

type Kind = Source["kind"];
const KINDS: { kind: Kind; label: string }[] = [
  { kind: "drop", label: "Botín" }, { kind: "craft", label: "Fabricable" }, { kind: "other", label: "Otro" },
];

type State = { kind: "loading" } | { kind: "missing" } | { kind: "error" } | { kind: "ready"; view: UpgradesView };

export default function UpgradesPanel({ slug }: { slug: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [filter, setFilter] = useState<Set<Kind>>(new Set(["drop", "craft", "other"]));

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/character/${encodeURIComponent(slug)}/upgrades`);
      if (res.status === 409) return setState({ kind: "missing" });
      if (!res.ok) return setState({ kind: "error" });
      setState({ kind: "ready", view: (await res.json()) as UpgradesView });
    } catch {
      setState({ kind: "error" });
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  const visible = (list: Suggestion[]) => list.filter((s) => s.sources.some((src) => filter.has(src.kind)));
  const toggle = (k: Kind) =>
    setFilter((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });

  return (
    <section className="panel upgrades">
      <CatalogStatus onReady={load} />
      {state.kind === "loading" && <p className="upgrades-note">Calculando mejoras…</p>}
      {state.kind === "missing" && <p className="upgrades-note">Descarga el catálogo para ver las sugerencias.</p>}
      {state.kind === "error" && (
        <p className="upgrades-note">
          No se pudieron calcular las mejoras. <button className="btn-ghost" type="button" onClick={load}>Reintentar</button>
        </p>
      )}
      {state.kind === "ready" && (
        <>
          <div className="upgrades-head">
            <span>
              Pesos: {state.view.spec.name}
              {!state.view.spec.detected && " (spec no detectada)"}
            </span>
            <div className="upgrades-filter" role="group" aria-label="Filtrar por origen">
              {KINDS.map(({ kind, label }) => (
                <button key={kind} type="button" className={`chip${filter.has(kind) ? " active" : ""}`}
                  aria-pressed={filter.has(kind)} onClick={() => toggle(kind)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {state.view.slots.map((slot) => {
            const now = visible(slot.now);
            const soon = visible(slot.soon);
            return (
              <div key={slot.slot} className="upgrade-slot">
                <h3>
                  {slot.label}
                  <span className="upgrade-equipped">{slot.equipped ? slot.equipped.name : "(vacío)"}</span>
                </h3>
                {now.length ? now.map((s) => <UpgradeCard key={s.id} s={s} />) : <p className="upgrade-none">✓ Sin mejoras ahora</p>}
                {soon.length > 0 && (
                  <div className="upgrade-soon">
                    {soon.map((s) => (
                      <div key={s.id}>
                        <div className="upgrade-soon-level">Nivel {s.requiredLevel}</div>
                        <UpgradeCard s={s} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
```

- [ ] **Step 5: `components/Armory.tsx`: pestañas**

Añadir `import UpgradesPanel from "@/components/UpgradesPanel";` y el estado `const [tab, setTab] = useState<"equipo" | "mejoras">("equipo");`. Dentro de `load`, justo después de `setState({ kind: "loading", slug });`, añadir `setTab("equipo");`. Sustituir el bloque `state.kind === "ready"` por:

```tsx
        {state.kind === "ready" && (
          <>
            <CharacterHeader view={state.view}>
              <nav className="tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === "equipo"} className={tab === "equipo" ? "active" : ""}
                  onClick={() => setTab("equipo")}>Equipo</button>
                <button type="button" role="tab" aria-selected={tab === "mejoras"} className={tab === "mejoras" ? "active" : ""}
                  onClick={() => setTab("mejoras")}>Mejoras</button>
              </nav>
            </CharacterHeader>
            {tab === "equipo" ? (
              <PaperDoll view={state.view} onExport={() => setExporting(true)} />
            ) : (
              <UpgradesPanel slug={state.view.slug} />
            )}
            {exporting && <ExportModal view={state.view} onClose={() => setExporting(false)} />}
          </>
        )}
```

- [ ] **Step 6: `app/globals.css`: estilos (añadir al final)**

```css
/* Pestañas y mejoras */
.tabs { display: flex; justify-content: center; gap: 4px; margin-top: 16px; }
.tabs button {
  padding: 8px 22px; background: transparent; border: 0; border-bottom: 2px solid transparent; cursor: pointer;
  color: var(--text-dim); font: 400 18px var(--font-title), serif; letter-spacing: 0.04em;
}
.tabs button:hover { color: var(--cream-1); }
.tabs button.active { color: var(--cream-1); border-bottom-color: var(--accent); }
.tabs button:focus-visible { outline: 2px solid var(--cream-1); outline-offset: 2px; }
.upgrades { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.catalog-status { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; color: var(--text-dim); font-size: 14px; }
.progress { flex: 1 1 200px; height: 8px; background: rgba(0,0,0,0.45); border-radius: 4px; overflow: hidden; }
.progress div { height: 100%; background: var(--teal-light); transition: width .3s; }
.upgrades-note { color: var(--text-dim); margin: 0; }
.upgrades-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; color: var(--cream-1); }
.upgrades-filter { display: flex; gap: 6px; }
.chip.active { border-color: var(--teal-light); background: rgba(62,127,116,0.35); }
.upgrade-slot { border-top: 1px solid rgba(232,220,192,0.18); padding-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.upgrade-slot h3 { margin: 0; font-size: 18px; color: var(--cream-1); display: flex; flex-wrap: wrap; gap: 10px; align-items: baseline; }
.upgrade-equipped { font: 13px var(--font-body), sans-serif; color: var(--text-dim); }
.upgrade-card { display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; background: rgba(0,0,0,0.35); border: 1px solid var(--card-border); border-radius: 4px; min-width: 0; }
.upgrade-body { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.upgrade-body .slot-name { text-decoration: none; }
.upgrade-body .slot-name:hover { text-decoration: underline; }
.upgrade-meta { font-size: 13px; color: var(--text-dim); }
.upgrade-gain { color: #1eff00; font-weight: 600; }
.upgrade-sources { display: flex; flex-wrap: wrap; gap: 6px; font-size: 12px; }
.source { padding: 1px 8px; border-radius: 999px; background: rgba(255,255,255,0.08); color: var(--text-dim); }
.source-drop { color: #ffd100; }
.source-craft.known { color: #1eff00; }
.upgrade-none { margin: 0; color: var(--text-dim); font-size: 14px; }
.upgrade-soon { display: flex; flex-direction: column; gap: 6px; padding-left: 12px; border-left: 2px solid rgba(232,220,192,0.2); }
.upgrade-soon-level { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--cream-2); margin-bottom: 2px; }
```

- [ ] **Step 7: Suite y typecheck**

Run: `npm test && npm run typecheck`
Expected: toda la suite PASS y typecheck limpio.

- [ ] **Step 8: Commit**

```bash
git add components/UpgradesPanel.tsx components/CatalogStatus.tsx components/UpgradeCard.tsx components/CharacterHeader.tsx components/Armory.tsx app/globals.css
git commit -m "feat: pestaña Mejoras con catálogo, filtro de origen y sugerencias"
```

- [ ] **Step 9: Verificación en el navegador (la hace el controlador)**

`npx next dev -p 3001` (el 3000 lo usa Docker). Abrir `http://localhost:3001/?c=morwyn-glenwood`:
- La pestaña Equipo muestra lo de siempre.
- En Mejoras, sin catálogo, se ve "Descargar catálogo".
- La descarga muestra progreso por fases y, al terminar, la fecha y el número de objetos, y se cargan las sugerencias.
- Las sugerencias tienen sentido para Mago Escarcha (tela con Intelecto, Espíritu, Aguante y Escarcha) y muestran orígenes.
- El filtro funciona.
- A 390 px de ancho no hay scroll horizontal.
- La consola no muestra errores.
````
