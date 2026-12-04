import { describe, it, expect, vi } from "vitest";
import fixture from "./fixtures/wowhead-273457.json";
import { parseTooltip, iconUrl, getItemTooltip } from "@/lib/wowhead/tooltip";
import { createCache } from "@/lib/cache";

describe("parseTooltip", () => {
  it("extrae icono e ilvl del fixture real", () => {
    expect(parseTooltip(fixture)).toEqual({ icon: "inv_jewelry_necklace_07", itemLevel: 22 });
  });
  it("devuelve null si no hay datos útiles", () => {
    expect(parseTooltip(null)).toBeNull();
    expect(parseTooltip({ error: "x" })).toBeNull();
    expect(parseTooltip("texto")).toBeNull();
  });
  it("rechaza iconos con caracteres raros", () => {
    expect(parseTooltip({ icon: "../evil", tooltip: "<!--ilvl-->5" })).toEqual({ icon: null, itemLevel: 5 });
  });
});

describe("iconUrl", () => {
  it("construye la URL de zamimg", () => {
    expect(iconUrl("inv_x")).toBe("https://wow.zamimg.com/images/wow/icons/large/inv_x.jpg");
  });
});

describe("getItemTooltip", () => {
  it("pide a Wowhead una vez y cachea", async () => {
    const cache = createCache(":memory:");
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(fixture), { status: 200 }));
    const a = await getItemTooltip(273457, { cache, fetchFn });
    const b = await getItemTooltip(273457, { cache, fetchFn });
    expect(a).toEqual({ icon: "inv_jewelry_necklace_07", itemLevel: 22 });
    expect(b).toEqual(a);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0][0])).toBe("https://nether.wowhead.com/forever/tooltip/item/273457");
  });
  it("devuelve null (sin lanzar ni cachear) ante error", async () => {
    const cache = createCache(":memory:");
    const fetchFn = vi.fn(async () => new Response("nope", { status: 500 }));
    expect(await getItemTooltip(1, { cache, fetchFn })).toBeNull();
    const failing = vi.fn(async () => { throw new TypeError("network"); });
    expect(await getItemTooltip(1, { cache, fetchFn: failing as unknown as typeof fetch })).toBeNull();
    expect(cache.get("wh:item:1")).toBeNull();
  });
});
