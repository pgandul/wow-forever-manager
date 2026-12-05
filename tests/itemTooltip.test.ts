import { describe, it, expect, vi } from "vitest";
import { createCache } from "@/lib/cache";
import { isValidItemId, loadItemTooltipLines } from "@/lib/wowhead/itemTooltip";
import grasp from "./fixtures/tooltips-es/6460.json";

const ok = (body: unknown) => ({ ok: true, json: async () => body }) as Response;

describe("isValidItemId", () => {
  it("accepts 1-7 digit positive integers only", () => {
    expect(isValidItemId("6460")).toBe(6460);
    expect(isValidItemId("0")).toBeNull();
    expect(isValidItemId("12345678")).toBeNull();
    expect(isValidItemId("12a")).toBeNull();
    expect(isValidItemId("-5")).toBeNull();
  });
});

describe("loadItemTooltipLines", () => {
  it("fetches the Spanish tooltip, converts it and caches it", async () => {
    const cache = createCache(":memory:");
    const fetchFn = vi.fn(async () => ok(grasp)) as unknown as typeof fetch;
    const lines = await loadItemTooltipLines(6460, { cache, fetchFn });
    expect(lines?.[0]).toEqual({ left: "Garra de Cobrahn", tone: "q3" });
    expect((fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(
      "https://nether.wowhead.com/forever/tooltip/item/6460?locale=6",
    );
    await loadItemTooltipLines(6460, { cache, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("returns null (and caches nothing) when Wowhead fails or has no tooltip", async () => {
    const cache = createCache(":memory:");
    const failing = vi.fn(async () => ({ ok: false }) as Response) as unknown as typeof fetch;
    expect(await loadItemTooltipLines(1, { cache, fetchFn: failing })).toBeNull();
    const empty = vi.fn(async () => ok({ name: "x" })) as unknown as typeof fetch;
    expect(await loadItemTooltipLines(1, { cache, fetchFn: empty })).toBeNull();
    expect(cache.get("wh:tt-es:v1:1")).toBeNull();
  });
});
