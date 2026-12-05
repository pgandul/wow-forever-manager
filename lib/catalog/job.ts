import type { CatalogStore } from "@/lib/catalog/store";
import type { CatalogItem, RecipeRow } from "@/lib/catalog/types";
import type { ZoneInfo } from "@/lib/wowhead/zone";
import type { Phase, Progress } from "@/lib/catalog/download";

export interface JobStatus {
  state: "idle" | "running" | "error"; phase: Phase | null; done: number; total: number;
  error: string | null; downloadedAt: string | null; itemCount: number;
}
export interface CatalogJob { status(): JobStatus; start(): JobStatus }

export function createCatalogJob(deps: {
  store: CatalogStore;
  run: (onProgress: (p: Progress) => void) => Promise<{ items: CatalogItem[]; recipes: RecipeRow[]; zones?: ZoneInfo[] }>;
  now?: () => Date;
}): CatalogJob {
  const now = deps.now ?? (() => new Date());
  let state: JobStatus["state"] = "idle";
  let progress: Progress | null = null;
  let error: string | null = null;

  const status = (): JobStatus => {
    const info = deps.store.info();
    return {
      state, phase: progress?.phase ?? null, done: progress?.done ?? 0, total: progress?.total ?? 0, error,
      downloadedAt: info?.downloadedAt ?? null, itemCount: info?.itemCount ?? 0,
    };
  };

  return {
    status,
    start() {
      if (state === "running") return status();
      state = "running";
      progress = null;
      error = null;
      deps.run((p) => { progress = p; })
        .then(({ items, recipes, zones }) => {
          deps.store.replaceAll(items, recipes, now().toISOString(), zones ?? []);
          state = "idle";
          progress = null;
        })
        .catch((err: unknown) => {
          state = "error";
          error = err instanceof Error ? err.message : String(err);
          console.warn("[catalog] descarga fallida:", error);
        });
      return status();
    },
  };
}
