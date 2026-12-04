import { describe, it, expect } from "vitest";
import { normalizeNamePart, toSlug, isValidSlug } from "@/lib/slug";
import { SLOT_ORDER, LEFT_SLOTS, RIGHT_SLOTS, BOTTOM_SLOTS } from "@/lib/slots";

describe("slug", () => {
  it("normaliza espacios y mayúsculas", () => {
    expect(normalizeNamePart("  Morwyn ")).toBe("morwyn");
  });
  it("acepta letras con acento", () => {
    expect(normalizeNamePart("Ñandúé")).toBe("ñandúé");
  });
  it("rechaza dígitos, espacios internos y longitudes inválidas", () => {
    expect(normalizeNamePart("Mo rwyn")).toBeNull();
    expect(normalizeNamePart("abc1")).toBeNull();
    expect(normalizeNamePart("a")).toBeNull();
    expect(normalizeNamePart("abcdefghijklm")).toBeNull();
  });
  it("construye el slug", () => {
    expect(toSlug("Morwyn", "Glenwood")).toBe("morwyn-glenwood");
    expect(toSlug("Morwyn", "")).toBeNull();
  });
  it("valida slugs", () => {
    expect(isValidSlug("morwyn-glenwood")).toBe(true);
    expect(isValidSlug("morwyn")).toBe(false);
    expect(isValidSlug("Morwyn-Glenwood")).toBe(false);
    expect(isValidSlug("a-b-c")).toBe(false);
  });
});

describe("slots", () => {
  it("tiene 8 + 8 + 3 huecos y SLOT_ORDER los concatena", () => {
    expect(LEFT_SLOTS).toHaveLength(8);
    expect(RIGHT_SLOTS).toHaveLength(8);
    expect(BOTTOM_SLOTS).toHaveLength(3);
    expect(SLOT_ORDER[0]).toBe("HEAD");
    expect(SLOT_ORDER.at(-1)).toBe("RANGED");
    expect(SLOT_ORDER).toHaveLength(19);
  });
});
