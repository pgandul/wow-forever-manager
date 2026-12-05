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
