import type { CharacterApi } from "@/lib/blizzard/character";
import { buildCharacterView, type CharacterView } from "@/lib/model";
import type { WowheadItemInfo } from "@/lib/wowhead/tooltip";

export interface CharacterServiceDeps {
  api: CharacterApi;
  tooltip: (id: number) => Promise<WowheadItemInfo | null>;
}

export async function loadCharacterView(slug: string, deps: CharacterServiceDeps): Promise<CharacterView> {
  const [profile, equipment, media] = await Promise.all([
    deps.api.getProfile(slug),
    deps.api.getEquipment(slug),
    deps.api.getMedia(slug),
  ]);
  const ids = [...new Set((equipment.equipped_items ?? []).map((i) => i.item.id))];
  const entries = await Promise.all(
    ids.map(async (id) => [id, await deps.tooltip(id).catch(() => null)] as const),
  );
  return buildCharacterView(profile, equipment, media, new Map(entries));
}
