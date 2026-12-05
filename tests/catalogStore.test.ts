import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCatalogStore } from "@/lib/catalog/store";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";

const item = (id: number): CatalogItem => ({
  id, name: `Item ${id}`, icon: "inv_x", quality: "RARE", itemLevel: 27, requiredLevel: 22, inventoryType: "CHEST",
  itemClass: 4, itemSubclass: 1, stats: { int: 7, frost: 13 }, drop: id === 1 ? { npc: "Boss", chance: 12.5 } : null,
  randomEnchant: id === 2, classes: id === 3 ? [5] : null,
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
  it("guarda y devuelve las clases permitidas", () => {
    const s = createCatalogStore(":memory:");
    s.replaceAll([item(3), item(4)], [], "2026-12-05T10:00:00.000Z");
    const [a, b] = s.items();
    expect(a.classes).toEqual([5]);
    expect(b.classes).toBeNull();
  });
  it("migra un esquema antiguo sin classes_json vaciando el catálogo", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-"));
    const file = path.join(dir, "c.db");
    try {
      const old = new Database(file);
      old.exec(`CREATE TABLE items (id INTEGER PRIMARY KEY, name_es TEXT NOT NULL, item_level INTEGER NOT NULL,
        required_level INTEGER NOT NULL, inventory_type TEXT NOT NULL, item_class INTEGER NOT NULL, item_subclass INTEGER NOT NULL,
        quality TEXT NOT NULL, icon TEXT, stats_json TEXT NOT NULL, drop_npc TEXT, drop_chance REAL, random_enchant INTEGER NOT NULL);
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO meta VALUES ('downloaded_at', 'x');
        INSERT INTO items VALUES (1, 'a', 1, 1, 'HEAD', 4, 1, 'RARE', NULL, '{}', NULL, NULL, 0);`);
      old.close();
      const s = createCatalogStore(file);
      expect(s.info()).toBeNull();
      expect(s.items()).toEqual([]);
      s.replaceAll([item(3)], [], "2026-12-05T10:00:00.000Z");
      expect(s.items()[0].classes).toEqual([5]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("stores and returns zones; replaceAll without zones clears them", () => {
    const s = createCatalogStore(":memory:");
    const zone = { id: 718, name: "Cuevas de los Lamentos", type: "Mazmorra", levels: "17-27", territory: "Horda", location: "Los Baldíos" };
    s.replaceAll([item(1)], [], "2026-12-05T10:00:00.000Z", [zone]);
    expect(s.zones().get(718)).toEqual(zone);
    s.replaceAll([item(1)], [], "2026-12-06T10:00:00.000Z");
    expect(s.zones().size).toBe(0);
  });
});
