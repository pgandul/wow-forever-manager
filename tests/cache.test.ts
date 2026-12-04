import { describe, it, expect, vi } from "vitest";
import { createCache, cached } from "@/lib/cache";

describe("cache", () => {
  it("guarda y lee valores", () => {
    const c = createCache(":memory:");
    c.set("a", { x: 1 }, 60);
    expect(c.get("a")).toEqual({ x: 1 });
    expect(c.get("nope")).toBeNull();
  });
  it("expira según TTL", () => {
    let t = 1_000_000;
    const c = createCache(":memory:", () => t);
    c.set("a", 1, 10);
    t += 9_999;
    expect(c.get("a")).toBe(1);
    t += 2;
    expect(c.get("a")).toBeNull();
  });
  it("ttl null no caduca", () => {
    let t = 0;
    const c = createCache(":memory:", () => t);
    c.set("a", "v", null);
    t = 10 ** 12;
    expect(c.get("a")).toBe("v");
  });
  it("cached() solo llama a fn una vez", async () => {
    const c = createCache(":memory:");
    const fn = vi.fn(async () => 42);
    expect(await cached(c, "k", 60, fn)).toBe(42);
    expect(await cached(c, "k", 60, fn)).toBe(42);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
