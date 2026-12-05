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
    const log = vi.fn();
    const { items, recipes } = await downloadCatalog({ client, fetchTooltip, onProgress: progress, maxLevel: 3, log });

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
    expect(log).toHaveBeenCalledWith("tooltip 2141 no disponible");
  });

  it("descarta objetos de prueba: nivel requerido <= 1 con nivel de objeto alto", async () => {
    const base = (search22.results as { data: { id: number } }[]).find((r) => r.data.id === 2141)!;
    const mk = (id: number, level: number, required: number) => {
      const r = structuredClone(base) as { data: { id: number; level: number; required_level: number } };
      r.data.id = id; r.data.level = level; r.data.required_level = required;
      return r;
    };
    const page = { ...EMPTY, pageCount: 1, results: [mk(900001, 30, 1), mk(900002, 5, 1), mk(900003, 20, 1)] };
    const client = makeClient({ "/data/wow/search/item?required_level=1&is_equippable=true&orderby=id&_page=1": page });
    const { items } = await downloadCatalog({ client, fetchTooltip: async () => null, maxLevel: 1, log: vi.fn() });
    expect(items.map((i) => i.id)).toEqual([900002, 900003]);
  });

  describe("recorte de Blizzard (1000 resultados)", () => {
    const base = (search22.results as { data: { id: number } }[]).find((r) => r.data.id === 2141)!;
    const mk = (id: number, quality: string) => {
      const r = structuredClone(base) as { data: { id: number; quality: { type: string }; required_level: number; level: number } };
      r.data.id = id; r.data.quality.type = quality; r.data.required_level = 60; r.data.level = 60;
      return r;
    };
    const plain = "/data/wow/search/item?required_level=60&is_equippable=true&orderby=id&_page=1";
    const q = (quality: string, page = 1) =>
      `/data/wow/search/item?required_level=60&is_equippable=true&quality.type=${quality}&orderby=id&_page=${page}`;
    const lvl2 = "/data/wow/search/item?required_level=2&is_equippable=true&orderby=id&_page=1";
    const page = (results: unknown[], over: object = {}) => ({ ...EMPTY, pageCount: 1, results, ...over });

    it("divide por calidad cuando el nivel viene recortado y no pierde objetos", async () => {
      const client = makeClient({
        [lvl2]: EMPTY,
        [plain]: page([mk(100, "COMMON")], { resultCountCapped: true }),
        [q("COMMON")]: page([mk(100, "COMMON")]),
        [q("UNCOMMON")]: page([mk(101, "UNCOMMON")]),
        [q("RARE")]: page([mk(102, "RARE")], { pageCount: 2 }),
        [q("RARE", 2)]: page([mk(103, "RARE"), mk(102, "RARE")]),
        [q("EPIC")]: page([mk(104, "EPIC")]),
        [q("LEGENDARY")]: page([mk(105, "LEGENDARY")]),
      });
      const log = vi.fn();
      const progress = vi.fn();
      const { items } = await downloadCatalog({ client, fetchTooltip: async () => null, maxLevel: 60, log, onProgress: progress });
      expect(items.map((i) => i.id)).toEqual([100, 101, 102, 103, 104, 105]);
      for (const quality of ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"]) {
        expect(client.fetchJson).toHaveBeenCalledWith(q(quality), "static");
      }
      expect(client.fetchJson).toHaveBeenCalledWith(q("RARE", 2), "static");
      expect(client.fetchJson).not.toHaveBeenCalledWith(q("POOR"), "static");
      expect(log.mock.calls.filter(([m]) => /recortados/.test(m))).toEqual([]);
    });

    it("avisa si una calidad sigue recortada y conserva lo recibido", async () => {
      const client = makeClient({
        [lvl2]: EMPTY,
        [plain]: page([mk(100, "COMMON")], { resultCountCapped: true }),
        [q("COMMON")]: page([mk(100, "COMMON")]),
        [q("EPIC")]: page([mk(104, "EPIC")], { resultCountCapped: true }),
      });
      const log = vi.fn();
      const { items } = await downloadCatalog({ client, fetchTooltip: async () => null, maxLevel: 60, log });
      expect(items.map((i) => i.id)).toEqual([100, 104]);
      expect(log.mock.calls.filter(([m]) => /recortados/.test(m))).toEqual([
        ["nivel 60, calidad EPIC: resultados recortados por Blizzard"],
      ]);
    });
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

  it("si fetchTooltip lanza, lo registra y conserva el objeto sin estadísticas", async () => {
    const client = makeClient();
    const log = vi.fn();
    const fetchTooltip = vi.fn(async (id: number) => {
      if (id === 2141) throw new Error("red caída");
      return id === 5766 ? robeTooltip : null;
    });
    const { items } = await downloadCatalog({ client, fetchTooltip, maxLevel: 3, log });
    expect(items.map((i) => i.id)).toEqual([2141, 2446, 5766, 7958, 9769]);
    expect(items.find((i) => i.id === 2141)!.stats).toEqual({});
    expect(items.find((i) => i.id === 5766)!.stats).toMatchObject({ int: 8 });
    expect(log).toHaveBeenCalledWith("tooltip 2141: red caída");
  });

  it("deduplica recetas repetidas en varias categorías", async () => {
    const tier = { categories: [{ recipes: [{ id: 1353 }, { id: 1353 }] }, { recipes: [{ id: 1353 }] }] };
    const profWithTier = { ...profession165, skill_tiers: [{ id: 2 }] };
    const c2 = makeClient({ "/data/wow/profession/165": profWithTier, "/data/wow/profession/165/skill-tier/2": tier });
    const { recipes } = await downloadCatalog({ client: c2, fetchTooltip: async () => null, maxLevel: 3, log: vi.fn() });
    expect(recipes.map((r) => r.recipeId)).toEqual([1353]);
    expect(c2.fetchJson.mock.calls.filter(([p]) => p === "/data/wow/recipe/1353")).toHaveLength(1);
  });

  it("downloads zone tooltips for the curated dungeons; a failed zone is logged and skipped", async () => {
    const client = makeClient();
    const log = vi.fn();
    const fetchZone = vi.fn(async (id: number) =>
      id === 718 ? { name: "Cuevas de los Lamentos", tooltip: "<table><tr><td>Nivel 17-27<br>Tipo: Mazmorra</td></tr></table>" } : null,
    );
    const progress = vi.fn();
    const { zones } = await downloadCatalog({ client, fetchTooltip: async () => null, fetchZone, maxLevel: 1, log, onProgress: progress });
    expect(fetchZone).toHaveBeenCalledTimes(26);
    expect(zones).toEqual([{ id: 718, name: "Cuevas de los Lamentos", type: "Mazmorra", levels: "17-27", territory: null, location: null }]);
    expect(log).toHaveBeenCalledWith("zone 2437 unavailable");
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: "zones", total: 26 }));
  });

  it("skips the zones phase when no fetchZone is given", async () => {
    const { zones } = await downloadCatalog({ client: makeClient(), fetchTooltip: async () => null, maxLevel: 1, log: vi.fn() });
    expect(zones).toEqual([]);
  });
});
