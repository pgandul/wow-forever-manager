import type { Cache } from "@/lib/cache";
import { fetchWowheadTooltip } from "@/lib/wowhead/tooltip";
import { tooltipLines, type TooltipLine } from "@/lib/wowhead/tooltipLines";

/** Bump the version when tooltipLines output changes. */
const KEY = (id: number) => `wh:tt-es:v1:${id}`;

export function isValidItemId(raw: string): number | null {
  return /^[1-9]\d{0,6}$/.test(raw) ? Number(raw) : null;
}

export async function loadItemTooltipLines(
  id: number,
  deps: { cache: Cache; fetchFn?: typeof fetch },
): Promise<TooltipLine[] | null> {
  const hit = deps.cache.get<TooltipLine[]>(KEY(id));
  if (hit) return hit;
  const json = await fetchWowheadTooltip("item", id, { locale: "es", fetchFn: deps.fetchFn });
  const html = json && typeof json === "object" ? (json as { tooltip?: unknown }).tooltip : null;
  if (typeof html !== "string") return null;
  const lines = tooltipLines(html);
  if (lines.length === 0) return null;
  deps.cache.set(KEY(id), lines, null);
  return lines;
}
