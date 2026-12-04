import { describe, it, expect, vi } from "vitest";
import profile from "./fixtures/profile.json";
import equipment from "./fixtures/equipment.json";
import media from "./fixtures/media.json";
import { loadCharacterView } from "@/lib/characterService";
import { NotFoundError } from "@/lib/blizzard/client";
import type { RawEquipment, RawMedia, RawProfile } from "@/lib/model";

function makeApi() {
  return {
    getProfile: vi.fn(async () => profile as unknown as RawProfile),
    getEquipment: vi.fn(async () => equipment as unknown as RawEquipment),
    getMedia: vi.fn(async () => media as unknown as RawMedia),
  };
}

describe("loadCharacterView", () => {
  it("combina Blizzard y Wowhead pidiendo cada objeto una vez", async () => {
    const api = makeApi();
    const tooltip = vi.fn(async (id: number) => ({ icon: `i${id}`, itemLevel: 20 }));
    const view = await loadCharacterView("morwyn-glenwood", { api, tooltip });
    expect(view.name).toBe("Morwyn");
    expect(view.items).toHaveLength(14);
    expect(view.averageItemLevel).toBe(20);
    expect(tooltip).toHaveBeenCalledTimes(14);
  });
  it("propaga NotFoundError del perfil", async () => {
    const api = makeApi();
    api.getProfile.mockRejectedValueOnce(new NotFoundError("x"));
    await expect(loadCharacterView("a-b", { api, tooltip: async () => null })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("un tooltip que lanza no rompe la vista", async () => {
    const api = makeApi();
    const view = await loadCharacterView("morwyn-glenwood", { api, tooltip: async () => { throw new Error("boom"); } });
    expect(view.items[0].itemLevel).toBeNull();
  });
});
