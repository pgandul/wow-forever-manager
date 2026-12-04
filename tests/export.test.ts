import { describe, it, expect } from "vitest";
import type { CharacterView, EquippedItem } from "@/lib/model";
import { toMarkdown, toJson } from "@/lib/export";

const neck: EquippedItem = {
  slot: "NECK", slotName: "Cuello", id: 273457, name: "Collera de hechicero",
  quality: "RARE", qualityName: "Raro", itemLevel: 22, iconUrl: null,
  binding: "Se liga al recogerlo", itemClass: "Armadura", itemSubclass: null, inventoryType: "Cuello",
  armor: null, weapon: null,
  stats: [
    { type: "INTELLECT", name: "intelecto", value: 2, display: "+2 intelecto", color: "#ffffff" },
    { type: "SPIRIT", name: "espíritu", value: 2, display: "+2 espíritu", color: "#ffffff" },
  ],
  spells: [], durability: null, requiredLevel: "Necesitas ser de nivel 17",
  description: null, setName: null, wowheadUrl: "https://www.wowhead.com/forever/item=273457",
};
const staff: EquippedItem = {
  ...neck, slot: "MAIN_HAND", slotName: "Mano principal", id: 6318, name: "Bastón | raro",
  itemLevel: null, stats: [], weapon: { damage: "37 - 56 Daño", speed: "Velocidad 2,90", dps: "(16,0 daño por segundo)" },
  spells: ["Equipar: algo"], wowheadUrl: "https://www.wowhead.com/forever/item=6318",
};
const view: CharacterView = {
  slug: "morwyn-glenwood", name: "Morwyn", surname: "Glenwood", level: 25,
  race: "Humano", className: "Mago", classId: 8, faction: "ALLIANCE", factionName: "Alianza",
  guild: "La Mancomunidad", renderUrl: null, avatarUrl: null, averageItemLevel: 21.4,
  items: [neck, staff],
};

describe("toMarkdown", () => {
  const md = toMarkdown(view);
  it("incluye cabecera", () => {
    expect(md.split("\n").slice(0, 2)).toEqual([
      "# Morwyn Glenwood — Nivel 25 Humano Mago",
      "Hermandad: La Mancomunidad · Facción: Alianza · ilvl medio: 21.4",
    ]);
  });
  it("incluye tabla con filas por objeto", () => {
    expect(md).toContain("| Hueco | Objeto | Calidad | ilvl | Estadísticas |");
    expect(md).toContain("| Cuello | [Collera de hechicero](https://www.wowhead.com/forever/item=273457) | Raro | 22 | +2 intelecto, +2 espíritu |");
  });
  it("escapa barras y usa — para vacíos", () => {
    expect(md).toContain("| Mano principal | [Bastón \\| raro](https://www.wowhead.com/forever/item=6318) | Raro | — | — |");
  });
  it("usa la etiqueta propia del hueco en lugar de la de Blizzard", () => {
    const shirt: EquippedItem = { ...neck, slot: "SHIRT", slotName: "Camisola", name: "Camisa vieja" };
    const md = toMarkdown({ ...view, items: [shirt] });
    expect(md).toContain("| Camisa | [Camisa vieja]");
    expect(md).not.toContain("Camisola");
    expect(JSON.parse(toJson({ ...view, items: [shirt] })).items[0].slotName).toBe("Camisa");
  });
  it("sin hermandad ni ilvl", () => {
    const md2 = toMarkdown({ ...view, guild: null, averageItemLevel: null });
    expect(md2).toContain("Hermandad: — · Facción: Alianza · ilvl medio: —");
  });
});

describe("toJson", () => {
  it("genera la estructura pedida con indentación 2", () => {
    const text = toJson(view);
    expect(text).toContain('\n  "character": {');
    const data = JSON.parse(text);
    expect(data.character).toEqual({
      name: "Morwyn", surname: "Glenwood", level: 25, race: "Humano", class: "Mago",
      faction: "Alianza", guild: "La Mancomunidad", averageItemLevel: 21.4,
    });
    expect(data.items[0]).toEqual({
      slot: "NECK", slotName: "Cuello", id: 273457, name: "Collera de hechicero", quality: "Raro",
      itemLevel: 22, stats: [{ name: "intelecto", value: 2 }, { name: "espíritu", value: 2 }],
      armor: null, weapon: null, spells: [], wowheadUrl: "https://www.wowhead.com/forever/item=273457",
    });
    expect(data.items[1].weapon).toEqual({ damage: "37 - 56 Daño", speed: "Velocidad 2,90", dps: "(16,0 daño por segundo)" });
  });
});
