import { cached, type Cache } from "@/lib/cache";
import type { BlizzardClient } from "@/lib/blizzard/client";
import type { RawEquipment, RawMedia, RawProfile } from "@/lib/model";

const TTL = 600;

export interface CharacterApi {
  getProfile(slug: string): Promise<RawProfile>;
  getEquipment(slug: string): Promise<RawEquipment>;
  getMedia(slug: string): Promise<RawMedia | null>;
}

export function createCharacterApi(client: BlizzardClient, cache: Cache): CharacterApi {
  const base = (slug: string) => `/profile/wow/character/${encodeURIComponent(slug)}`;
  return {
    getProfile: (slug) => cached(cache, `bz:profile:${slug}`, TTL, () => client.fetchJson<RawProfile>(base(slug), "profile")),
    getEquipment: (slug) =>
      cached(cache, `bz:equipment:${slug}`, TTL, () => client.fetchJson<RawEquipment>(`${base(slug)}/equipment`, "profile")),
    getMedia: async (slug) => {
      try {
        return await cached(cache, `bz:media:${slug}`, TTL, () =>
          client.fetchJson<RawMedia>(`${base(slug)}/character-media`, "profile"),
        );
      } catch {
        return null;
      }
    },
  };
}
