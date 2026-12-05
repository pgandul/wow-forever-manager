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
