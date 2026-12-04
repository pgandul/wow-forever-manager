import { describe, it, expect } from "vitest";
import profile from "./fixtures/profile.json";
import equipment from "./fixtures/equipment.json";
import media from "./fixtures/media.json";
import { buildCharacterView, type RawProfile, type RawEquipment, type RawMedia } from "@/lib/model";
import type { WowheadItemInfo } from "@/lib/wowhead/tooltip";

const P = profile as unknown as RawProfile;
const E = equipment as unknown as RawEquipment;
const M = media as unknown as RawMedia;

function tooltipsAll(level: number, overrides: Record<number, WowheadItemInfo | null> = {}) {
  const map = new Map<number, WowheadItemInfo | null>();
  for (const it of E.equipped_items!) map.set(it.item.id, { icon: `icon_${it.item.id}`, itemLevel: level });
  for (const [id, v] of Object.entries(overrides)) map.set(Number(id), v);
  return map;
}

describe("buildCharacterView", () => {
  const view = buildCharacterView(P, E, M, tooltipsAll(20, { 273457: { icon: "inv_jewelry_necklace_07", itemLevel: 22 }, 6096: { icon: "inv_shirt", itemLevel: 1 } }));

  it("mapea el personaje", () => {
    expect(view).toMatchObject({
      slug: "morwyn-glenwood", name: "Morwyn", surname: "Glenwood", level: 25,
      race: "Humano", className: "Mago", classId: 8, faction: "ALLIANCE", factionName: "Alianza",
      guild: "La Mancomunidad",
      renderUrl: "https://render.worldofwarcraft.com/forever-eu/character/113/41178481-main-raw.png",
      avatarUrl: "https://render.worldofwarcraft.com/forever-eu/character/113/41178481-avatar.jpg",
    });
  });

  it("calcula el ilvl medio excluyendo camisa", () => {
    // 13 objetos sin camisa: 12 × 20 + 22 = 262 → 20.15 → 20.2
    expect(view.averageItemLevel).toBe(20.2);
  });

  it("ordena los objetos por hueco", () => {
    expect(view.items.map((i) => i.slot)).toEqual([
      "NECK", "SHOULDER", "BACK", "CHEST", "SHIRT", "WRIST",
      "HANDS", "WAIST", "LEGS", "FEET", "FINGER_1", "FINGER_2",
      "MAIN_HAND", "RANGED",
    ]);
  });

  it("mapea un objeto con armadura y estadísticas", () => {
    const chest = view.items.find((i) => i.slot === "CHEST")!;
    expect(chest).toMatchObject({
      id: 6324, name: "Togas de Arugal", quality: "RARE", qualityName: "Raro", slotName: "Pecho",
      itemLevel: 20, iconUrl: "https://wow.zamimg.com/images/wow/icons/large/icon_6324.jpg",
      binding: "Se liga al recogerlo", itemClass: "Armadura", itemSubclass: "Tela", inventoryType: "Pecho",
      armor: "46 armadura", weapon: null, durability: "Durabilidad 78 / 80",
      requiredLevel: "Necesitas ser de nivel 23", description: null, setName: null,
      wowheadUrl: "https://www.wowhead.com/forever/item=6324",
    });
    expect(chest.stats[0]).toEqual({ type: "STAMINA", name: "aguante", value: 5, display: "+5 aguante", color: "#ffffff" });
    expect(chest.stats[1].color).toBe("#00ff00");
  });

  it("oculta la subclase cuando is_subclass_hidden", () => {
    expect(view.items.find((i) => i.slot === "NECK")!.itemSubclass).toBeNull();
  });

  it("mapea armas y efectos", () => {
    const mh = view.items.find((i) => i.slot === "MAIN_HAND")!;
    expect(mh.weapon).toEqual({ damage: "37 - 56 Daño", speed: "Velocidad 2,90", dps: "(16,0 daño por segundo)" });
    const ranged = view.items.find((i) => i.slot === "RANGED")!;
    expect(ranged.spells).toEqual(["Equipar: Aumenta un 25% tu velocidad de cocina."]);
  });

  it("tolera tooltips ausentes y media nula", () => {
    const v = buildCharacterView(P, E, null, new Map());
    expect(v.renderUrl).toBeNull();
    expect(v.avatarUrl).toBeNull();
    expect(v.averageItemLevel).toBeNull();
    expect(v.items[0].iconUrl).toBeNull();
    expect(v.items[0].itemLevel).toBeNull();
  });

  it("tolera perfil sin hermandad y objeto mínimo", () => {
    const p = { ...P, guild: undefined } as unknown as RawProfile;
    const e = { equipped_items: [{ item: { id: 1 }, slot: { type: "HEAD", name: "Cabeza" }, quality: { type: "COMMON", name: "Común" }, name: "Gorro" }] } as unknown as RawEquipment;
    const v = buildCharacterView(p, e, null, new Map());
    expect(v.guild).toBeNull();
    expect(v.items[0]).toMatchObject({ name: "Gorro", stats: [], spells: [], armor: null, weapon: null, binding: null, durability: null });
  });
});
