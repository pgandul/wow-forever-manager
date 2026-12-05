import { describe, it, expect } from "vitest";
import { parseItemStats, tooltipText } from "@/lib/catalog/tooltipStats";
import cobrahn from "./fixtures/tooltips/6460.json";
import wizardRobe from "./fixtures/tooltips/5766.json";
import acolyte from "./fixtures/tooltips/250521.json";
import silkyGown from "./fixtures/tooltips/253963.json";
import greenweave from "./fixtures/tooltips/9769.json";
import throwingDagger from "./fixtures/tooltips/3108.json";
import kiteShield from "./fixtures/tooltips/2446.json";
import herbalist from "./fixtures/tooltips/7349.json";
import benediction from "./fixtures/tooltips/289296.json";
import cuirboulli from "./fixtures/tooltips/2141.json";

describe("tooltipText", () => {
  it("quita etiquetas, une líneas y decodifica entidades", () => {
    expect(tooltipText("<b>A</b><br>+5 <span>Stamina</span><br/>&lt;Random enchantment&gt;")).toBe(
      "A\n+5 Stamina\n<Random enchantment>",
    );
  });
});

describe("parseItemStats", () => {
  it("restricción de clase: sacerdote para Benediction, null si no hay", () => {
    expect(parseItemStats(benediction)?.classes).toEqual([5]);
    expect(parseItemStats(cobrahn)?.classes).toBeNull();
  });
  it("atributos, armadura y botín", () => {
    expect(parseItemStats(cobrahn)).toEqual({
      icon: "inv_belt_03",
      stats: { armor: 107, str: 7, agi: 3 },
      drop: { npc: "Lord Cobrahn", chance: 30.43 },
      randomEnchant: false,
      classes: null,
    });
  });
  it("poder de hechizos genérico", () => {
    expect(parseItemStats(wizardRobe)?.stats).toEqual({ armor: 41, int: 8, spellPower: 5 });
  });
  it("sanación y daño separados", () => {
    expect(parseItemStats(acolyte)?.stats).toEqual({ armor: 208, sta: 6, int: 7, healing: 15, spellPower: 7 });
  });
  it("daño de escuela", () => {
    expect(parseItemStats(silkyGown)?.stats).toEqual({ armor: 45, sta: 6, int: 7, spi: 4, frost: 13 });
  });
  it("encantamiento aleatorio sin estadísticas fijas", () => {
    expect(parseItemStats(greenweave)).toMatchObject({ stats: {}, randomEnchant: true, drop: null });
  });
  it("DPS de arma", () => {
    expect(parseItemStats(throwingDagger)?.stats).toEqual({ dps: 11.67 });
  });
  it("escudo con bloqueo", () => {
    expect(parseItemStats(kiteShield)?.stats).toEqual({ armor: 491, block: 9 });
  });
  it("ignora líneas no reconocidas", () => {
    expect(parseItemStats(herbalist)?.stats).toEqual({ armor: 55 });
  });
  it("sin botín si el tooltip no lo dice", () => {
    expect(parseItemStats(cuirboulli)).toMatchObject({ stats: { armor: 84 }, drop: null });
  });
  it("null si no es un tooltip", () => {
    expect(parseItemStats(null)).toBeNull();
    expect(parseItemStats({ foo: 1 })).toBeNull();
  });
});
