import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";
import type { ZoneInfo } from "@/lib/wowhead/zone";

export interface CatalogInfo { downloadedAt: string; itemCount: number }
export interface CatalogStore {
  info(): CatalogInfo | null;
  items(): CatalogItem[];
  recipesByItem(): Map<number, RecipeRow[]>;
  zones(): Map<number, ZoneInfo>;
  replaceAll(items: CatalogItem[], recipes: RecipeRow[], downloadedAt: string, zones?: ZoneInfo[]): void;
}

interface ItemRow {
  id: number; name_es: string; item_level: number; required_level: number; inventory_type: string;
  item_class: number; item_subclass: number; quality: string; icon: string | null; stats_json: string;
  drop_npc: string | null; drop_chance: number | null; random_enchant: number; classes_json: string | null;
}
interface RecipeDbRow { recipe_id: number; profession_id: number; profession_name: string; item_id: number; reagents_json: string }

export function createCatalogStore(file: string): CatalogStore {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  const cols = db.prepare("PRAGMA table_info(items)").all() as { name: string }[];
  if (cols.length > 0 && !cols.some((c) => c.name === "classes_json")) {
    // Esquema antiguo: el catálogo se puede volver a descargar
    db.exec("DROP TABLE IF EXISTS items; DROP TABLE IF EXISTS recipes; DROP TABLE IF EXISTS meta; DROP TABLE IF EXISTS zones;");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY, name_es TEXT NOT NULL, item_level INTEGER NOT NULL, required_level INTEGER NOT NULL,
      inventory_type TEXT NOT NULL, item_class INTEGER NOT NULL, item_subclass INTEGER NOT NULL, quality TEXT NOT NULL,
      icon TEXT, stats_json TEXT NOT NULL, drop_npc TEXT, drop_chance REAL, random_enchant INTEGER NOT NULL, classes_json TEXT);
    CREATE TABLE IF NOT EXISTS recipes (
      recipe_id INTEGER PRIMARY KEY, profession_id INTEGER NOT NULL, profession_name TEXT NOT NULL,
      item_id INTEGER NOT NULL, reagents_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS zones (id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT, levels TEXT, territory TEXT, location TEXT);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  const insItem = db.prepare(`INSERT INTO items VALUES (@id, @name_es, @item_level, @required_level, @inventory_type,
    @item_class, @item_subclass, @quality, @icon, @stats_json, @drop_npc, @drop_chance, @random_enchant, @classes_json)`);
  const insRecipe = db.prepare("INSERT INTO recipes VALUES (@recipe_id, @profession_id, @profession_name, @item_id, @reagents_json)");
  const insZone = db.prepare("INSERT INTO zones VALUES (@id, @name, @type, @levels, @territory, @location)");
  const setMeta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");

  const replace = db.transaction((items: CatalogItem[], recipes: RecipeRow[], downloadedAt: string, zones: ZoneInfo[]) => {
    db.exec("DELETE FROM items; DELETE FROM recipes; DELETE FROM zones;");
    for (const z of zones) insZone.run(z);
    for (const i of items) {
      insItem.run({
        id: i.id, name_es: i.name, item_level: i.itemLevel, required_level: i.requiredLevel, inventory_type: i.inventoryType,
        item_class: i.itemClass, item_subclass: i.itemSubclass, quality: i.quality, icon: i.icon,
        stats_json: JSON.stringify(i.stats), drop_npc: i.drop?.npc ?? null, drop_chance: i.drop?.chance ?? null,
        random_enchant: i.randomEnchant ? 1 : 0, classes_json: i.classes ? JSON.stringify(i.classes) : null,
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
        stats: JSON.parse(r.stats_json), drop: r.drop_npc !== null ? { npc: r.drop_npc, chance: r.drop_chance } : null,
        randomEnchant: r.random_enchant === 1, classes: r.classes_json ? JSON.parse(r.classes_json) : null,
      }));
    },
    recipesByItem() {
      const map = new Map<number, RecipeRow[]>();
      for (const r of db.prepare("SELECT * FROM recipes ORDER BY recipe_id").all() as RecipeDbRow[]) {
        const row: RecipeRow = {
          recipeId: r.recipe_id, professionId: r.profession_id, professionName: r.profession_name,
          itemId: r.item_id, reagents: JSON.parse(r.reagents_json),
        };
        const list = map.get(r.item_id);
        if (list) list.push(row);
        else map.set(r.item_id, [row]);
      }
      return map;
    },
    zones() {
      return new Map((db.prepare("SELECT * FROM zones").all() as ZoneInfo[]).map((z) => [z.id, z]));
    },
    replaceAll: (items, recipes, downloadedAt, zones = []) => replace(items, recipes, downloadedAt, zones),
  };
}
