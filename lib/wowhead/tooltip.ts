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

/** Wowhead Forever tooltip JSON ("item" or "zone"), or null on any failure. `locale: "es"` → Spanish text. */
export async function fetchWowheadTooltip(
  kind: "item" | "zone",
  id: number,
  opts: { locale?: "es"; fetchFn?: typeof fetch } = {},
): Promise<unknown | null> {
  const fetchFn = opts.fetchFn ?? fetch;
  const qs = opts.locale === "es" ? "?locale=6" : "";
  try {
    const res = await fetchFn(`https://nether.wowhead.com/forever/tooltip/${kind}/${id}${qs}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchTooltipJson(id: number, fetchFn: typeof fetch = fetch): Promise<unknown | null> {
  return fetchWowheadTooltip("item", id, { fetchFn });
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
