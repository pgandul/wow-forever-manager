import { describe, it, expect } from "vitest";
import { computeUpgrades, type EngineInput, type EquippedForEngine } from "@/lib/upgrades/engine";
import type { CatalogItem } from "@/lib/catalog/types";
import type { ZoneInfo } from "@/lib/wowhead/zone";
import type { SpecWeights } from "@/lib/upgrades/weights";

const SPEC: SpecWeights = { specId: 6, classId: 8, name: "Test", weights: { int: 1 } };

let nextId = 1000;
function item(p: Partial<CatalogItem> & { int?: number }): CatalogItem {
  const { int, ...rest } = p;
  return {
    id: nextId++, name: "x", icon: null, quality: "UNCOMMON", itemLevel: 20, requiredLevel: 20,
    inventoryType: "HEAD", itemClass: 4, itemSubclass: 1, stats: { int: int ?? 0 }, drop: null, randomEnchant: false, classes: null,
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
      recipes: new Map([[crafted.id, [{ profession: "Sastrería", known: true, reagents: [{ name: "Hilo", quantity: 2 }] }]]]),
    });
    expect(slot(res, "HEAD").now[0].sources).toEqual([{ kind: "drop", npc: "Lord Cobrahn", chance: 30.43, zone: null }]);
    expect(slot(res, "HANDS").now[0].sources).toEqual([
      { kind: "craft", profession: "Sastrería", known: true, reagents: [{ name: "Hilo", quantity: 2 }] },
    ]);
    expect(slot(res, "FEET").now[0].sources).toEqual([{ kind: "other" }]);
    expect(slot(res, "FEET").now[0].wowheadUrl).toBe(`https://www.wowhead.com/forever/item=${other.id}`);
  });

  it("drop source carries the zone of the boss when bossZones has it", () => {
    const wailing: ZoneInfo = { id: 718, name: "Wailing Caverns", type: "Dungeon", levels: "17-27", territory: null, location: null };
    const dropped = item({ int: 11, requiredLevel: 10, drop: { npc: "Lord Cobrahn", chance: 30.43 } });
    const res = run({ catalog: [dropped], bossZones: new Map([["Lord Cobrahn", wailing]]) });
    expect(slot(res, "HEAD").now[0].sources).toEqual([{ kind: "drop", npc: "Lord Cobrahn", chance: 30.43, zone: wailing }]);
  });

  it("nivel 60: sin próximos", () => {
    const s = slot(run({ level: 60, catalog: [item({ int: 5, requiredLevel: 60 })] }), "HEAD");
    expect(s.soon).toEqual([]);
    expect(s.now[0]).toMatchObject({ duration: 1, untilLevel: 60 });
  });

  const eqOf = (slotName: string, it: CatalogItem, inventoryType = slotName): EquippedForEngine =>
    ({ slot: slotName, id: it.id, name: `eq-${slotName}`, inventoryType, stats: it.stats });

  it("no sugiere objetos ya equipados (anillos)", () => {
    const a = item({ int: 20, requiredLevel: 10, inventoryType: "FINGER", itemSubclass: 0 });
    const b = item({ int: 5, requiredLevel: 10, inventoryType: "FINGER", itemSubclass: 0 });
    const c = item({ int: 8, requiredLevel: 10, inventoryType: "FINGER", itemSubclass: 0 });
    const s = slot(run({ equipped: [eqOf("FINGER_1", a), eqOf("FINGER_2", b)], catalog: [a, c] }), "FINGER");
    expect(s.now.map((x) => x.id)).toEqual([c.id]);
    expect(s.now[0].gain).toBe(3);
  });

  it("dual wield: las dagas equipadas no se sugieren y una mejor sí, también en OFF_HAND", () => {
    const dg = (n: number) => item({ int: n, requiredLevel: 10, inventoryType: "WEAPON", itemClass: 2, itemSubclass: 15 });
    const d1 = dg(8), d2 = dg(10), d3 = dg(11);
    const res = run({
      classId: 4,
      equipped: [eqOf("MAIN_HAND", d1, "WEAPON"), eqOf("OFF_HAND", d2, "WEAPON")],
      catalog: [d1, d2, d3],
    });
    expect(slot(res, "MAIN_HAND").now.map((x) => x.id)).toEqual([d3.id]);
    expect(slot(res, "OFF_HAND").now.map((x) => x.id)).toEqual([d3.id]);
  });

  it("desempate: duración, luego ganancia desc, luego id asc", () => {
    const a = item({ int: 10, requiredLevel: 10 });
    const b = item({ int: 10.5, requiredLevel: 10 });
    const c = item({ int: 10, requiredLevel: 10 });
    const s = slot(run({ catalog: [c, b, a] }), "HEAD");
    expect(s.now.map((x) => x.id)).toEqual([b.id, a.id, c.id]);
  });

  it("competencia nivel 40: cazador nivel 36 ve la malla en próximos con requiredLevel 40", () => {
    const hunter: SpecWeights = { specId: 1, classId: 3, name: "H", weights: { agi: 1 } };
    const mail = item({ stats: { agi: 10 }, requiredLevel: 30, itemSubclass: 3 });
    const s = slot(run({ level: 36, classId: 3, spec: hunter, catalog: [mail] }), "HEAD");
    expect(s.now).toEqual([]);
    expect(s.soon).toHaveLength(1);
    expect(s.soon[0]).toMatchObject({ id: mail.id, requiredLevel: 40 });
  });

  it("excluye objetos restringidos a otra clase", () => {
    const priest = item({ int: 50, requiredLevel: 10, classes: [5] });
    const open = item({ int: 10, requiredLevel: 10 });
    const mage = slot(run({ classId: 8, catalog: [priest, open] }), "HEAD");
    expect(mage.now.map((x) => x.id)).toEqual([open.id]);
    const pr = slot(run({ classId: 5, catalog: [priest, open] }), "HEAD");
    expect(pr.now.map((x) => x.id)).toContain(priest.id);
  });

  it("un anillo vacío: equipped null y la ganancia es la puntuación", () => {
    const a = item({ int: 20, inventoryType: "FINGER", itemSubclass: 0 });
    const c = item({ int: 8, requiredLevel: 10, inventoryType: "FINGER", itemSubclass: 0 });
    const s = slot(run({ equipped: [eqOf("FINGER_1", a)], catalog: [c] }), "FINGER");
    expect(s.equipped).toBeNull();
    expect(s.now[0]).toMatchObject({ id: c.id, score: 8, gain: 8 });
  });
});
