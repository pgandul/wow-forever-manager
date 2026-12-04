import type { CharacterView, EquippedItem } from "@/lib/model";
import { LEFT_SLOTS, RIGHT_SLOTS, BOTTOM_SLOTS } from "@/lib/slots";

const SLOT_LABELS = new Map<string, string>(
  [...LEFT_SLOTS, ...RIGHT_SLOTS, ...BOTTOM_SLOTS].map((s) => [s.type, s.label]),
);

function slotLabel(it: EquippedItem): string {
  return SLOT_LABELS.get(it.slot) ?? it.slotName;
}

const DASH = "—";

function cell(s: string): string {
  return s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function toMarkdown(view: CharacterView): string {
  const lines = [
    `# ${view.name} ${view.surname} — Nivel ${view.level} ${view.race} ${view.className}`,
    `Hermandad: ${view.guild ?? DASH} · Facción: ${view.factionName || DASH} · ilvl medio: ${view.averageItemLevel ?? DASH}`,
    "",
    "| Hueco | Objeto | Calidad | ilvl | Estadísticas |",
    "|---|---|---|---|---|",
  ];
  for (const it of view.items) {
    const stats = it.stats.length ? it.stats.map((s) => s.display).join(", ") : DASH;
    lines.push(
      `| ${cell(slotLabel(it))} | [${cell(it.name)}](${it.wowheadUrl}) | ${cell(it.qualityName)} | ${it.itemLevel ?? DASH} | ${cell(stats)} |`,
    );
  }
  return lines.join("\n") + "\n";
}

export function toJson(view: CharacterView): string {
  const data = {
    character: {
      name: view.name,
      surname: view.surname,
      level: view.level,
      race: view.race,
      class: view.className,
      faction: view.factionName,
      guild: view.guild,
      averageItemLevel: view.averageItemLevel,
    },
    items: view.items.map((it) => ({
      slot: it.slot,
      slotName: slotLabel(it),
      id: it.id,
      name: it.name,
      quality: it.qualityName,
      itemLevel: it.itemLevel,
      stats: it.stats.map((s) => ({ name: s.name, value: s.value })),
      armor: it.armor,
      weapon: it.weapon,
      spells: it.spells,
      wowheadUrl: it.wowheadUrl,
    })),
  };
  return JSON.stringify(data, null, 2);
}
