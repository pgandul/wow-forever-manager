import { describe, it, expect } from "vitest";
import { parseZoneTooltip } from "@/lib/wowhead/zone";
import wailing from "./fixtures/wowhead/zone-718-es.json";

const tt = (body: string) => ({ name: "X", tooltip: `<table><tr><td><b>X</b></td></tr></table><table><tr><td>${body}</td></tr></table>` });

describe("parseZoneTooltip", () => {
  it("parses a dungeon", () => {
    expect(parseZoneTooltip(718, wailing)).toEqual({
      id: 718, name: "Cuevas de los Lamentos", type: "Mazmorra", levels: "17-27", territory: "Horda", location: "Los Baldíos",
    });
  });
  it("raid without location and zone without level", () => {
    expect(parseZoneTooltip(3456, tt("Nivel 60<br>Tipo: Banda<br>Territorio: En disputa"))).toMatchObject({
      levels: "60", type: "Banda", territory: "En disputa", location: null,
    });
    expect(parseZoneTooltip(2159, tt("Tipo: Zona<br>Territorio: En disputa<br>Lugar: Marjal Revolcafango"))).toMatchObject({
      levels: null, type: "Zona", location: "Marjal Revolcafango",
    });
  });
  it("null for invalid input", () => {
    expect(parseZoneTooltip(1, null)).toBeNull();
    expect(parseZoneTooltip(1, { tooltip: "x" })).toBeNull();
  });
});
