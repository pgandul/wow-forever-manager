import { describe, it, expect, vi } from "vitest";
import profile from "./fixtures/profile.json";
import equipment from "./fixtures/equipment.json";
import specializations from "./fixtures/specializations.json";
import professions from "./fixtures/professions.json";
import { mergeBlizzardStats } from "@/lib/upgrades/equippedStats";
import { loadUpgrades, buildBossZones, CatalogMissingError, type UpgradeServiceDeps } from "@/lib/upgrades/service";
import { NotFoundError } from "@/lib/blizzard/client";
import type { RawEquipment, RawProfile } from "@/lib/model";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";
import type { ZoneInfo } from "@/lib/wowhead/zone";

const knownRecipeId = professions.primaries[0].tiers[0].known_recipes[0].id;

const hood: CatalogItem = {
  id: 999001, name: "Capucha", icon: null, quality: "RARE", itemLevel: 30, requiredLevel: 25, inventoryType: "HEAD",
  itemClass: 4, itemSubclass: 1, stats: { int: 50 }, drop: null, randomEnchant: false, classes: null,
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
      zones: () => new Map(),
    },
    equippedStats: vi.fn(async () => ({ icon: null, stats: { int: 1 }, drop: null, randomEnchant: false, classes: null })),
    ...over,
  };
}

describe("mergeBlizzardStats", () => {
  it("las estadísticas de Blizzard sustituyen a las del tooltip (sufijo aleatorio)", () => {
    expect(
      mergeBlizzardStats({}, [
        { type: { type: "INTELLECT" }, value: 4 },
        { type: { type: "STAMINA" }, value: 2 },
        { type: { type: "SPELL_POWER" }, value: 2 },
      ]),
    ).toEqual({ int: 4, sta: 2, spellPower: 2 });
    expect(mergeBlizzardStats({}, [{ type: { type: "BONUS_STAT_FROST_DAMAGE_DONE" }, value: 7 }])).toEqual({ frost: 7 });
  });
  it("conserva el tooltip e ignora tipos no mapeados", () => {
    expect(
      mergeBlizzardStats({ armor: 40, int: 1, spellPower: 9 }, [
        { type: { type: "INTELLECT" }, value: 6 },
        { type: { type: "SHADOW_RESISTANCE" }, value: 8 },
        { type: { type: "SPELL_HEALING_DONE" }, value: 18 },
      ]),
    ).toEqual({ armor: 40, int: 6, spellPower: 9 });
    expect(mergeBlizzardStats({ int: 3 }, undefined)).toEqual({ int: 3 });
  });
});

describe("loadUpgrades", () => {
  it("puntúa un objeto equipado de sufijo aleatorio con las estadísticas de Blizzard", async () => {
    const d = deps({ equippedStats: vi.fn(async () => ({ icon: null, stats: {}, drop: null, randomEnchant: true, classes: null })) });
    const view = await loadUpgrades("morwyn-glenwood", d);
    const wrist = view.slots.find((s) => s.slot === "WRIST")!;
    expect(wrist.equipped?.id).toBe(9793);
    expect(wrist.equipped!.score).toBeGreaterThan(0);
  });
  it("usa la spec activa, puntúa lo equipado y marca recetas conocidas", async () => {
    const view = await loadUpgrades("morwyn-glenwood", deps());
    expect(view.spec).toEqual({ id: 6, name: "Mago Escarcha", detected: true });
    expect(view.level).toBe((profile as unknown as RawProfile).level);
    const head = view.slots.find((s) => s.slot === "HEAD")!;
    expect(head.now[0]).toMatchObject({ id: hood.id, sources: [{ kind: "craft", profession: "Sastrería", known: true, reagents: [] }] });
  });
  it("409 lógico: sin catálogo lanza CatalogMissingError", async () => {
    const d = deps({ catalog: { info: () => null, items: () => [], recipesByItem: () => new Map(), zones: () => new Map() } });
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
    expect(head.now[0].sources).toEqual([{ kind: "craft", profession: "Sastrería", known: false, reagents: [] }]);
  });
  it("propaga NotFoundError del perfil", async () => {
    const d = deps();
    (d.api.getProfile as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new NotFoundError("x"));
    await expect(loadUpgrades("a-b", d)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("buildBossZones", () => {
  it("maps every boss of a present zone and ignores absent zones", () => {
    const wailing: ZoneInfo = { id: 718, name: "Wailing Caverns", type: "Dungeon", levels: "17-27", territory: null, location: null };
    const m = buildBossZones(new Map([[718, wailing]]));
    expect(m.get("Lord Cobrahn")).toBe(wailing);
    expect(m.get("Mutanus the Devourer")).toBe(wailing);
    expect(m.has("Ragnaros")).toBe(false);
  });
});
