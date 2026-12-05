import { describe, it, expect } from "vitest";
import { DUNGEONS } from "@/lib/dungeons/dungeons";

const EXPECTED_IDS = [2437, 718, 1581, 209, 719, 717, 721, 491, 796, 722, 1337, 1176, 2100, 1477, 1584, 1583, 2557, 2057, 2017, 2717, 2159, 2677, 1977, 3429, 3428, 3456];

describe("DUNGEONS", () => {
  it("has the 26 verified zone ids, without duplicates", () => {
    expect(DUNGEONS.map((d) => d.zoneId)).toEqual(EXPECTED_IDS);
  });
  it("has no boss listed twice", () => {
    const all = DUNGEONS.flatMap((d) => d.bosses);
    expect(new Set(all).size).toBe(all.length);
  });
  it("knows Lord Cobrahn is in Wailing Caverns", () => {
    expect(DUNGEONS.find((d) => d.bosses.includes("Lord Cobrahn"))?.zoneId).toBe(718);
  });
});
