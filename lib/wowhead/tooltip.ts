import type { Cache } from "@/lib/cache";

export interface WowheadItemInfo {
  icon: string | null;
  itemLevel: number | null;
}

const ICON_RE = /^[a-z0-9_-]+$/i;
const ILVL_RE = /<!--ilvl-->(\d+)/;

export function parseTooltip(json: unknown): WowheadItemInfo | null {
  if (!json || typeof json !== "object") return null;
  const o = json as { icon?: unknown; tooltip?: unknown };
  const icon = typeof o.icon === "string" && ICON_RE.test(o.icon) ? o.icon.toLowerCase() : null;
  const match = typeof o.tooltip === "string" ? o.tooltip.match(ILVL_RE) : null;
  const itemLevel = match ? Number(match[1]) : null;
  if (icon === null && itemLevel === null) return null;
  return { icon, itemLevel };
}

export function iconUrl(icon: string): string {
  return `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`;
}

/** JSON del tooltip de Wowhead Forever, o null si falla (red, timeout o respuesta no OK). */
export async function fetchTooltipJson(id: number, fetchFn: typeof fetch = fetch): Promise<unknown | null> {
  try {
    const res = await fetchFn(`https://nether.wowhead.com/forever/tooltip/item/${id}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function getItemTooltip(
  id: number,
  deps: { cache: Cache; fetchFn?: typeof fetch },
): Promise<WowheadItemInfo | null> {
  const key = `wh:item:${id}`;
  const hit = deps.cache.get<WowheadItemInfo>(key);
  if (hit) return hit;
  const info = parseTooltip(await fetchTooltipJson(id, deps.fetchFn));
  if (info) deps.cache.set(key, info, null);
  return info;
}
