import { describe, it, expect } from "vitest";
import { SPEC_WEIGHTS, weightsFor, weightsForGroup } from "@/lib/upgrades/weights";
import { minLevelFor } from "@/lib/upgrades/proficiency";
import { scoreItem } from "@/lib/upgrades/score";

const armor = (sub: number, inv = "CHEST") => ({ inventoryType: inv, itemClass: 4, itemSubclass: sub });
const weapon = (sub: number, inv = "WEAPON") => ({ inventoryType: inv, itemClass: 2, itemSubclass: sub });

describe("weights", () => {
  it("cubre las 27 especializaciones de Forever", () => {
    expect(SPEC_WEIGHTS).toHaveLength(27);
    expect(new Set(SPEC_WEIGHTS.map((s) => s.specId)).size).toBe(27);
  });
  it("elige la spec detectada", () => {
    expect(weightsFor(8, 6)).toMatchObject({ spec: { name: "Mago Escarcha" }, detected: true });
  });
  it("usa la primera spec de la clase si no se detecta o no cuadra", () => {
    expect(weightsFor(8, null)).toMatchObject({ spec: { name: "Mago Arcano" }, detected: false });
    expect(weightsFor(8, 26)).toMatchObject({ spec: { name: "Mago Arcano" }, detected: false });
  });
  it("cazador: DPS solo en el arma a distancia", () => {
    const hunter = weightsFor(3, 50).spec;
    expect(weightsForGroup(hunter, "RANGED").dps).toBe(2);
    expect(weightsForGroup(hunter, "MAIN_HAND").dps).toBeUndefined();
  });
});

describe("minLevelFor", () => {
  it("mago: tela sí, cuero nunca", () => {
    expect(minLevelFor(8, armor(1))).toBe(1);
    expect(minLevelFor(8, armor(2))).toBeNull();
  });
  it("cazador: malla desde 40; guerrero: placas desde 40", () => {
    expect(minLevelFor(3, armor(3))).toBe(40);
    expect(minLevelFor(1, armor(3))).toBe(1);
    expect(minLevelFor(1, armor(4))).toBe(40);
    expect(minLevelFor(3, armor(4))).toBeNull();
  });
  it("capas, cuellos, anillos y misceláneos para todos", () => {
    expect(minLevelFor(8, armor(1, "CLOAK"))).toBe(1);
    expect(minLevelFor(4, armor(0, "FINGER"))).toBe(1);
  });
  it("escudos solo guerrero, paladín y chamán", () => {
    expect(minLevelFor(7, armor(6, "SHIELD"))).toBe(1);
    expect(minLevelFor(8, armor(6, "SHIELD"))).toBeNull();
  });
  it("armas según la tabla de clase", () => {
    expect(minLevelFor(4, weapon(10, "TWOHWEAPON"))).toBeNull();
    expect(minLevelFor(8, weapon(10, "TWOHWEAPON"))).toBe(1);
    expect(minLevelFor(8, weapon(19, "RANGEDRIGHT"))).toBe(1);
    expect(minLevelFor(1, weapon(19, "RANGEDRIGHT"))).toBeNull();
  });
  it("otras clases de objeto nunca", () => {
    expect(minLevelFor(1, { inventoryType: "RELIC", itemClass: 4, itemSubclass: 7 })).toBeNull();
  });
});

describe("scoreItem", () => {
  it("suma ponderada; ignora estadísticas sin peso", () => {
    const frost = weightsFor(8, 6).spec.weights;
    // int 7*1 + sta 6*0.6 + spi 4*0.5 + frost 13*0.9 = 7 + 3.6 + 2 + 11.7
    expect(scoreItem({ int: 7, sta: 6, spi: 4, frost: 13, str: 9 }, frost)).toBe(24.3);
  });
  it("una escuela sin peso no cuenta", () => {
    const fire = weightsFor(8, 8).spec.weights;
    expect(scoreItem({ frost: 13 }, fire)).toBe(0);
  });
});
