import { describe, it, expect } from "vitest";
import { tooltipLines } from "@/lib/wowhead/tooltipLines";
import grasp from "./fixtures/tooltips-es/6460.json";
import benediction from "./fixtures/tooltips-es/289296.json";
import dagger from "./fixtures/tooltips-es/3108.json";
import branch from "./fixtures/tooltips-es/9769.json";

describe("tooltipLines", () => {
  it("converts a drop item (quality name, two-column row, coins, drop lines)", () => {
    expect(tooltipLines(grasp.tooltip)).toEqual([
      { left: "Garra de Cobrahn", tone: "q3" },
      { left: "Nivel de objeto 22", tone: "normal" },
      { left: "Se liga al recogerlo", tone: "normal" },
      { left: "Cintura", right: "Malla", tone: "normal" },
      { left: "107 armadura", tone: "normal" },
      { left: "+7 fuerza", tone: "normal" },
      { left: "+3 agilidad", tone: "normal" },
      { left: "Durabilidad 35 / 35", tone: "normal" },
      { left: "Necesitas ser de nivel 17", tone: "normal" },
      { left: "Precio de venta: 6p 77c", tone: "dim" },
      { left: "Botín de: Lord Cobrahn", tone: "gold" },
      { left: "Probabilidad de Botín: 30.43%", tone: "gold" },
    ]);
  });

  it("handles weapon rows, class restriction and green equip/use lines", () => {
    const lines = tooltipLines(benediction.tooltip);
    expect(lines).toContainEqual({ left: "72 - 108 Daño", right: "Velocidad 3.00", tone: "normal" });
    expect(lines).toContainEqual({ left: "+12 resistencia a Sombras", tone: "normal" });
    expect(lines).toContainEqual({ left: "Clases: Sacerdote", tone: "normal" });
    expect(lines).toContainEqual({ left: "Uso: Invoca a Anatema. (1 Min Reutilización)", tone: "green" });
    expect(lines.filter((l) => l.tone === "green" && l.left.startsWith("Equipar:"))).toHaveLength(2);
  });

  it("thrown weapon without sell-price ambiguity", () => {
    const lines = tooltipLines(dagger.tooltip);
    expect(lines[0]).toEqual({ left: "Daga arrojadiza pesada", tone: "q1" });
    expect(lines).toContainEqual({ left: "Precio de venta: 15p 18c", tone: "dim" });
  });

  it("green-quality name is a quality tone; empty right column is omitted; entities decoded", () => {
    const lines = tooltipLines(branch.tooltip);
    expect(lines[0]).toEqual({ left: "Rama de tejido verde", tone: "q2" });
    expect(lines).toContainEqual({ left: "Sostener con la mano izquierda", tone: "normal" });
    expect(lines).toContainEqual({ left: "<Encantamiento aleatorio>", tone: "green" });
  });

  it("never returns markup", () => {
    const tag = /<\/?(b|span|a|br|div|table|tr|td|th)\b/i;
    for (const f of [grasp, benediction, dagger, branch]) {
      for (const l of tooltipLines(f.tooltip)) {
        expect(l.left).not.toMatch(tag);
        expect(l.right ?? "").not.toMatch(tag);
      }
    }
  });
});
