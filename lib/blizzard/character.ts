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

export interface RawSpecializations {
  specialization_groups?: { is_active?: boolean; specializations?: { specialization?: { id?: number; name?: string } }[] }[];
}
export interface RawProfessions {
  primaries?: { tiers?: { known_recipes?: { id: number }[] }[] }[];
  secondaries?: { tiers?: { known_recipes?: { id: number }[] }[] }[];
}
export interface ProfileExtrasApi {
  getSpecializations(slug: string): Promise<RawSpecializations>;
  getProfessions(slug: string): Promise<RawProfessions>;
}

export function createProfileExtrasApi(client: BlizzardClient, cache: Cache): ProfileExtrasApi {
  const base = (slug: string) => `/profile/wow/character/${encodeURIComponent(slug)}`;
  return {
    getSpecializations: (slug) =>
      cached(cache, `bz:specs:${slug}`, TTL, () => client.fetchJson<RawSpecializations>(`${base(slug)}/specializations`, "profile")),
    getProfessions: (slug) =>
      cached(cache, `bz:profs:${slug}`, TTL, () => client.fetchJson<RawProfessions>(`${base(slug)}/professions`, "profile")),
  };
}
