import { describe, it, expect, vi } from "vitest";
import { createBlizzardClient, NotFoundError, UpstreamError, type BlizzardClient } from "@/lib/blizzard/client";
import { createCharacterApi } from "@/lib/blizzard/character";
import { createCache } from "@/lib/cache";

const cfg = { clientId: "id", clientSecret: "secret", region: "eu" as const, locale: "es_ES" };
const tokenRes = () => new Response(JSON.stringify({ access_token: "TOK", expires_in: 86399 }), { status: 200 });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("createBlizzardClient", () => {
  it("obtiene token y llama con namespace y locale", async () => {
    const fetchFn = vi.fn(async (url: string | URL) => (String(url).includes("oauth") ? tokenRes() : json({ ok: 1 })));
    const c = createBlizzardClient(cfg, fetchFn as unknown as typeof fetch);
    expect(await c.fetchJson("/profile/wow/character/morwyn-glenwood", "profile")).toEqual({ ok: 1 });
    const [tokenUrl, tokenInit] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(tokenUrl).toBe("https://oauth.battle.net/token");
    expect((tokenInit.headers as Record<string, string>).Authorization).toBe(`Basic ${btoa("id:secret")}`);
    const [apiUrl, apiInit] = fetchFn.mock.calls[1] as unknown as [URL, RequestInit];
    expect(String(apiUrl)).toBe("https://eu.api.blizzard.com/profile/wow/character/morwyn-glenwood?namespace=profile-forever-eu&locale=es_ES");
    expect((apiInit.headers as Record<string, string>).Authorization).toBe("Bearer TOK");
  });

  it("reutiliza el token", async () => {
    const fetchFn = vi.fn(async (url: string | URL) => (String(url).includes("oauth") ? tokenRes() : json({})));
    const c = createBlizzardClient(cfg, fetchFn as unknown as typeof fetch);
    await c.fetchJson("/a", "static");
    await c.fetchJson("/b", "static");
    expect(fetchFn.mock.calls.filter((call) => String(call[0]).includes("oauth"))).toHaveLength(1);
  });

  it("renueva el token tras un 401 y reintenta una vez", async () => {
    let apiCalls = 0;
    const fetchFn = vi.fn(async (url: string | URL) => {
      if (String(url).includes("oauth")) return tokenRes();
      apiCalls++;
      return apiCalls === 1 ? json({}, 401) : json({ ok: 2 });
    });
    const c = createBlizzardClient(cfg, fetchFn as unknown as typeof fetch);
    expect(await c.fetchJson("/a", "profile")).toEqual({ ok: 2 });
    expect(fetchFn.mock.calls.filter((call) => String(call[0]).includes("oauth"))).toHaveLength(2);
  });

  it("traduce 404 y 5xx a errores tipados", async () => {
    const f404 = vi.fn(async (url: string | URL) => (String(url).includes("oauth") ? tokenRes() : json({}, 404)));
    await expect(createBlizzardClient(cfg, f404 as unknown as typeof fetch).fetchJson("/x", "profile")).rejects.toBeInstanceOf(NotFoundError);
    const f503 = vi.fn(async (url: string | URL) => (String(url).includes("oauth") ? tokenRes() : json({}, 503)));
    await expect(createBlizzardClient(cfg, f503 as unknown as typeof fetch).fetchJson("/x", "profile")).rejects.toBeInstanceOf(UpstreamError);
  });

  it("traduce errores de red a UpstreamError", async () => {
    const fail = vi.fn(async () => { throw new TypeError("fetch failed"); });
    await expect(createBlizzardClient(cfg, fail as unknown as typeof fetch).fetchJson("/x", "profile")).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe("createCharacterApi", () => {
  it("cachea perfil y codifica el slug", async () => {
    const client = { fetchJson: vi.fn(async () => ({ name: "Morwyn" })) };
    const api = createCharacterApi(client as unknown as BlizzardClient, createCache(":memory:"));
    await api.getProfile("morwyn-glenwood");
    await api.getProfile("morwyn-glenwood");
    expect(client.fetchJson).toHaveBeenCalledTimes(1);
    expect(client.fetchJson).toHaveBeenCalledWith("/profile/wow/character/morwyn-glenwood", "profile");
    await api.getEquipment("ñandú-pérez");
    expect(client.fetchJson).toHaveBeenLastCalledWith("/profile/wow/character/%C3%B1and%C3%BA-p%C3%A9rez/equipment", "profile");
  });
  it("getMedia devuelve null ante 404 o fallo", async () => {
    const client = { fetchJson: vi.fn(async () => { throw new NotFoundError("x"); }) };
    const api = createCharacterApi(client, createCache(":memory:"));
    expect(await api.getMedia("a-b")).toBeNull();
    client.fetchJson.mockImplementationOnce(async () => { throw new UpstreamError("x", 503); });
    expect(await api.getMedia("c-d")).toBeNull();
  });
});
