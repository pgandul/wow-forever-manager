import { iconUrl, type WowheadItemInfo } from "@/lib/wowhead/tooltip";
import { SLOT_ORDER } from "@/lib/slots";

export type Quality = "POOR" | "COMMON" | "UNCOMMON" | "RARE" | "EPIC" | "LEGENDARY" | "ARTIFACT" | "HEIRLOOM";

export interface ItemStat { type: string; name: string; value: number; display: string; color: string }

export interface EquippedItem {
  slot: string;
  slotName: string;
  id: number;
  name: string;
  quality: Quality | string;
  qualityName: string;
  itemLevel: number | null;
  iconUrl: string | null;
  binding: string | null;
  itemClass: string | null;
  itemSubclass: string | null;
  inventoryType: string | null;
  armor: string | null;
  weapon: { damage: string; speed: string; dps: string } | null;
  stats: ItemStat[];
  spells: string[];
  durability: string | null;
  requiredLevel: string | null;
  description: string | null;
  setName: string | null;
  wowheadUrl: string;
}

export interface CharacterView {
  slug: string;
  name: string;
  surname: string;
  level: number;
  race: string;
  className: string;
  classId: number;
  faction: string;
  factionName: string;
  guild: string | null;
  renderUrl: string | null;
  avatarUrl: string | null;
  averageItemLevel: number | null;
  items: EquippedItem[];
}

interface Named { type?: string; name?: string }
interface RawColor { r: number; g: number; b: number }

export interface RawProfile {
  name: string;
  surname: string;
  level: number;
  race?: { name?: string };
  character_class?: { id?: number; name?: string };
  faction?: Named;
  guild?: { name?: string };
}

export interface RawItem {
  item: { id: number };
  slot: Named;
  quality?: Named;
  name?: string;
  binding?: Named;
  item_class?: Named;
  item_subclass?: Named;
  is_subclass_hidden?: boolean;
  inventory_type?: Named;
  armor?: { display?: { display_string?: string } };
  weapon?: {
    damage?: { display_string?: string };
    attack_speed?: { display_string?: string };
    dps?: { display_string?: string };
  };
  stats?: { type?: Named; value?: number; display?: { display_string?: string; color?: RawColor } }[];
  spells?: { description?: string }[];
  durability?: { display_string?: string };
  requirements?: { level?: { display_string?: string } };
  description?: string;
  set?: { item_set?: { name?: string } };
}

export interface RawEquipment { equipped_items?: RawItem[] }
export interface RawMedia { assets?: { key: string; value: string }[] }

const EXCLUDED_FROM_AVG = new Set(["SHIRT", "TABARD"]);

function hex(c?: RawColor): string {
  if (!c) return "#ffffff";
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

function slug(name: string, surname: string): string {
  return `${name}-${surname}`.toLowerCase();
}

function mapItem(raw: RawItem, tip: WowheadItemInfo | null | undefined): EquippedItem {
  const id = raw.item.id;
  const w = raw.weapon;
  return {
    slot: raw.slot.type ?? "UNKNOWN",
    slotName: raw.slot.name ?? "",
    id,
    name: raw.name ?? `Objeto ${id}`,
    quality: raw.quality?.type ?? "COMMON",
    qualityName: raw.quality?.name ?? "",
    itemLevel: tip?.itemLevel ?? null,
    iconUrl: tip?.icon ? iconUrl(tip.icon) : null,
    binding: raw.binding?.name ?? null,
    itemClass: raw.item_class?.name ?? null,
    itemSubclass: raw.is_subclass_hidden ? null : raw.item_subclass?.name ?? null,
    inventoryType: raw.inventory_type?.name ?? null,
    armor: raw.armor?.display?.display_string ?? null,
    weapon: w
      ? {
          damage: w.damage?.display_string ?? "",
          speed: w.attack_speed?.display_string ?? "",
          dps: w.dps?.display_string ?? "",
        }
      : null,
    stats: (raw.stats ?? []).map((s) => ({
      type: s.type?.type ?? "",
      name: s.type?.name ?? "",
      value: s.value ?? 0,
      display: s.display?.display_string ?? `+${s.value ?? 0} ${s.type?.name ?? ""}`,
      color: hex(s.display?.color),
    })),
    spells: (raw.spells ?? []).map((s) => s.description ?? "").filter(Boolean),
    durability: raw.durability?.display_string ?? null,
    requiredLevel: raw.requirements?.level?.display_string ?? null,
    description: raw.description ?? null,
    setName: raw.set?.item_set?.name ?? null,
    wowheadUrl: `https://www.wowhead.com/forever/item=${id}`,
  };
}

function slotIndex(slot: string): number {
  const i = SLOT_ORDER.indexOf(slot);
  return i === -1 ? SLOT_ORDER.length : i;
}

export function buildCharacterView(
  profile: RawProfile,
  equipment: RawEquipment,
  media: RawMedia | null,
  tooltips: Map<number, WowheadItemInfo | null>,
): CharacterView {
  const items = (equipment.equipped_items ?? [])
    .map((raw) => mapItem(raw, tooltips.get(raw.item.id)))
    .sort((a, b) => slotIndex(a.slot) - slotIndex(b.slot));

  const levels = items
    .filter((i) => !EXCLUDED_FROM_AVG.has(i.slot) && i.itemLevel !== null)
    .map((i) => i.itemLevel as number);
  const averageItemLevel = levels.length
    ? Math.round((levels.reduce((a, b) => a + b, 0) / levels.length) * 10) / 10
    : null;

  const asset = (key: string) => media?.assets?.find((a) => a.key === key)?.value ?? null;

  return {
    slug: slug(profile.name, profile.surname),
    name: profile.name,
    surname: profile.surname,
    level: profile.level,
    race: profile.race?.name ?? "",
    className: profile.character_class?.name ?? "",
    classId: profile.character_class?.id ?? 0,
    faction: profile.faction?.type ?? "",
    factionName: profile.faction?.name ?? "",
    guild: profile.guild?.name ?? null,
    renderUrl: asset("main-raw"),
    avatarUrl: asset("avatar"),
    averageItemLevel,
    items,
  };
}
