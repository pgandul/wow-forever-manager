import type { DropInfo, ItemStats, StatKey } from "@/lib/catalog/types";

export interface ParsedTooltip {
  icon: string | null;
  stats: ItemStats;
  drop: DropInfo | null;
  randomEnchant: boolean;
  classes: number[] | null;
}

const ICON_RE = /^[a-z0-9_-]+$/i;
const ATTR: Record<string, StatKey> = { Strength: "str", Agility: "agi", Stamina: "sta", Intellect: "int", Spirit: "spi" };
const SCHOOL: Record<string, StatKey> = {
  Arcane: "arcane", Fire: "fire", Frost: "frost", Nature: "nature", Shadow: "shadow", Holy: "holy",
};

const CLASS_IDS: Record<string, number> = {
  Warrior: 1, Paladin: 2, Hunter: 3, Rogue: 4, Priest: 5, Shaman: 7, Mage: 8, Warlock: 9, Druid: 11,
};
const CLASS_NAMES = Object.keys(CLASS_IDS).join("|");
const CLASSES_RE = new RegExp(`Classes: ((?:${CLASS_NAMES})(?:, (?:${CLASS_NAMES}))*)`);

/** Texto plano del HTML del tooltip: una línea por <br> o celda, sin etiquetas ni comentarios. */
export function tooltipText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/(td|th|tr|div|table)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function add(stats: ItemStats, key: StatKey, value: number) {
  stats[key] = Math.round(((stats[key] ?? 0) + value) * 100) / 100;
}

type Rule = [RegExp, (m: RegExpMatchArray, s: ItemStats) => void];
const RULES: Rule[] = [
  [/^\+(\d+) (Strength|Agility|Stamina|Intellect|Spirit)$/, (m, s) => add(s, ATTR[m[2]], +m[1])],
  [/^\+?(\d+) Armor$/, (m, s) => add(s, "armor", +m[1])],
  [/^\((\d+(?:\.\d+)?) damage per second\)$/, (m, s) => add(s, "dps", +m[1])],
  [/^(\d+) Block$/, (m, s) => add(s, "block", +m[1])],
  [/^Equip: Increases damage and healing done by magical spells and effects by up to (\d+)/, (m, s) => add(s, "spellPower", +m[1])],
  [
    /^Equip: Increases healing done by up to (\d+) and damage done by up to (\d+) for all magical spells and effects/,
    (m, s) => { add(s, "healing", +m[1] - +m[2]); add(s, "spellPower", +m[2]); },
  ],
  [/^Equip: Increases damage done by (Arcane|Fire|Frost|Nature|Shadow|Holy) spells and effects by up to (\d+)/, (m, s) => add(s, SCHOOL[m[1]], +m[2])],
  [/^Equip: Increases healing done by spells and effects by up to (\d+)/, (m, s) => add(s, "healing", +m[1])],
  [/^Equip: \+(\d+) Attack Power/, (m, s) => add(s, "ap", +m[1])],
  [/^Equip: Improves your chance to hit with spells by (\d+)%/, (m, s) => add(s, "spellHit", +m[1])],
  [/^Equip: Improves your chance to get a critical strike with spells by (\d+)%/, (m, s) => add(s, "spellCrit", +m[1])],
  [/^Equip: Improves your chance to hit by (\d+)%/, (m, s) => add(s, "hit", +m[1])],
  [/^Equip: Improves your chance to get a critical strike by (\d+)%/, (m, s) => add(s, "crit", +m[1])],
  [/^Equip: Restores (\d+) mana per 5 sec/, (m, s) => add(s, "mp5", +m[1])],
  [/^Equip: Increased Defense \+(\d+)/, (m, s) => add(s, "defense", +m[1])],
];

export function parseItemStats(json: unknown): ParsedTooltip | null {
  if (!json || typeof json !== "object") return null;
  const o = json as { icon?: unknown; tooltip?: unknown };
  if (typeof o.tooltip !== "string") return null;
  const text = tooltipText(o.tooltip);
  const stats: ItemStats = {};
  for (const line of text.split("\n")) {
    for (const [re, apply] of RULES) {
      const m = line.match(re);
      if (m) { apply(m, stats); break; }
    }
  }
  const npc = text.match(/^Dropped by: (.+)$/m);
  const chance = text.match(/^Drop Chance: (\d+(?:\.\d+)?)%$/m);
  const cls = text.match(CLASSES_RE);
  return {
    icon: typeof o.icon === "string" && ICON_RE.test(o.icon) ? o.icon.toLowerCase() : null,
    stats,
    drop: npc ? { npc: npc[1], chance: chance ? Number(chance[1]) : null } : null,
    randomEnchant: text.includes("<Random enchantment>"),
    classes: cls ? cls[1].split(", ").map((n) => CLASS_IDS[n]) : null,
  };
}
