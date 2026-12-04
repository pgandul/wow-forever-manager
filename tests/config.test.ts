import { describe, it, expect } from "vitest";
import { loadConfig } from "@/lib/config";

describe("loadConfig", () => {
  it("aplica valores por defecto", () => {
    const c = loadConfig({ BLIZZARD_CLIENT_ID: "id", BLIZZARD_CLIENT_SECRET: "secret" });
    expect(c).toEqual({ clientId: "id", clientSecret: "secret", region: "eu", locale: "es_ES", dataDir: "./data" });
  });
  it("respeta región y locale", () => {
    const c = loadConfig({ BLIZZARD_CLIENT_ID: "id", BLIZZARD_CLIENT_SECRET: "s", BLIZZARD_REGION: "US", BLIZZARD_LOCALE: "en_US", DATA_DIR: "/d" });
    expect(c.region).toBe("us");
    expect(c.locale).toBe("en_US");
    expect(c.dataDir).toBe("/d");
  });
  it("lanza si faltan credenciales", () => {
    expect(() => loadConfig({})).toThrow(/BLIZZARD_CLIENT_ID/);
  });
  it("lanza con región inválida", () => {
    expect(() => loadConfig({ BLIZZARD_CLIENT_ID: "a", BLIZZARD_CLIENT_SECRET: "b", BLIZZARD_REGION: "xx" })).toThrow(/BLIZZARD_REGION/);
  });
});
