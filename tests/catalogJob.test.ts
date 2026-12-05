import { describe, it, expect, vi } from "vitest";
import { createCatalogJob } from "@/lib/catalog/job";
import { createCatalogStore } from "@/lib/catalog/store";
import type { CatalogItem } from "@/lib/catalog/types";

const item: CatalogItem = {
  id: 1, name: "A", icon: null, quality: "RARE", itemLevel: 10, requiredLevel: 5, inventoryType: "HEAD",
  itemClass: 4, itemSubclass: 1, stats: {}, drop: null, randomEnchant: false, classes: null,
};

function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe("catalog job", () => {
  it("idle sin catálogo; running con progreso; idle con fecha al terminar", async () => {
    const store = createCatalogStore(":memory:");
    const d = deferred<{ items: CatalogItem[]; recipes: [] }>();
    let report!: (p: { phase: "tooltips"; done: number; total: number }) => void;
    let runs = 0;
    const job = createCatalogJob({
      store, now: () => new Date("2026-12-05T10:00:00Z"),
      run: (onProgress) => { runs++; report = onProgress; return d.promise; },
    });
    expect(job.status()).toMatchObject({ state: "idle", downloadedAt: null, itemCount: 0 });
    expect(job.start()).toMatchObject({ state: "running" });
    expect(job.start()).toMatchObject({ state: "running" });
    expect(runs).toBe(1); // no permite dos descargas a la vez
    report({ phase: "tooltips", done: 3, total: 10 });
    expect(job.status()).toMatchObject({ phase: "tooltips", done: 3, total: 10 });
    d.resolve({ items: [item], recipes: [] });
    await d.promise; await Promise.resolve(); await Promise.resolve();
    expect(job.status()).toMatchObject({ state: "idle", downloadedAt: "2026-12-05T10:00:00.000Z", itemCount: 1, error: null });
  });

  it("error: conserva el catálogo anterior", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = createCatalogStore(":memory:");
    store.replaceAll([item], [], "2026-12-01T00:00:00.000Z");
    const d = deferred<never>();
    const job = createCatalogJob({ store, run: () => d.promise });
    job.start();
    d.reject(new Error("Blizzard respondió 503"));
    await d.promise.catch(() => {}); await Promise.resolve(); await Promise.resolve();
    expect(job.status()).toMatchObject({
      state: "error", error: "Blizzard respondió 503", downloadedAt: "2026-12-01T00:00:00.000Z", itemCount: 1,
    });
    expect(warn).toHaveBeenCalledWith("[catalog] descarga fallida:", "Blizzard respondió 503");
    warn.mockRestore();
  });

  it("stores the zones returned by run", async () => {
    const store = createCatalogStore(":memory:");
    const zone = { id: 718, name: "Cuevas de los Lamentos", type: "Mazmorra", levels: "17-27", territory: "Horda", location: null };
    const d = deferred<{ items: CatalogItem[]; recipes: []; zones: typeof zone[] }>();
    const job = createCatalogJob({ store, run: () => d.promise });
    job.start();
    d.resolve({ items: [item], recipes: [], zones: [zone] });
    await d.promise; await Promise.resolve(); await Promise.resolve();
    expect(store.zones().get(zone.id)).toEqual(zone);
  });
});
