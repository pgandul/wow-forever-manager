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
