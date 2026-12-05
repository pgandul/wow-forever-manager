import { STAT_KEYS, type ItemStats } from "@/lib/catalog/types";

export function scoreItem(stats: ItemStats, weights: ItemStats): number {
  let total = 0;
  for (const key of STAT_KEYS) total += (stats[key] ?? 0) * (weights[key] ?? 0);
  return Math.round(total * 100) / 100;
}
