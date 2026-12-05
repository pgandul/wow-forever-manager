export interface ZoneInfo {
  id: number; name: string; type: string | null; levels: string | null; territory: string | null; location: string | null;
}

/** Parses a Spanish Wowhead zone tooltip ("Nivel 17-27", "Tipo: …", "Territorio: …", "Lugar: …"). */
export function parseZoneTooltip(id: number, json: unknown): ZoneInfo | null {
  if (!json || typeof json !== "object") return null;
  const o = json as { name?: unknown; tooltip?: unknown };
  if (typeof o.name !== "string" || typeof o.tooltip !== "string") return null;
  const text = o.tooltip.replace(/<br\s*\/?>|<\/(td|th|tr|table)>/gi, "\n").replace(/<[^>]*>/g, "");
  const field = (label: string) => text.match(new RegExp(`^\\s*${label}:\\s*(.+?)\\s*$`, "m"))?.[1] ?? null;
  return {
    id,
    name: o.name,
    type: field("Tipo"),
    levels: text.match(/^\s*Nivel\s+(\d+(?:-\d+)?)\s*$/m)?.[1] ?? null,
    territory: field("Territorio"),
    location: field("Lugar"),
  };
}
