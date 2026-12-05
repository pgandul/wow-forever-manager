import { describe, it, expect } from "vitest";
import { FUNNY_NAMES, pickFunnyName } from "@/lib/funnyNames";

describe("FUNNY_NAMES", () => {
  it("tiene 48 parejas", () => {
    expect(FUNNY_NAMES).toHaveLength(48);
  });

  it("cada parte son solo letras sin tildes, de 2 a 12", () => {
    for (const { name, surname } of FUNNY_NAMES) {
      expect(name).toMatch(/^[A-Za-z]{2,12}$/);
      expect(surname).toMatch(/^[A-Za-z]{2,12}$/);
    }
  });

  it("no tiene parejas repetidas", () => {
    const keys = FUNNY_NAMES.map((n) => `${n.name} ${n.surname}`.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("pickFunnyName", () => {
  it("usa el generador para elegir la pareja", () => {
    expect(pickFunnyName(() => 0)).toEqual(FUNNY_NAMES[0]);
    expect(pickFunnyName(() => 0.999)).toEqual(FUNNY_NAMES[FUNNY_NAMES.length - 1]);
  });

  it("devuelve una pareja de la lista con Math.random", () => {
    expect(FUNNY_NAMES).toContainEqual(pickFunnyName());
  });
});
