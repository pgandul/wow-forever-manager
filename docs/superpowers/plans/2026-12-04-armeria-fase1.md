# WoW Forever Armería — Fase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aplicación Next.js en Docker que muestra un personaje de WoW: Forever al estilo de la Armería (render + equipo con tooltips) y exporta el equipo a Markdown/JSON.

**Architecture:** Next.js 15 (App Router) con una ruta de API interna `/api/character/[slug]` que combina la API de Blizzard (perfil, equipo, render) con los tooltips de Wowhead (ilvl, icono), cacheados en SQLite. La UI es un componente cliente que consume esa ruta. La lógica de mapeo y exportación es pura y está testeada con fixtures reales.

**Tech Stack:** Next.js 15, React 19, TypeScript, better-sqlite3, Vitest, Docker (node:22-alpine).

**Spec:** `docs/superpowers/specs/2026-12-04-armeria-fase1-design.md`

## Global Constraints

- Región por defecto `eu`, locale `es_ES`, namespaces `profile-forever-{region}` / `static-forever-{region}`.
- Slug de personaje: `{nombre}-{apellido}` en minúsculas; cada parte cumple `^\p{L}{2,12}$` (flag `u`).
- Secretos solo en el servidor (`.env`, excluido de git). El navegador nunca llama a Blizzard.
- Caché: perfil/equipo/media 600 s; tooltips de Wowhead sin caducidad (solo éxitos).
- Tooltip Wowhead: `https://nether.wowhead.com/forever/tooltip/item/{id}`; ilvl de `<!--ilvl-->N`; icono `https://wow.zamimg.com/images/wow/icons/large/{icon}.jpg`.
- Enlace Wowhead por objeto: `https://www.wowhead.com/forever/item={id}`.
- ilvl medio: media de ilvl conocidos excluyendo `SHIRT` y `TABARD`, redondeado a 1 decimal; `null` si no hay ninguno.
- Recientes: `localStorage` clave `wowf.recent`, máx. 3, sin duplicados, más reciente primero, todo en try/catch.
- URL del personaje cargado: `/?c={slug}`.
- Colores de calidad: POOR `#9d9d9d`, COMMON `#ffffff`, UNCOMMON `#1eff00`, RARE `#0070dd`, EPIC `#a335ee`, LEGENDARY `#ff8000`, ARTIFACT `#e6cc80`, HEIRLOOM `#00ccff`.
- Estética: fondo `#0b0b0f`, dorado `#f8b700` (botones) y `#c9a45c` (bordes/títulos), Cinzel (títulos) + Open Sans (texto). Solo tema oscuro.
- Todo el texto visible de la UI en español.

## File Structure

```
package.json, tsconfig.json, next.config.ts, vitest.config.ts, next-env.d.ts
.env.example, .env (no versionado), .dockerignore, Dockerfile, docker-compose.yml, README.md
lib/config.ts                 — variables de entorno validadas
lib/cache.ts                  — caché SQLite con TTL + helper cached()
lib/slug.ts                   — normalización/validación de nombre, apellido y slug
lib/slots.ts                  — orden y nombres de huecos del paper doll
lib/model.ts                  — tipos del dominio + buildCharacterView() puro
lib/export.ts                 — toMarkdown() / toJson() puros
lib/recent.ts                 — lógica pura de "recientes" + acceso seguro a storage
lib/classColors.ts            — colores de clase por classId
lib/wowhead/tooltip.ts        — parseTooltip() puro + getItemTooltip()
lib/blizzard/client.ts        — OAuth + fetchJson + errores tipados
lib/blizzard/character.ts     — getProfile/getEquipment/getMedia cacheados
lib/characterService.ts       — loadCharacterView(): orquesta Blizzard + Wowhead
lib/server.ts                 — singleton de servicios (solo servidor)
app/api/character/[slug]/route.ts — GET → CharacterView | error JSON
app/layout.tsx, app/page.tsx, app/globals.css
components/Armory.tsx, SearchForm.tsx, RecentChips.tsx, CharacterHeader.tsx,
components/PaperDoll.tsx, ItemSlot.tsx, ItemTooltip.tsx, ExportModal.tsx
public/silhouette.svg
tests/fixtures/{profile,equipment,media,wowhead-273457}.json (ya existen)
tests/*.test.ts
```

---

### Task 1: Scaffold del proyecto, config y caché

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `next-env.d.ts`, `.env.example`, `.env`, `lib/config.ts`, `lib/cache.ts`
- Test: `tests/config.test.ts`, `tests/cache.test.ts`

**Interfaces:**
- Produces:
  - `interface AppConfig { clientId: string; clientSecret: string; region: "eu"|"us"|"kr"|"tw"; locale: string; dataDir: string }`
  - `loadConfig(env?: Record<string, string | undefined>): AppConfig` (lanza `Error` si faltan credenciales o región inválida)
  - `interface Cache { get<T>(key: string): T | null; set(key: string, value: unknown, ttlSeconds: number | null): void }`
  - `createCache(file: string, now?: () => number): Cache`
  - `cached<T>(cache: Cache, key: string, ttlSeconds: number | null, fn: () => Promise<T>): Promise<T>`

- [ ] **Step 1: Crear package.json e instalar dependencias**

```json
{
  "name": "wow-forever-armeria",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  }
}
```

Run:
```bash
npm install next@15 react@19 react-dom@19 better-sqlite3
npm install -D typescript @types/node @types/react @types/react-dom @types/better-sqlite3 vitest
```
Expected: instala sin errores y crea `package-lock.json`.

- [ ] **Step 2: Ficheros de configuración**

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "es2022"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

`next.config.ts`:
```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
```

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
```

`next-env.d.ts`:
```ts
/// <reference types="next" />
/// <reference types="next/image-types/global" />
```

`.env.example`:
```
BLIZZARD_CLIENT_ID=
BLIZZARD_CLIENT_SECRET=
BLIZZARD_REGION=eu
BLIZZARD_LOCALE=es_ES
DATA_DIR=./data
```

`.env`: igual que `.env.example` pero con `BLIZZARD_CLIENT_ID` y `BLIZZARD_CLIENT_SECRET` reales del usuario (pedírselos al coordinador; ya están en `.gitignore`).

- [ ] **Step 3: Tests de config y caché (fallan)**

`tests/config.test.ts`:
```ts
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
```

`tests/cache.test.ts`:
```ts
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
```

Run: `npx vitest run tests/config.test.ts tests/cache.test.ts`
Expected: FAIL (módulos no existen).

- [ ] **Step 4: Implementar `lib/config.ts`**

```ts
export type Region = "eu" | "us" | "kr" | "tw";

export interface AppConfig {
  clientId: string;
  clientSecret: string;
  region: Region;
  locale: string;
  dataDir: string;
}

const REGIONS: Region[] = ["eu", "us", "kr", "tw"];

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const clientId = env.BLIZZARD_CLIENT_ID?.trim();
  const clientSecret = env.BLIZZARD_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Faltan BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET en el entorno (.env)");
  }
  const region = (env.BLIZZARD_REGION?.trim() || "eu").toLowerCase() as Region;
  if (!REGIONS.includes(region)) {
    throw new Error(`BLIZZARD_REGION inválida: ${region} (usa eu, us, kr o tw)`);
  }
  return {
    clientId,
    clientSecret,
    region,
    locale: env.BLIZZARD_LOCALE?.trim() || "es_ES",
    dataDir: env.DATA_DIR?.trim() || "./data",
  };
}
```

- [ ] **Step 5: Implementar `lib/cache.ts`**

```ts
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export interface Cache {
  get<T>(key: string): T | null;
  set(key: string, value: unknown, ttlSeconds: number | null): void;
}

export function createCache(file: string, now: () => number = Date.now): Cache {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.exec("CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER)");
  const getStmt = db.prepare("SELECT value, expires_at FROM cache WHERE key = ?");
  const setStmt = db.prepare(
    "INSERT INTO cache (key, value, expires_at) VALUES (?, ?, ?) " +
      "ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at",
  );
  const delStmt = db.prepare("DELETE FROM cache WHERE key = ?");

  return {
    get<T>(key: string): T | null {
      const row = getStmt.get(key) as { value: string; expires_at: number | null } | undefined;
      if (!row) return null;
      if (row.expires_at !== null && row.expires_at <= now()) {
        delStmt.run(key);
        return null;
      }
      return JSON.parse(row.value) as T;
    },
    set(key, value, ttlSeconds) {
      setStmt.run(key, JSON.stringify(value), ttlSeconds === null ? null : now() + ttlSeconds * 1000);
    },
  };
}

export async function cached<T>(cache: Cache, key: string, ttlSeconds: number | null, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== null) return hit;
  const value = await fn();
  cache.set(key, value, ttlSeconds);
  return value;
}
```

- [ ] **Step 6: Verificar**

Run: `npx vitest run tests/config.test.ts tests/cache.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json tsconfig.json next.config.ts vitest.config.ts next-env.d.ts .env.example lib/config.ts lib/cache.ts tests/config.test.ts tests/cache.test.ts tests/fixtures
git commit -m "chore: scaffold Next.js + config y caché SQLite"
```

---

### Task 2: Slug y huecos del paper doll

**Files:**
- Create: `lib/slug.ts`, `lib/slots.ts`
- Test: `tests/slug.test.ts`

**Interfaces:**
- Produces:
  - `normalizeNamePart(s: string): string | null`
  - `toSlug(name: string, surname: string): string | null`
  - `isValidSlug(slug: string): boolean`
  - `interface SlotDef { type: string; label: string }`
  - `LEFT_SLOTS: SlotDef[]`, `RIGHT_SLOTS: SlotDef[]`, `BOTTOM_SLOTS: SlotDef[]`, `SLOT_ORDER: string[]` (concatenación de los tres en ese orden)

- [ ] **Step 1: Test (falla)**

`tests/slug.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { normalizeNamePart, toSlug, isValidSlug } from "@/lib/slug";
import { SLOT_ORDER, LEFT_SLOTS, RIGHT_SLOTS, BOTTOM_SLOTS } from "@/lib/slots";

describe("slug", () => {
  it("normaliza espacios y mayúsculas", () => {
    expect(normalizeNamePart("  Morwyn ")).toBe("morwyn");
  });
  it("acepta letras con acento", () => {
    expect(normalizeNamePart("Ñandúé")).toBe("ñandúé");
  });
  it("rechaza dígitos, espacios internos y longitudes inválidas", () => {
    expect(normalizeNamePart("Mo rwyn")).toBeNull();
    expect(normalizeNamePart("abc1")).toBeNull();
    expect(normalizeNamePart("a")).toBeNull();
    expect(normalizeNamePart("abcdefghijklm")).toBeNull();
  });
  it("construye el slug", () => {
    expect(toSlug("Morwyn", "Glenwood")).toBe("morwyn-glenwood");
    expect(toSlug("Morwyn", "")).toBeNull();
  });
  it("valida slugs", () => {
    expect(isValidSlug("morwyn-glenwood")).toBe(true);
    expect(isValidSlug("morwyn")).toBe(false);
    expect(isValidSlug("Morwyn-Glenwood")).toBe(false);
    expect(isValidSlug("a-b-c")).toBe(false);
  });
});

describe("slots", () => {
  it("tiene 8 + 8 + 3 huecos y SLOT_ORDER los concatena", () => {
    expect(LEFT_SLOTS).toHaveLength(8);
    expect(RIGHT_SLOTS).toHaveLength(8);
    expect(BOTTOM_SLOTS).toHaveLength(3);
    expect(SLOT_ORDER[0]).toBe("HEAD");
    expect(SLOT_ORDER.at(-1)).toBe("RANGED");
    expect(SLOT_ORDER).toHaveLength(19);
  });
});
```

Run: `npx vitest run tests/slug.test.ts` → FAIL.

- [ ] **Step 2: Implementar `lib/slug.ts`**

```ts
const PART_RE = /^\p{L}{2,12}$/u;
const SLUG_RE = /^\p{Ll}{2,12}-\p{Ll}{2,12}$/u;

export function normalizeNamePart(s: string): string | null {
  const t = s.trim().toLowerCase();
  return PART_RE.test(t) ? t : null;
}

export function toSlug(name: string, surname: string): string | null {
  const n = normalizeNamePart(name);
  const s = normalizeNamePart(surname);
  return n && s ? `${n}-${s}` : null;
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}
```

- [ ] **Step 3: Implementar `lib/slots.ts`**

```ts
export interface SlotDef {
  type: string;
  label: string;
}

export const LEFT_SLOTS: SlotDef[] = [
  { type: "HEAD", label: "Cabeza" },
  { type: "NECK", label: "Cuello" },
  { type: "SHOULDER", label: "Hombros" },
  { type: "BACK", label: "Espalda" },
  { type: "CHEST", label: "Pecho" },
  { type: "SHIRT", label: "Camisa" },
  { type: "TABARD", label: "Tabardo" },
  { type: "WRIST", label: "Muñecas" },
];

export const RIGHT_SLOTS: SlotDef[] = [
  { type: "HANDS", label: "Manos" },
  { type: "WAIST", label: "Cintura" },
  { type: "LEGS", label: "Piernas" },
  { type: "FEET", label: "Pies" },
  { type: "FINGER_1", label: "Anillo" },
  { type: "FINGER_2", label: "Anillo" },
  { type: "TRINKET_1", label: "Abalorio" },
  { type: "TRINKET_2", label: "Abalorio" },
];

export const BOTTOM_SLOTS: SlotDef[] = [
  { type: "MAIN_HAND", label: "Mano principal" },
  { type: "OFF_HAND", label: "Mano secundaria" },
  { type: "RANGED", label: "A distancia" },
];

export const SLOT_ORDER: string[] = [...LEFT_SLOTS, ...RIGHT_SLOTS, ...BOTTOM_SLOTS].map((s) => s.type);
```

- [ ] **Step 4: Verificar** — `npx vitest run tests/slug.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/slug.ts lib/slots.ts tests/slug.test.ts
git commit -m "feat: validación de slug y definición de huecos"
```

---

### Task 3: Tooltips de Wowhead

**Files:**
- Create: `lib/wowhead/tooltip.ts`
- Test: `tests/wowhead.test.ts`

**Interfaces:**
- Consumes: `Cache`, `cached` (Task 1)
- Produces:
  - `interface WowheadItemInfo { icon: string | null; itemLevel: number | null }`
  - `parseTooltip(json: unknown): WowheadItemInfo | null`
  - `iconUrl(icon: string): string`
  - `getItemTooltip(id: number, deps: { cache: Cache; fetchFn?: typeof fetch }): Promise<WowheadItemInfo | null>`

- [ ] **Step 1: Test (falla)**

`tests/wowhead.test.ts`:
```ts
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
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 }));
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
```

Run: `npx vitest run tests/wowhead.test.ts` → FAIL.

- [ ] **Step 2: Implementar `lib/wowhead/tooltip.ts`**

```ts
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

export async function getItemTooltip(
  id: number,
  deps: { cache: Cache; fetchFn?: typeof fetch },
): Promise<WowheadItemInfo | null> {
  const key = `wh:item:${id}`;
  const hit = deps.cache.get<WowheadItemInfo>(key);
  if (hit) return hit;
  const fetchFn = deps.fetchFn ?? fetch;
  try {
    const res = await fetchFn(`https://nether.wowhead.com/forever/tooltip/item/${id}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const info = parseTooltip(await res.json());
    if (info) deps.cache.set(key, info, null);
    return info;
  } catch {
    return null;
  }
}
```

- [ ] **Step 3: Verificar** — `npx vitest run tests/wowhead.test.ts` → PASS.

- [ ] **Step 4: Commit**

```bash
git add lib/wowhead/tooltip.ts tests/wowhead.test.ts
git commit -m "feat: cliente de tooltips de Wowhead (ilvl e icono)"
```

---

### Task 4: Modelo de dominio y `buildCharacterView`

**Files:**
- Create: `lib/model.ts`
- Test: `tests/model.test.ts`

**Interfaces:**
- Consumes: `WowheadItemInfo`, `iconUrl` (Task 3); `SLOT_ORDER` (Task 2)
- Produces (exportado desde `lib/model.ts`):

```ts
type Quality = "POOR" | "COMMON" | "UNCOMMON" | "RARE" | "EPIC" | "LEGENDARY" | "ARTIFACT" | "HEIRLOOM";
interface ItemStat { type: string; name: string; value: number; display: string; color: string }
interface EquippedItem {
  slot: string; slotName: string; id: number; name: string;
  quality: Quality | string; qualityName: string;
  itemLevel: number | null; iconUrl: string | null;
  binding: string | null; itemClass: string | null; itemSubclass: string | null; inventoryType: string | null;
  armor: string | null;                 // display_string, ej. "46 armadura"
  weapon: { damage: string; speed: string; dps: string } | null;
  stats: ItemStat[]; spells: string[];
  durability: string | null; requiredLevel: string | null;
  description: string | null; setName: string | null; wowheadUrl: string;
}
interface CharacterView {
  slug: string; name: string; surname: string; level: number;
  race: string; className: string; classId: number;
  faction: string; factionName: string; guild: string | null;
  renderUrl: string | null; avatarUrl: string | null;
  averageItemLevel: number | null; items: EquippedItem[];
}
// Raw (respuestas de Blizzard, tipado laxo)
type RawProfile, RawEquipment, RawMedia
buildCharacterView(profile: RawProfile, equipment: RawEquipment, media: RawMedia | null,
                   tooltips: Map<number, WowheadItemInfo | null>): CharacterView
```

Nota: `armor` es el `display_string` (decisión de implementación: el tooltip muestra el texto localizado de Blizzard). `items` se ordena según `SLOT_ORDER`; los huecos desconocidos van al final.

- [ ] **Step 1: Test (falla)**

`tests/model.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import profile from "./fixtures/profile.json";
import equipment from "./fixtures/equipment.json";
import media from "./fixtures/media.json";
import { buildCharacterView, type RawProfile, type RawEquipment, type RawMedia } from "@/lib/model";
import type { WowheadItemInfo } from "@/lib/wowhead/tooltip";

const P = profile as unknown as RawProfile;
const E = equipment as unknown as RawEquipment;
const M = media as unknown as RawMedia;

function tooltipsAll(level: number, overrides: Record<number, WowheadItemInfo | null> = {}) {
  const map = new Map<number, WowheadItemInfo | null>();
  for (const it of E.equipped_items) map.set(it.item.id, { icon: `icon_${it.item.id}`, itemLevel: level });
  for (const [id, v] of Object.entries(overrides)) map.set(Number(id), v);
  return map;
}

describe("buildCharacterView", () => {
  const view = buildCharacterView(P, E, M, tooltipsAll(20, { 273457: { icon: "inv_jewelry_necklace_07", itemLevel: 22 }, 6096: { icon: "inv_shirt", itemLevel: 1 } }));

  it("mapea el personaje", () => {
    expect(view).toMatchObject({
      slug: "morwyn-glenwood", name: "Morwyn", surname: "Glenwood", level: 25,
      race: "Humano", className: "Mago", classId: 8, faction: "ALLIANCE", factionName: "Alianza",
      guild: "La Mancomunidad",
      renderUrl: "https://render.worldofwarcraft.com/forever-eu/character/113/41178481-main-raw.png",
      avatarUrl: "https://render.worldofwarcraft.com/forever-eu/character/113/41178481-avatar.jpg",
    });
  });

  it("calcula el ilvl medio excluyendo camisa", () => {
    // 13 objetos sin camisa: 12 × 20 + 22 = 262 → 20.15 → 20.2
    expect(view.averageItemLevel).toBe(20.2);
  });

  it("ordena los objetos por hueco", () => {
    expect(view.items.map((i) => i.slot)).toEqual([
      "NECK", "SHOULDER", "BACK", "CHEST", "SHIRT", "WRIST",
      "HANDS", "WAIST", "LEGS", "FEET", "FINGER_1", "FINGER_2",
      "MAIN_HAND", "RANGED",
    ]);
  });

  it("mapea un objeto con armadura y estadísticas", () => {
    const chest = view.items.find((i) => i.slot === "CHEST")!;
    expect(chest).toMatchObject({
      id: 6324, name: "Togas de Arugal", quality: "RARE", qualityName: "Raro", slotName: "Pecho",
      itemLevel: 20, iconUrl: "https://wow.zamimg.com/images/wow/icons/large/icon_6324.jpg",
      binding: "Se liga al recogerlo", itemClass: "Armadura", itemSubclass: "Tela", inventoryType: "Pecho",
      armor: "46 armadura", weapon: null, durability: "Durabilidad 78 / 80",
      requiredLevel: "Necesitas ser de nivel 23", description: null, setName: null,
      wowheadUrl: "https://www.wowhead.com/forever/item=6324",
    });
    expect(chest.stats[0]).toEqual({ type: "STAMINA", name: "aguante", value: 5, display: "+5 aguante", color: "#ffffff" });
    expect(chest.stats[1].color).toBe("#00ff00");
  });

  it("oculta la subclase cuando is_subclass_hidden", () => {
    expect(view.items.find((i) => i.slot === "NECK")!.itemSubclass).toBeNull();
  });

  it("mapea armas y efectos", () => {
    const mh = view.items.find((i) => i.slot === "MAIN_HAND")!;
    expect(mh.weapon).toEqual({ damage: "37 - 56 Daño", speed: "Velocidad 2,90", dps: "(16,0 daño por segundo)" });
    const ranged = view.items.find((i) => i.slot === "RANGED")!;
    expect(ranged.spells).toEqual(["Equipar: Aumenta un 25% tu velocidad de cocina."]);
  });

  it("tolera tooltips ausentes y media nula", () => {
    const v = buildCharacterView(P, E, null, new Map());
    expect(v.renderUrl).toBeNull();
    expect(v.avatarUrl).toBeNull();
    expect(v.averageItemLevel).toBeNull();
    expect(v.items[0].iconUrl).toBeNull();
    expect(v.items[0].itemLevel).toBeNull();
  });

  it("tolera perfil sin hermandad y objeto mínimo", () => {
    const p = { ...P, guild: undefined } as unknown as RawProfile;
    const e = { equipped_items: [{ item: { id: 1 }, slot: { type: "HEAD", name: "Cabeza" }, quality: { type: "COMMON", name: "Común" }, name: "Gorro" }] } as unknown as RawEquipment;
    const v = buildCharacterView(p, e, null, new Map());
    expect(v.guild).toBeNull();
    expect(v.items[0]).toMatchObject({ name: "Gorro", stats: [], spells: [], armor: null, weapon: null, binding: null, durability: null });
  });
});
```

Run: `npx vitest run tests/model.test.ts` → FAIL.

- [ ] **Step 2: Implementar `lib/model.ts`**

```ts
import { iconUrl, type WowheadItemInfo } from "@/lib/wowhead/tooltip";
import { SLOT_ORDER } from "@/lib/slots";

export type Quality = "POOR" | "COMMON" | "UNCOMMON" | "RARE" | "EPIC" | "LEGENDARY" | "ARTIFACT" | "HEIRLOOM";

export interface ItemStat { type: string; name: string; value: number; display: string; color: string }

export interface EquippedItem {
  slot: string;
  slotName: string;
  id: number;
  name: string;
  quality: Quality | string;
  qualityName: string;
  itemLevel: number | null;
  iconUrl: string | null;
  binding: string | null;
  itemClass: string | null;
  itemSubclass: string | null;
  inventoryType: string | null;
  armor: string | null;
  weapon: { damage: string; speed: string; dps: string } | null;
  stats: ItemStat[];
  spells: string[];
  durability: string | null;
  requiredLevel: string | null;
  description: string | null;
  setName: string | null;
  wowheadUrl: string;
}

export interface CharacterView {
  slug: string;
  name: string;
  surname: string;
  level: number;
  race: string;
  className: string;
  classId: number;
  faction: string;
  factionName: string;
  guild: string | null;
  renderUrl: string | null;
  avatarUrl: string | null;
  averageItemLevel: number | null;
  items: EquippedItem[];
}

interface Named { type?: string; name?: string }
interface RawColor { r: number; g: number; b: number }

export interface RawProfile {
  name: string;
  surname: string;
  level: number;
  race?: { name?: string };
  character_class?: { id?: number; name?: string };
  faction?: Named;
  guild?: { name?: string };
}

export interface RawItem {
  item: { id: number };
  slot: Named;
  quality?: Named;
  name?: string;
  binding?: Named;
  item_class?: Named;
  item_subclass?: Named;
  is_subclass_hidden?: boolean;
  inventory_type?: Named;
  armor?: { display?: { display_string?: string } };
  weapon?: {
    damage?: { display_string?: string };
    attack_speed?: { display_string?: string };
    dps?: { display_string?: string };
  };
  stats?: { type?: Named; value?: number; display?: { display_string?: string; color?: RawColor } }[];
  spells?: { description?: string }[];
  durability?: { display_string?: string };
  requirements?: { level?: { display_string?: string } };
  description?: string;
  set?: { item_set?: { name?: string } };
}

export interface RawEquipment { equipped_items?: RawItem[] }
export interface RawMedia { assets?: { key: string; value: string }[] }

const EXCLUDED_FROM_AVG = new Set(["SHIRT", "TABARD"]);

function hex(c?: RawColor): string {
  if (!c) return "#ffffff";
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

function slug(name: string, surname: string): string {
  return `${name}-${surname}`.toLowerCase();
}

function mapItem(raw: RawItem, tip: WowheadItemInfo | null | undefined): EquippedItem {
  const id = raw.item.id;
  const w = raw.weapon;
  return {
    slot: raw.slot.type ?? "UNKNOWN",
    slotName: raw.slot.name ?? "",
    id,
    name: raw.name ?? `Objeto ${id}`,
    quality: raw.quality?.type ?? "COMMON",
    qualityName: raw.quality?.name ?? "",
    itemLevel: tip?.itemLevel ?? null,
    iconUrl: tip?.icon ? iconUrl(tip.icon) : null,
    binding: raw.binding?.name ?? null,
    itemClass: raw.item_class?.name ?? null,
    itemSubclass: raw.is_subclass_hidden ? null : raw.item_subclass?.name ?? null,
    inventoryType: raw.inventory_type?.name ?? null,
    armor: raw.armor?.display?.display_string ?? null,
    weapon: w
      ? {
          damage: w.damage?.display_string ?? "",
          speed: w.attack_speed?.display_string ?? "",
          dps: w.dps?.display_string ?? "",
        }
      : null,
    stats: (raw.stats ?? []).map((s) => ({
      type: s.type?.type ?? "",
      name: s.type?.name ?? "",
      value: s.value ?? 0,
      display: s.display?.display_string ?? `+${s.value ?? 0} ${s.type?.name ?? ""}`,
      color: hex(s.display?.color),
    })),
    spells: (raw.spells ?? []).map((s) => s.description ?? "").filter(Boolean),
    durability: raw.durability?.display_string ?? null,
    requiredLevel: raw.requirements?.level?.display_string ?? null,
    description: raw.description ?? null,
    setName: raw.set?.item_set?.name ?? null,
    wowheadUrl: `https://www.wowhead.com/forever/item=${id}`,
  };
}

function slotIndex(slot: string): number {
  const i = SLOT_ORDER.indexOf(slot);
  return i === -1 ? SLOT_ORDER.length : i;
}

export function buildCharacterView(
  profile: RawProfile,
  equipment: RawEquipment,
  media: RawMedia | null,
  tooltips: Map<number, WowheadItemInfo | null>,
): CharacterView {
  const items = (equipment.equipped_items ?? [])
    .map((raw) => mapItem(raw, tooltips.get(raw.item.id)))
    .sort((a, b) => slotIndex(a.slot) - slotIndex(b.slot));

  const levels = items
    .filter((i) => !EXCLUDED_FROM_AVG.has(i.slot) && i.itemLevel !== null)
    .map((i) => i.itemLevel as number);
  const averageItemLevel = levels.length
    ? Math.round((levels.reduce((a, b) => a + b, 0) / levels.length) * 10) / 10
    : null;

  const asset = (key: string) => media?.assets?.find((a) => a.key === key)?.value ?? null;

  return {
    slug: slug(profile.name, profile.surname),
    name: profile.name,
    surname: profile.surname,
    level: profile.level,
    race: profile.race?.name ?? "",
    className: profile.character_class?.name ?? "",
    classId: profile.character_class?.id ?? 0,
    faction: profile.faction?.type ?? "",
    factionName: profile.faction?.name ?? "",
    guild: profile.guild?.name ?? null,
    renderUrl: asset("main-raw"),
    avatarUrl: asset("avatar"),
    averageItemLevel,
    items,
  };
}
```

- [ ] **Step 3: Verificar** — `npx vitest run tests/model.test.ts` → PASS.

- [ ] **Step 4: Commit**

```bash
git add lib/model.ts tests/model.test.ts
git commit -m "feat: modelo de dominio y mapeo de la API de Blizzard"
```

---

### Task 5: Exportación a Markdown y JSON

**Files:**
- Create: `lib/export.ts`
- Test: `tests/export.test.ts`

**Interfaces:**
- Consumes: `CharacterView`, `EquippedItem` (Task 4)
- Produces: `toMarkdown(view: CharacterView): string`, `toJson(view: CharacterView): string`

- [ ] **Step 1: Test (falla)**

`tests/export.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import type { CharacterView, EquippedItem } from "@/lib/model";
import { toMarkdown, toJson } from "@/lib/export";

const neck: EquippedItem = {
  slot: "NECK", slotName: "Cuello", id: 273457, name: "Collera de hechicero",
  quality: "RARE", qualityName: "Raro", itemLevel: 22, iconUrl: null,
  binding: "Se liga al recogerlo", itemClass: "Armadura", itemSubclass: null, inventoryType: "Cuello",
  armor: null, weapon: null,
  stats: [
    { type: "INTELLECT", name: "intelecto", value: 2, display: "+2 intelecto", color: "#ffffff" },
    { type: "SPIRIT", name: "espíritu", value: 2, display: "+2 espíritu", color: "#ffffff" },
  ],
  spells: [], durability: null, requiredLevel: "Necesitas ser de nivel 17",
  description: null, setName: null, wowheadUrl: "https://www.wowhead.com/forever/item=273457",
};
const staff: EquippedItem = {
  ...neck, slot: "MAIN_HAND", slotName: "Mano principal", id: 6318, name: "Bastón | raro",
  itemLevel: null, stats: [], weapon: { damage: "37 - 56 Daño", speed: "Velocidad 2,90", dps: "(16,0 daño por segundo)" },
  spells: ["Equipar: algo"], wowheadUrl: "https://www.wowhead.com/forever/item=6318",
};
const view: CharacterView = {
  slug: "morwyn-glenwood", name: "Morwyn", surname: "Glenwood", level: 25,
  race: "Humano", className: "Mago", classId: 8, faction: "ALLIANCE", factionName: "Alianza",
  guild: "La Mancomunidad", renderUrl: null, avatarUrl: null, averageItemLevel: 21.4,
  items: [neck, staff],
};

describe("toMarkdown", () => {
  const md = toMarkdown(view);
  it("incluye cabecera", () => {
    expect(md.split("\n").slice(0, 2)).toEqual([
      "# Morwyn Glenwood — Nivel 25 Humano Mago",
      "Hermandad: La Mancomunidad · Facción: Alianza · ilvl medio: 21.4",
    ]);
  });
  it("incluye tabla con filas por objeto", () => {
    expect(md).toContain("| Hueco | Objeto | Calidad | ilvl | Estadísticas |");
    expect(md).toContain("| Cuello | [Collera de hechicero](https://www.wowhead.com/forever/item=273457) | Raro | 22 | +2 intelecto, +2 espíritu |");
  });
  it("escapa barras y usa — para vacíos", () => {
    expect(md).toContain("| Mano principal | [Bastón \\| raro](https://www.wowhead.com/forever/item=6318) | Raro | — | — |");
  });
  it("sin hermandad ni ilvl", () => {
    const md2 = toMarkdown({ ...view, guild: null, averageItemLevel: null });
    expect(md2).toContain("Hermandad: — · Facción: Alianza · ilvl medio: —");
  });
});

describe("toJson", () => {
  it("genera la estructura pedida con indentación 2", () => {
    const text = toJson(view);
    expect(text).toContain('\n  "character": {');
    const data = JSON.parse(text);
    expect(data.character).toEqual({
      name: "Morwyn", surname: "Glenwood", level: 25, race: "Humano", class: "Mago",
      faction: "Alianza", guild: "La Mancomunidad", averageItemLevel: 21.4,
    });
    expect(data.items[0]).toEqual({
      slot: "NECK", slotName: "Cuello", id: 273457, name: "Collera de hechicero", quality: "Raro",
      itemLevel: 22, stats: [{ name: "intelecto", value: 2 }, { name: "espíritu", value: 2 }],
      armor: null, weapon: null, spells: [], wowheadUrl: "https://www.wowhead.com/forever/item=273457",
    });
    expect(data.items[1].weapon).toEqual({ damage: "37 - 56 Daño", speed: "Velocidad 2,90", dps: "(16,0 daño por segundo)" });
  });
});
```

Run: `npx vitest run tests/export.test.ts` → FAIL.

- [ ] **Step 2: Implementar `lib/export.ts`**

```ts
import type { CharacterView } from "@/lib/model";

const DASH = "—";

function cell(s: string): string {
  return s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function toMarkdown(view: CharacterView): string {
  const lines = [
    `# ${view.name} ${view.surname} — Nivel ${view.level} ${view.race} ${view.className}`,
    `Hermandad: ${view.guild ?? DASH} · Facción: ${view.factionName || DASH} · ilvl medio: ${view.averageItemLevel ?? DASH}`,
    "",
    "| Hueco | Objeto | Calidad | ilvl | Estadísticas |",
    "|---|---|---|---|---|",
  ];
  for (const it of view.items) {
    const stats = it.stats.length ? it.stats.map((s) => s.display).join(", ") : DASH;
    lines.push(
      `| ${cell(it.slotName)} | [${cell(it.name)}](${it.wowheadUrl}) | ${cell(it.qualityName)} | ${it.itemLevel ?? DASH} | ${cell(stats)} |`,
    );
  }
  return lines.join("\n") + "\n";
}

export function toJson(view: CharacterView): string {
  const data = {
    character: {
      name: view.name,
      surname: view.surname,
      level: view.level,
      race: view.race,
      class: view.className,
      faction: view.factionName,
      guild: view.guild,
      averageItemLevel: view.averageItemLevel,
    },
    items: view.items.map((it) => ({
      slot: it.slot,
      slotName: it.slotName,
      id: it.id,
      name: it.name,
      quality: it.qualityName,
      itemLevel: it.itemLevel,
      stats: it.stats.map((s) => ({ name: s.name, value: s.value })),
      armor: it.armor,
      weapon: it.weapon,
      spells: it.spells,
      wowheadUrl: it.wowheadUrl,
    })),
  };
  return JSON.stringify(data, null, 2);
}
```

- [ ] **Step 3: Verificar** — `npx vitest run tests/export.test.ts` → PASS.

- [ ] **Step 4: Commit**

```bash
git add lib/export.ts tests/export.test.ts
git commit -m "feat: exportación del equipo a Markdown y JSON"
```

---

### Task 6: Cliente de Blizzard y API de personaje

**Files:**
- Create: `lib/blizzard/client.ts`, `lib/blizzard/character.ts`
- Test: `tests/blizzard.test.ts`

**Interfaces:**
- Consumes: `AppConfig` (Task 1), `Cache`, `cached` (Task 1), `RawProfile`, `RawEquipment`, `RawMedia` (Task 4)
- Produces:
  - `class NotFoundError extends Error`, `class UpstreamError extends Error { status?: number }`
  - `type NamespaceKind = "profile" | "static" | "dynamic"`
  - `interface BlizzardClient { fetchJson<T>(path: string, ns: NamespaceKind): Promise<T> }`
  - `createBlizzardClient(cfg: Pick<AppConfig, "clientId"|"clientSecret"|"region"|"locale">, fetchFn?: typeof fetch, now?: () => number): BlizzardClient`
  - `interface CharacterApi { getProfile(slug: string): Promise<RawProfile>; getEquipment(slug: string): Promise<RawEquipment>; getMedia(slug: string): Promise<RawMedia | null> }`
  - `createCharacterApi(client: BlizzardClient, cache: Cache): CharacterApi`

- [ ] **Step 1: Test (falla)**

`tests/blizzard.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
import { createBlizzardClient, NotFoundError, UpstreamError } from "@/lib/blizzard/client";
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
    const api = createCharacterApi(client, createCache(":memory:"));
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
```

Run: `npx vitest run tests/blizzard.test.ts` → FAIL.

- [ ] **Step 2: Implementar `lib/blizzard/client.ts`**

```ts
import type { AppConfig } from "@/lib/config";

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class UpstreamError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = "UpstreamError";
  }
}

export type NamespaceKind = "profile" | "static" | "dynamic";

export interface BlizzardClient {
  fetchJson<T>(path: string, ns: NamespaceKind): Promise<T>;
}

type ClientConfig = Pick<AppConfig, "clientId" | "clientSecret" | "region" | "locale">;

export function createBlizzardClient(
  cfg: ClientConfig,
  fetchFn: typeof fetch = fetch,
  now: () => number = Date.now,
): BlizzardClient {
  let token: { value: string; expiresAt: number } | null = null;

  async function safeFetch(input: string | URL, init: RequestInit): Promise<Response> {
    try {
      return await fetchFn(input, { ...init, signal: AbortSignal.timeout(10_000) });
    } catch (err) {
      throw new UpstreamError(`Error de red con Blizzard: ${(err as Error).message}`);
    }
  }

  async function getToken(): Promise<string> {
    if (token && token.expiresAt - 60_000 > now()) return token.value;
    const res = await safeFetch("https://oauth.battle.net/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${cfg.clientId}:${cfg.clientSecret}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    if (!res.ok) throw new UpstreamError(`OAuth de Blizzard falló (${res.status})`, res.status);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: body.access_token, expiresAt: now() + body.expires_in * 1000 };
    return token.value;
  }

  async function fetchJson<T>(path: string, ns: NamespaceKind, retried = false): Promise<T> {
    const url = new URL(path, `https://${cfg.region}.api.blizzard.com`);
    url.searchParams.set("namespace", `${ns}-forever-${cfg.region}`);
    url.searchParams.set("locale", cfg.locale);
    const res = await safeFetch(url, { headers: { Authorization: `Bearer ${await getToken()}` } });
    if (res.status === 401 && !retried) {
      token = null;
      return fetchJson<T>(path, ns, true);
    }
    if (res.status === 404) throw new NotFoundError(`No encontrado: ${path}`);
    if (!res.ok) throw new UpstreamError(`Blizzard respondió ${res.status} en ${path}`, res.status);
    return (await res.json()) as T;
  }

  return { fetchJson: (path, ns) => fetchJson(path, ns) };
}
```

- [ ] **Step 3: Implementar `lib/blizzard/character.ts`**

```ts
import { cached, type Cache } from "@/lib/cache";
import type { BlizzardClient } from "@/lib/blizzard/client";
import type { RawEquipment, RawMedia, RawProfile } from "@/lib/model";

const TTL = 600;

export interface CharacterApi {
  getProfile(slug: string): Promise<RawProfile>;
  getEquipment(slug: string): Promise<RawEquipment>;
  getMedia(slug: string): Promise<RawMedia | null>;
}

export function createCharacterApi(client: BlizzardClient, cache: Cache): CharacterApi {
  const base = (slug: string) => `/profile/wow/character/${encodeURIComponent(slug)}`;
  return {
    getProfile: (slug) => cached(cache, `bz:profile:${slug}`, TTL, () => client.fetchJson<RawProfile>(base(slug), "profile")),
    getEquipment: (slug) =>
      cached(cache, `bz:equipment:${slug}`, TTL, () => client.fetchJson<RawEquipment>(`${base(slug)}/equipment`, "profile")),
    getMedia: async (slug) => {
      try {
        return await cached(cache, `bz:media:${slug}`, TTL, () =>
          client.fetchJson<RawMedia>(`${base(slug)}/character-media`, "profile"),
        );
      } catch {
        return null;
      }
    },
  };
}
```

- [ ] **Step 4: Verificar** — `npx vitest run tests/blizzard.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/blizzard tests/blizzard.test.ts
git commit -m "feat: cliente OAuth de Blizzard y API de personaje cacheada"
```

---

### Task 7: Servicio de personaje y ruta de API

**Files:**
- Create: `lib/characterService.ts`, `lib/server.ts`, `app/api/character/[slug]/route.ts`
- Test: `tests/characterService.test.ts`

**Interfaces:**
- Consumes: `CharacterApi` (Task 6), `getItemTooltip`, `WowheadItemInfo` (Task 3), `buildCharacterView`, `CharacterView` (Task 4), `isValidSlug` (Task 2), `NotFoundError`, `UpstreamError` (Task 6), `loadConfig` (Task 1), `createCache` (Task 1)
- Produces:
  - `loadCharacterView(slug: string, deps: { api: CharacterApi; tooltip: (id: number) => Promise<WowheadItemInfo | null> }): Promise<CharacterView>`
  - `getServices(): { api: CharacterApi; tooltip: (id: number) => Promise<WowheadItemInfo | null> }`
  - `GET /api/character/{slug}` → 200 `CharacterView` | 400 `{ error: "invalid_slug" }` | 404 `{ error: "not_found" }` | 502 `{ error: "upstream" }` | 500 `{ error: "internal" }`

- [ ] **Step 1: Test (falla)**

`tests/characterService.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
import profile from "./fixtures/profile.json";
import equipment from "./fixtures/equipment.json";
import media from "./fixtures/media.json";
import { loadCharacterView } from "@/lib/characterService";
import { NotFoundError } from "@/lib/blizzard/client";
import type { RawEquipment, RawMedia, RawProfile } from "@/lib/model";

function makeApi() {
  return {
    getProfile: vi.fn(async () => profile as unknown as RawProfile),
    getEquipment: vi.fn(async () => equipment as unknown as RawEquipment),
    getMedia: vi.fn(async () => media as unknown as RawMedia),
  };
}

describe("loadCharacterView", () => {
  it("combina Blizzard y Wowhead pidiendo cada objeto una vez", async () => {
    const api = makeApi();
    const tooltip = vi.fn(async (id: number) => ({ icon: `i${id}`, itemLevel: 20 }));
    const view = await loadCharacterView("morwyn-glenwood", { api, tooltip });
    expect(view.name).toBe("Morwyn");
    expect(view.items).toHaveLength(14);
    expect(view.averageItemLevel).toBe(20);
    expect(tooltip).toHaveBeenCalledTimes(14);
  });
  it("propaga NotFoundError del perfil", async () => {
    const api = makeApi();
    api.getProfile.mockRejectedValueOnce(new NotFoundError("x"));
    await expect(loadCharacterView("a-b", { api, tooltip: async () => null })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("un tooltip que lanza no rompe la vista", async () => {
    const api = makeApi();
    const view = await loadCharacterView("morwyn-glenwood", { api, tooltip: async () => { throw new Error("boom"); } });
    expect(view.items[0].itemLevel).toBeNull();
  });
});
```

Run: `npx vitest run tests/characterService.test.ts` → FAIL.

- [ ] **Step 2: Implementar `lib/characterService.ts`**

```ts
import type { CharacterApi } from "@/lib/blizzard/character";
import { buildCharacterView, type CharacterView } from "@/lib/model";
import type { WowheadItemInfo } from "@/lib/wowhead/tooltip";

export interface CharacterServiceDeps {
  api: CharacterApi;
  tooltip: (id: number) => Promise<WowheadItemInfo | null>;
}

export async function loadCharacterView(slug: string, deps: CharacterServiceDeps): Promise<CharacterView> {
  const [profile, equipment, media] = await Promise.all([
    deps.api.getProfile(slug),
    deps.api.getEquipment(slug),
    deps.api.getMedia(slug),
  ]);
  const ids = [...new Set((equipment.equipped_items ?? []).map((i) => i.item.id))];
  const entries = await Promise.all(
    ids.map(async (id) => [id, await deps.tooltip(id).catch(() => null)] as const),
  );
  return buildCharacterView(profile, equipment, media, new Map(entries));
}
```

- [ ] **Step 3: Implementar `lib/server.ts`**

```ts
import "server-only";
import path from "node:path";
import { loadConfig } from "@/lib/config";
import { createCache } from "@/lib/cache";
import { createBlizzardClient } from "@/lib/blizzard/client";
import { createCharacterApi } from "@/lib/blizzard/character";
import { getItemTooltip } from "@/lib/wowhead/tooltip";
import type { CharacterServiceDeps } from "@/lib/characterService";

let services: CharacterServiceDeps | null = null;

export function getServices(): CharacterServiceDeps {
  if (!services) {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    const api = createCharacterApi(createBlizzardClient(cfg), cache);
    services = { api, tooltip: (id) => getItemTooltip(id, { cache }) };
  }
  return services;
}
```

Run: `npm install server-only` (paquete marcador que impide importar este módulo desde el cliente).

- [ ] **Step 4: Implementar `app/api/character/[slug]/route.ts`**

```ts
import { NextResponse } from "next/server";
import { isValidSlug } from "@/lib/slug";
import { loadCharacterView } from "@/lib/characterService";
import { NotFoundError, UpstreamError } from "@/lib/blizzard/client";
import { getServices } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = decode((await params).slug).toLowerCase();
  if (!isValidSlug(slug)) return NextResponse.json({ error: "invalid_slug" }, { status: 400 });
  try {
    const view = await loadCharacterView(slug, getServices());
    return NextResponse.json(view);
  } catch (err) {
    if (err instanceof NotFoundError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (err instanceof UpstreamError) return NextResponse.json({ error: "upstream" }, { status: 502 });
    console.error("[api/character]", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
```

- [ ] **Step 5: Verificar tests y prueba real**

Run: `npx vitest run` → PASS (todos).

Run (crear una página mínima temporal si `app/` aún no tiene layout — `next dev` exige `app/layout.tsx`; crear este provisional, se reemplaza en Task 8):
```tsx
// app/layout.tsx (provisional)
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body>{children}</body></html>;
}
```
```bash
npx next dev -p 3000 &
sleep 8
curl -s localhost:3000/api/character/morwyn-glenwood | head -c 300; echo
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/api/character/noexiste-nadie
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/api/character/mal
kill %1
```
Expected: JSON que empieza por `{"slug":"morwyn-glenwood","name":"Morwyn"...`, luego `404`, luego `400`.

- [ ] **Step 6: Commit**

```bash
git add lib/characterService.ts lib/server.ts app package.json package-lock.json tests/characterService.test.ts
git commit -m "feat: servicio de personaje y ruta /api/character/[slug]"
```

---

### Task 8: Recientes y colores de clase (lógica cliente pura)

**Files:**
- Create: `lib/recent.ts`, `lib/classColors.ts`
- Test: `tests/recent.test.ts`

**Interfaces:**
- Produces:
  - `interface RecentEntry { slug: string; name: string; surname: string; className: string; classId: number }`
  - `RECENT_KEY = "wowf.recent"`
  - `addRecent(list: RecentEntry[], entry: RecentEntry): RecentEntry[]`
  - `loadRecent(storage: Pick<Storage, "getItem"> | null): RecentEntry[]`
  - `saveRecent(storage: Pick<Storage, "setItem"> | null, list: RecentEntry[]): void`
  - `safeLocalStorage(): Storage | null`
  - `classColor(classId: number): string`

- [ ] **Step 1: Test (falla)**

`tests/recent.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { addRecent, loadRecent, saveRecent, RECENT_KEY, type RecentEntry } from "@/lib/recent";
import { classColor } from "@/lib/classColors";

const e = (slug: string): RecentEntry => ({ slug, name: slug, surname: "x", className: "Mago", classId: 8 });

describe("recent", () => {
  it("añade al principio, sin duplicados, máx 3", () => {
    let list: RecentEntry[] = [];
    list = addRecent(list, e("a-a"));
    list = addRecent(list, e("b-b"));
    list = addRecent(list, e("c-c"));
    list = addRecent(list, e("a-a"));
    expect(list.map((x) => x.slug)).toEqual(["a-a", "c-c", "b-b"]);
    list = addRecent(list, e("d-d"));
    expect(list.map((x) => x.slug)).toEqual(["d-d", "a-a", "c-c"]);
  });
  it("carga y guarda con storage", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveRecent(storage, [e("a-a")]);
    expect(store.has(RECENT_KEY)).toBe(true);
    expect(loadRecent(storage)).toEqual([e("a-a")]);
  });
  it("tolera storage nulo, que lanza o datos corruptos", () => {
    expect(loadRecent(null)).toEqual([]);
    expect(loadRecent({ getItem: () => "{no json" })).toEqual([]);
    expect(loadRecent({ getItem: () => JSON.stringify([{ foo: 1 }, e("a-a")]) })).toEqual([e("a-a")]);
    expect(loadRecent({ getItem: () => { throw new Error("blocked"); } })).toEqual([]);
    expect(() => saveRecent({ setItem: () => { throw new Error("quota"); } }, [])).not.toThrow();
    expect(() => saveRecent(null, [])).not.toThrow();
  });
});

describe("classColor", () => {
  it("devuelve el color de mago y un fallback", () => {
    expect(classColor(8)).toBe("#3fc7eb");
    expect(classColor(999)).toBe("#ffffff");
  });
});
```

Run: `npx vitest run tests/recent.test.ts` → FAIL.

- [ ] **Step 2: Implementar `lib/recent.ts`**

```ts
export interface RecentEntry {
  slug: string;
  name: string;
  surname: string;
  className: string;
  classId: number;
}

export const RECENT_KEY = "wowf.recent";
const MAX = 3;

export function addRecent(list: RecentEntry[], entry: RecentEntry): RecentEntry[] {
  return [entry, ...list.filter((e) => e.slug !== entry.slug)].slice(0, MAX);
}

function isEntry(x: unknown): x is RecentEntry {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.slug === "string" &&
    typeof o.name === "string" &&
    typeof o.surname === "string" &&
    typeof o.className === "string" &&
    typeof o.classId === "number"
  );
}

export function loadRecent(storage: Pick<Storage, "getItem"> | null): RecentEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function saveRecent(storage: Pick<Storage, "setItem"> | null, list: RecentEntry[]): void {
  if (!storage) return;
  try {
    storage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* almacenamiento bloqueado o lleno: se ignora */
  }
}

export function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 3: Implementar `lib/classColors.ts`**

```ts
const CLASS_COLORS: Record<number, string> = {
  1: "#c69b6d", // Guerrero
  2: "#f48cba", // Paladín
  3: "#aad372", // Cazador
  4: "#fff468", // Pícaro
  5: "#ffffff", // Sacerdote
  6: "#c41e3a", // Caballero de la Muerte
  7: "#0070dd", // Chamán
  8: "#3fc7eb", // Mago
  9: "#8788ee", // Brujo
  11: "#ff7c0a", // Druida
};

export function classColor(classId: number): string {
  return CLASS_COLORS[classId] ?? "#ffffff";
}
```

- [ ] **Step 4: Verificar** — `npx vitest run tests/recent.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/recent.ts lib/classColors.ts tests/recent.test.ts
git commit -m "feat: recientes en localStorage y colores de clase"
```

---

### Task 9: Interfaz (layout, estilos y componentes)

**Files:**
- Create/replace: `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `public/silhouette.svg`
- Create: `components/Armory.tsx`, `components/SearchForm.tsx`, `components/RecentChips.tsx`, `components/CharacterHeader.tsx`, `components/PaperDoll.tsx`, `components/ItemSlot.tsx`, `components/ItemTooltip.tsx`, `components/ExportModal.tsx`

**Interfaces:**
- Consumes: `CharacterView`, `EquippedItem` (Task 4); `toMarkdown`, `toJson` (Task 5); `toSlug`, `isValidSlug` (Task 2); `LEFT_SLOTS`, `RIGHT_SLOTS`, `BOTTOM_SLOTS`, `SlotDef` (Task 2); `addRecent`, `loadRecent`, `saveRecent`, `safeLocalStorage`, `RecentEntry` (Task 8); `classColor` (Task 8); `GET /api/character/{slug}` (Task 7)
- Produces: la página `/` (con `?c={slug}` opcional).

Antes de escribir el CSS: abrir https://worldofwarcraft.blizzard.com/es-es/forever en el navegador (Chrome del usuario, vía claude-in-chrome) y anotar la paleta, la tipografía y el estilo de botones y paneles. Si difiere de lo de abajo, ajustar **solo** los valores de las variables en `:root`.

- [ ] **Step 1: `app/layout.tsx`**

```tsx
import type { Metadata } from "next";
import { Cinzel, Open_Sans } from "next/font/google";
import "./globals.css";

const cinzel = Cinzel({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-title" });
const openSans = Open_Sans({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Armería WoW Forever",
  description: "Visualiza el equipo de tu personaje de World of Warcraft: Forever",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${cinzel.variable} ${openSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 2: `app/page.tsx`**

```tsx
import { Suspense } from "react";
import Armory from "@/components/Armory";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Armory />
    </Suspense>
  );
}
```

- [ ] **Step 3: `app/globals.css`**

```css
:root {
  --bg: #0b0b0f;
  --bg-panel: rgba(18, 16, 22, 0.82);
  --gold: #f8b700;
  --gold-soft: #c9a45c;
  --gold-dim: rgba(201, 164, 92, 0.35);
  --text: #e8e2d4;
  --text-dim: #9a927f;
  --danger: #e0533d;
  --tt-bg: rgba(4, 8, 30, 0.95);
  --tt-border: #5b6a8a;
  --q-poor: #9d9d9d;
  --q-common: #ffffff;
  --q-uncommon: #1eff00;
  --q-rare: #0070dd;
  --q-epic: #a335ee;
  --q-legendary: #ff8000;
  --q-artifact: #e6cc80;
  --q-heirloom: #00ccff;
  color-scheme: dark;
}

* { box-sizing: border-box; }
html, body { margin: 0; }
body {
  min-height: 100vh;
  background:
    radial-gradient(ellipse at 50% 0%, rgba(248, 183, 0, 0.08), transparent 60%),
    radial-gradient(ellipse at 50% 120%, rgba(60, 40, 120, 0.25), transparent 60%),
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence baseFrequency='0.9' numOctaves='2'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.035 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    var(--bg);
  color: var(--text);
  font-family: var(--font-body), system-ui, sans-serif;
  font-size: 15px;
}
a { color: var(--gold-soft); }
h1, h2, h3 { font-family: var(--font-title), serif; letter-spacing: 0.04em; }

/* Cabecera */
.topbar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px;
  padding: 16px 24px; border-bottom: 1px solid var(--gold-dim);
  background: linear-gradient(180deg, rgba(0,0,0,0.7), rgba(0,0,0,0.2));
}
.brand { font-family: var(--font-title), serif; font-size: 22px; color: var(--gold-soft); text-transform: uppercase; letter-spacing: 0.12em; }
.brand span { color: var(--text); font-size: 13px; letter-spacing: 0.2em; display: block; }
.search { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; }
.search label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.08em; }
.search input {
  width: 160px; padding: 9px 12px; background: rgba(0,0,0,0.6); color: var(--text);
  border: 1px solid var(--gold-dim); border-radius: 2px; font: inherit;
}
.search input:focus { outline: none; border-color: var(--gold); box-shadow: 0 0 0 2px rgba(248,183,0,0.2); }
.form-error { width: 100%; color: var(--danger); font-size: 13px; }

.btn {
  padding: 10px 22px; border: 0; border-radius: 2px; cursor: pointer; font: 600 14px var(--font-body), sans-serif;
  text-transform: uppercase; letter-spacing: 0.08em; color: #1a1205;
  background: linear-gradient(180deg, #ffd14a, var(--gold) 55%, #c98a00);
  box-shadow: 0 0 0 1px rgba(0,0,0,0.6), 0 4px 14px rgba(248,183,0,0.15);
  transition: filter .15s, box-shadow .15s;
}
.btn:hover { filter: brightness(1.12); box-shadow: 0 0 0 1px rgba(0,0,0,0.6), 0 0 18px rgba(248,183,0,0.45); }
.btn:disabled { opacity: 0.5; cursor: default; }
.btn-ghost {
  padding: 8px 16px; background: transparent; color: var(--gold-soft); border: 1px solid var(--gold-dim);
  border-radius: 2px; cursor: pointer; font: 600 13px var(--font-body), sans-serif; text-transform: uppercase; letter-spacing: 0.08em;
}
.btn-ghost:hover { border-color: var(--gold); color: var(--gold); }

.recent { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 24px; font-size: 13px; color: var(--text-dim); }
.chip {
  padding: 4px 12px; border-radius: 999px; background: rgba(0,0,0,0.5); border: 1px solid var(--gold-dim);
  color: var(--text); cursor: pointer; font: inherit;
}
.chip:hover { border-color: var(--gold); }

/* Contenido */
main { max-width: 1180px; margin: 0 auto; padding: 24px 16px 64px; }
.panel { background: var(--bg-panel); border: 1px solid var(--gold-dim); box-shadow: inset 0 0 60px rgba(0,0,0,0.6); }
.char-header { text-align: center; padding: 24px 16px 8px; }
.char-header h1 { margin: 0; font-size: clamp(28px, 5vw, 46px); color: var(--text); text-shadow: 0 2px 12px rgba(0,0,0,0.9); }
.char-header p { margin: 8px 0 0; color: var(--text-dim); }

.doll {
  position: relative; display: grid; grid-template-columns: 280px 1fr 280px; gap: 12px; padding: 16px;
  min-height: 640px; overflow: hidden;
}
.doll-col { display: flex; flex-direction: column; gap: 8px; z-index: 1; }
.doll-render {
  display: flex; align-items: flex-end; justify-content: center; min-height: 520px;
  background: radial-gradient(ellipse at 50% 60%, rgba(248,183,0,0.10), transparent 65%);
}
.doll-render img { max-width: 100%; max-height: 600px; object-fit: contain; filter: drop-shadow(0 12px 30px rgba(0,0,0,0.8)); }
.doll-bottom { grid-column: 1 / -1; display: flex; justify-content: center; gap: 12px; flex-wrap: wrap; z-index: 1; }
.doll-bottom .slot { width: 280px; }
.doll-footer { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px 20px; border-top: 1px solid var(--gold-dim); }
.avg-ilvl { font-family: var(--font-title), serif; color: var(--gold-soft); font-size: 18px; }

/* Huecos */
.slot {
  display: flex; align-items: center; gap: 10px; padding: 4px; min-height: 56px; background: rgba(0,0,0,0.45);
  border: 1px solid rgba(255,255,255,0.05); cursor: default; text-align: left; color: inherit; font: inherit; width: 100%;
}
.slot.has-item { cursor: pointer; }
.slot.has-item:hover, .slot.has-item:focus-visible { background: rgba(248,183,0,0.08); border-color: var(--gold-dim); outline: none; }
.slot.right { flex-direction: row-reverse; text-align: right; }
.slot-icon {
  flex: none; width: 48px; height: 48px; border: 2px solid var(--q, #444); border-radius: 4px;
  background: #111 center/cover no-repeat; box-shadow: inset 0 0 8px rgba(0,0,0,0.9);
  display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 20px;
}
.slot.empty .slot-icon { border-color: #2a2a2a; opacity: 0.6; }
.slot-text { min-width: 0; }
.slot-name { font-weight: 600; color: var(--q, var(--text)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.slot-meta { font-size: 12px; color: var(--text-dim); }

/* Tooltip */
.tooltip {
  position: fixed; z-index: 1000; width: 320px; max-width: calc(100vw - 16px); padding: 10px 12px;
  background: var(--tt-bg); border: 1px solid var(--tt-border); border-radius: 4px;
  box-shadow: 0 6px 24px rgba(0,0,0,0.8); font-size: 13px; line-height: 1.45; pointer-events: auto;
}
.tooltip .tt-name { font-size: 15px; font-weight: 600; }
.tooltip .tt-ilvl { color: #ffd100; }
.tooltip .tt-row { display: flex; justify-content: space-between; gap: 12px; }
.tooltip .tt-green { color: #1eff00; }
.tooltip .tt-gold { color: #ffd100; }
.tooltip .tt-dim { color: var(--text-dim); }
.tooltip a { display: inline-block; margin-top: 6px; font-size: 12px; }

/* Estados */
.state { padding: 48px 16px; text-align: center; }
.state h2 { color: var(--gold-soft); }
.state.error h2 { color: var(--danger); }
.skeleton { background: linear-gradient(90deg, rgba(255,255,255,0.03), rgba(255,255,255,0.08), rgba(255,255,255,0.03)); background-size: 200% 100%; animation: shimmer 1.4s infinite; }
@keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
.skeleton-slot { height: 56px; }

/* Modal de exportación */
.modal-backdrop { position: fixed; inset: 0; z-index: 900; background: rgba(0,0,0,0.75); display: flex; align-items: center; justify-content: center; padding: 16px; }
.modal { width: min(760px, 100%); max-height: calc(100vh - 32px); display: flex; flex-direction: column; gap: 12px; padding: 20px; }
.modal-head { display: flex; justify-content: space-between; align-items: center; }
.modal-head h2 { margin: 0; color: var(--gold-soft); font-size: 20px; }
.modal-close { background: none; border: 0; color: var(--text-dim); font-size: 22px; cursor: pointer; }
.modal-close:hover { color: var(--gold); }
.format-pick { display: flex; gap: 20px; }
.format-pick label { display: flex; gap: 6px; align-items: center; cursor: pointer; }
.format-pick input { accent-color: var(--gold); }
.modal textarea {
  width: 100%; min-height: 320px; flex: 1; resize: vertical; padding: 12px; background: rgba(0,0,0,0.6); color: var(--text);
  border: 1px solid var(--gold-dim); font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
}
.modal-actions { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
.copied { color: var(--q-uncommon); font-size: 13px; }

@media (max-width: 900px) {
  .doll { grid-template-columns: 1fr; min-height: 0; }
  .doll-render { order: -1; min-height: 320px; }
  .doll-render img { max-height: 380px; }
  .slot.right { flex-direction: row; text-align: left; }
  .doll-bottom .slot { width: 100%; }
}
@media (max-width: 600px) {
  .topbar { padding: 12px 16px; }
  .recent { padding: 8px 16px; }
  .search input { width: calc(50vw - 28px); }
}
```

- [ ] **Step 4: `public/silhouette.svg`**

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400" width="200" height="400">
  <g fill="#1b1a20" stroke="#3a3324" stroke-width="2">
    <circle cx="100" cy="60" r="34"/>
    <path d="M52 110 Q100 92 148 110 L162 240 L138 244 L132 390 L106 390 L100 270 L94 390 L68 390 L62 244 L38 240 Z"/>
  </g>
</svg>
```

- [ ] **Step 5: `components/ItemTooltip.tsx`**

```tsx
"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { EquippedItem } from "@/lib/model";

export default function ItemTooltip({ item, x, y }: { item: EquippedItem; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; visible: boolean }>({ left: x + 16, top: y + 16, visible: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = x + 16;
    let top = y + 16;
    if (left + w > window.innerWidth - 8) left = x - w - 16;
    if (left < 8) left = 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
    setPos({ left, top, visible: true });
  }, [x, y]);

  const color = `var(--q-${item.quality.toLowerCase()}, #fff)`;

  return createPortal(
    <div
      ref={ref}
      className="tooltip"
      role="tooltip"
      style={{ left: pos.left, top: pos.top, visibility: pos.visible ? "visible" : "hidden" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="tt-name" style={{ color }}>{item.name}</div>
      {item.itemLevel !== null && <div className="tt-ilvl">Nivel de objeto {item.itemLevel}</div>}
      {item.binding && <div>{item.binding}</div>}
      <div className="tt-row">
        <span>{item.inventoryType ?? item.slotName}</span>
        <span>{item.itemSubclass ?? ""}</span>
      </div>
      {item.weapon && (
        <>
          <div className="tt-row">
            <span>{item.weapon.damage}</span>
            <span>{item.weapon.speed}</span>
          </div>
          <div>{item.weapon.dps}</div>
        </>
      )}
      {item.armor && <div>{item.armor}</div>}
      {item.stats.map((s) => (
        <div key={s.type + s.display} style={{ color: s.color }}>{s.display}</div>
      ))}
      {item.durability && <div>{item.durability}</div>}
      {item.requiredLevel && <div>{item.requiredLevel}</div>}
      {item.spells.map((sp) => (
        <div key={sp} className="tt-green">{sp}</div>
      ))}
      {item.description && <div className="tt-gold">&ldquo;{item.description}&rdquo;</div>}
      {item.setName && <div className="tt-gold">{item.setName}</div>}
      <a href={item.wowheadUrl} target="_blank" rel="noopener noreferrer">Ver en Wowhead ↗</a>
    </div>,
    document.body,
  );
}
```

- [ ] **Step 6: `components/ItemSlot.tsx`**

```tsx
"use client";
import { useEffect, useRef, useState } from "react";
import type { EquippedItem } from "@/lib/model";
import type { SlotDef } from "@/lib/slots";
import ItemTooltip from "@/components/ItemTooltip";

interface Props {
  def: SlotDef;
  item: EquippedItem | undefined;
  side: "left" | "right" | "bottom";
}

export default function ItemSlot({ def, item, side }: Props) {
  const [tip, setTip] = useState<{ x: number; y: number; pinned: boolean } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!tip?.pinned) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setTip(null);
    };
    document.addEventListener("click", close);
    document.addEventListener("touchstart", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("touchstart", close);
    };
  }, [tip?.pinned]);

  const classes = ["slot", side === "right" ? "right" : "", item ? "has-item" : "empty"].join(" ");

  if (!item) {
    return (
      <div className={classes} aria-label={`${def.label}: vacío`}>
        <div className="slot-icon" />
        <div className="slot-text">
          <div className="slot-meta">{def.label}</div>
        </div>
      </div>
    );
  }

  const q = `var(--q-${item.quality.toLowerCase()}, #fff)`;

  return (
    <button
      ref={ref}
      type="button"
      className={classes}
      style={{ ["--q" as string]: q }}
      aria-label={`${def.label}: ${item.name}`}
      onMouseEnter={(e) => setTip((t) => (t?.pinned ? t : { x: e.clientX, y: e.clientY, pinned: false }))}
      onMouseMove={(e) => setTip((t) => (t && !t.pinned ? { x: e.clientX, y: e.clientY, pinned: false } : t))}
      onMouseLeave={() => setTip((t) => (t?.pinned ? t : null))}
      onFocus={() => {
        const r = ref.current?.getBoundingClientRect();
        if (r) setTip({ x: r.right, y: r.top, pinned: false });
      }}
      onBlur={() => setTip((t) => (t?.pinned ? t : null))}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setTip((t) => (t?.pinned ? null : { x: r.left + r.width / 2, y: r.bottom, pinned: true }));
      }}
    >
      <div className="slot-icon" style={item.iconUrl ? { backgroundImage: `url(${item.iconUrl})` } : undefined}>
        {item.iconUrl ? null : "?"}
      </div>
      <div className="slot-text">
        <div className="slot-name">{item.name}</div>
        <div className="slot-meta">
          {def.label} · ilvl {item.itemLevel ?? "—"}
        </div>
      </div>
      {tip && <ItemTooltip item={item} x={tip.x} y={tip.y} />}
    </button>
  );
}
```

- [ ] **Step 7: `components/PaperDoll.tsx`**

```tsx
"use client";
import type { CharacterView, EquippedItem } from "@/lib/model";
import { LEFT_SLOTS, RIGHT_SLOTS, BOTTOM_SLOTS } from "@/lib/slots";
import ItemSlot from "@/components/ItemSlot";

export function PaperDollSkeleton() {
  const col = (n: number) => Array.from({ length: n }, (_, i) => <div key={i} className="skeleton skeleton-slot" />);
  return (
    <section className="panel doll" aria-busy="true">
      <div className="doll-col">{col(8)}</div>
      <div className="doll-render skeleton" />
      <div className="doll-col">{col(8)}</div>
    </section>
  );
}

export default function PaperDoll({ view, onExport }: { view: CharacterView; onExport: () => void }) {
  const bySlot = new Map<string, EquippedItem>(view.items.map((i) => [i.slot, i]));
  return (
    <section className="panel">
      <div className="doll">
        <div className="doll-col">
          {LEFT_SLOTS.map((d) => <ItemSlot key={d.type} def={d} item={bySlot.get(d.type)} side="left" />)}
        </div>
        <div className="doll-render">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={view.renderUrl ?? "/silhouette.svg"}
            alt={`${view.name} ${view.surname}`}
            onError={(e) => {
              if (!e.currentTarget.src.endsWith("/silhouette.svg")) e.currentTarget.src = "/silhouette.svg";
            }}
          />
        </div>
        <div className="doll-col">
          {RIGHT_SLOTS.map((d) => <ItemSlot key={d.type} def={d} item={bySlot.get(d.type)} side="right" />)}
        </div>
        <div className="doll-bottom">
          {BOTTOM_SLOTS.map((d) => <ItemSlot key={d.type} def={d} item={bySlot.get(d.type)} side="bottom" />)}
        </div>
      </div>
      <div className="doll-footer">
        <div className="avg-ilvl">ilvl medio: {view.averageItemLevel ?? "—"}</div>
        <button type="button" className="btn" onClick={onExport}>Exportar equipo</button>
      </div>
    </section>
  );
}
```

- [ ] **Step 8: `components/CharacterHeader.tsx`**

```tsx
import type { CharacterView } from "@/lib/model";
import { classColor } from "@/lib/classColors";

export default function CharacterHeader({ view }: { view: CharacterView }) {
  return (
    <header className="char-header">
      <h1>{view.name} {view.surname}</h1>
      <p>
        Nivel {view.level} · {view.race} ·{" "}
        <span style={{ color: classColor(view.classId), fontWeight: 600 }}>{view.className}</span>
        {view.guild ? <> · &lsaquo;{view.guild}&rsaquo;</> : null} · {view.factionName}
      </p>
    </header>
  );
}
```

- [ ] **Step 9: `components/SearchForm.tsx` y `components/RecentChips.tsx`**

`components/SearchForm.tsx`:
```tsx
"use client";
import { useState, type FormEvent } from "react";
import { toSlug } from "@/lib/slug";

export default function SearchForm({ onSubmit, busy }: { onSubmit: (slug: string) => void; busy: boolean }) {
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const slug = toSlug(name, surname);
    if (!slug) {
      setError("Nombre y apellido: solo letras, entre 2 y 12 caracteres cada uno.");
      return;
    }
    setError(null);
    onSubmit(slug);
  }

  return (
    <form className="search" onSubmit={submit} noValidate>
      <label>
        Nombre
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="Morwyn" />
      </label>
      <label>
        Apellido
        <input value={surname} onChange={(e) => setSurname(e.target.value)} autoComplete="off" placeholder="Glenwood" />
      </label>
      <button className="btn" type="submit" disabled={busy}>Cargar</button>
      {error && <div className="form-error" role="alert">{error}</div>}
    </form>
  );
}
```

`components/RecentChips.tsx`:
```tsx
"use client";
import type { RecentEntry } from "@/lib/recent";
import { classColor } from "@/lib/classColors";

export default function RecentChips({ items, onSelect }: { items: RecentEntry[]; onSelect: (slug: string) => void }) {
  if (items.length === 0) return null;
  return (
    <nav className="recent" aria-label="Personajes recientes">
      <span>Recientes:</span>
      {items.map((r) => (
        <button key={r.slug} type="button" className="chip" onClick={() => onSelect(r.slug)}>
          <span style={{ color: classColor(r.classId) }}>●</span> {r.name} {r.surname}
        </button>
      ))}
    </nav>
  );
}
```

- [ ] **Step 10: `components/ExportModal.tsx`**

```tsx
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CharacterView } from "@/lib/model";
import { toJson, toMarkdown } from "@/lib/export";

type Format = "markdown" | "json";

export default function ExportModal({ view, onClose }: { view: CharacterView; onClose: () => void }) {
  const [format, setFormat] = useState<Format>("markdown");
  const [copied, setCopied] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const text = useMemo(() => (format === "markdown" ? toMarkdown(view) : toJson(view)), [format, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      areaRef.current?.select();
      document.execCommand("copy");
    }
    setCopied(true);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal panel" role="dialog" aria-modal="true" aria-labelledby="export-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="export-title">Exportar equipo</h2>
          <button className="modal-close" type="button" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="format-pick" role="radiogroup" aria-label="Formato">
          <label>
            <input type="radio" name="fmt" checked={format === "markdown"} onChange={() => setFormat("markdown")} /> Markdown
          </label>
          <label>
            <input type="radio" name="fmt" checked={format === "json"} onChange={() => setFormat("json")} /> JSON
          </label>
        </div>
        <textarea ref={areaRef} readOnly value={text} spellCheck={false} aria-label="Resultado de la exportación" />
        <div className="modal-actions">
          {copied && <span className="copied" role="status">¡Copiado!</span>}
          <button className="btn" type="button" onClick={copy}>Copiar</button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 11: `components/Armory.tsx`**

```tsx
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CharacterView } from "@/lib/model";
import { isValidSlug } from "@/lib/slug";
import { addRecent, loadRecent, saveRecent, safeLocalStorage, type RecentEntry } from "@/lib/recent";
import SearchForm from "@/components/SearchForm";
import RecentChips from "@/components/RecentChips";
import CharacterHeader from "@/components/CharacterHeader";
import PaperDoll, { PaperDollSkeleton } from "@/components/PaperDoll";
import ExportModal from "@/components/ExportModal";

type State =
  | { kind: "idle" }
  | { kind: "loading"; slug: string }
  | { kind: "ready"; view: CharacterView }
  | { kind: "error"; slug: string; reason: "not_found" | "upstream" | "other" };

function displayName(slug: string): string {
  return slug.split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
}

export default function Armory() {
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [recent, setRecent] = useState<RecentEntry[]>([]);
  const [exporting, setExporting] = useState(false);
  const requestId = useRef(0);

  useEffect(() => setRecent(loadRecent(safeLocalStorage())), []);

  const load = useCallback(
    async (slug: string) => {
      const id = ++requestId.current;
      setState({ kind: "loading", slug });
      if (params.get("c") !== slug) router.replace(`/?c=${encodeURIComponent(slug)}`, { scroll: false });
      try {
        const res = await fetch(`/api/character/${encodeURIComponent(slug)}`);
        if (id !== requestId.current) return;
        if (!res.ok) {
          const reason = res.status === 404 ? "not_found" : res.status === 502 ? "upstream" : "other";
          setState({ kind: "error", slug, reason });
          return;
        }
        const view = (await res.json()) as CharacterView;
        setState({ kind: "ready", view });
        setRecent((prev) => {
          const next = addRecent(prev, {
            slug: view.slug, name: view.name, surname: view.surname, className: view.className, classId: view.classId,
          });
          saveRecent(safeLocalStorage(), next);
          return next;
        });
      } catch {
        if (id === requestId.current) setState({ kind: "error", slug, reason: "upstream" });
      }
    },
    [params, router],
  );

  const initial = params.get("c");
  useEffect(() => {
    if (initial && isValidSlug(initial) && state.kind === "idle") load(initial);
  }, [initial, load, state.kind]);

  return (
    <>
      <div className="topbar">
        <div className="brand">
          WoW Forever<span>Armería</span>
        </div>
        <SearchForm onSubmit={load} busy={state.kind === "loading"} />
      </div>
      <RecentChips items={recent} onSelect={load} />
      <main>
        {state.kind === "idle" && (
          <div className="state panel">
            <h2>Busca a tu personaje</h2>
            <p>Introduce nombre y apellido (en Forever no hay reinos) y pulsa Cargar.</p>
          </div>
        )}
        {state.kind === "loading" && <PaperDollSkeleton />}
        {state.kind === "error" && (
          <div className="state error panel">
            {state.reason === "not_found" ? (
              <>
                <h2>No encontramos a {displayName(state.slug)}</h2>
                <p>Recuerda que un personaje aparece en la API a partir de nivel 10 y después de cerrar sesión.</p>
              </>
            ) : (
              <>
                <h2>La API de Blizzard no responde ahora mismo</h2>
                <button className="btn-ghost" type="button" onClick={() => load(state.slug)}>Reintentar</button>
              </>
            )}
          </div>
        )}
        {state.kind === "ready" && (
          <>
            <CharacterHeader view={state.view} />
            <PaperDoll view={state.view} onExport={() => setExporting(true)} />
            {exporting && <ExportModal view={state.view} onClose={() => setExporting(false)} />}
          </>
        )}
      </main>
    </>
  );
}
```

- [ ] **Step 12: Typecheck, tests y build**

Run: `npm run typecheck && npm test && npm run build`
Expected: sin errores de tipos, todos los tests en PASS y build de Next.js completado (`Route (app)` con `/` y `ƒ /api/character/[slug]`).

- [ ] **Step 13: Verificación visual en el navegador**

Run: `npx next start -p 3000` (en segundo plano). Con el navegador (claude-in-chrome), abrir `http://localhost:3000/?c=morwyn-glenwood` y comprobar:
1. Se ven el render, la cabecera "Morwyn Glenwood" y "Nivel 25 · Humano · Mago (azul claro) · ‹La Mancomunidad› · Alianza".
2. Los 14 objetos están en su hueco, con icono, color de calidad e ilvl; Cabeza, Tabardo, Abalorios y Mano secundaria se ven vacíos.
3. Hover sobre "Togas de Arugal" → tooltip con "Nivel de objeto", "46 armadura" y estadísticas verdes.
4. "Exportar equipo" → Markdown por defecto, cambio a JSON, "Copiar" → "¡Copiado!".
5. Buscar "Noexiste Nadie" → mensaje de no encontrado.
6. Recargar → aparece el chip "Morwyn Glenwood" en Recientes.
7. Ventana a 390 px de ancho: una columna, sin scroll horizontal.
Compararlo con la web oficial y ajustar las variables de `:root` si hace falta. Parar el servidor.

- [ ] **Step 14: Commit**

```bash
git add app components public
git commit -m "feat: interfaz de armería con paper doll, tooltips y exportación"
```

---

### Task 10: Docker y README

**Files:**
- Create: `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `README.md`, `public/.gitkeep` (si `public/` quedara vacío; ya contiene `silhouette.svg`)

**Interfaces:**
- Consumes: `npm run build` con `output: "standalone"` (Task 1), `.env` (Task 1)
- Produces: `docker compose up --build` → http://localhost:3000

- [ ] **Step 1: `.dockerignore`**

```
node_modules
.next
data
.env
.git
docs
tests
```

- [ ] **Step 2: `Dockerfile`**

```dockerfile
FROM node:22-alpine AS deps
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 DATA_DIR=/app/data
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN mkdir -p /app/data
EXPOSE 3000
CMD ["node", "server.js"]
```

- [ ] **Step 3: `docker-compose.yml`**

```yaml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    env_file: .env
    environment:
      DATA_DIR: /app/data
    volumes:
      - ./data:/app/data
    restart: unless-stopped
```

- [ ] **Step 4: `README.md`**

```md
# Armería WoW Forever

Visor de personajes de World of Warcraft: Forever al estilo de la Armería: render, equipo con tooltips y exportación a Markdown/JSON.

## Arranque

1. Copia `.env.example` a `.env` y rellena `BLIZZARD_CLIENT_ID` y `BLIZZARD_CLIENT_SECRET` (https://develop.battle.net).
2. `docker compose up --build`
3. Abre http://localhost:3000 e introduce nombre y apellido (por ejemplo, Morwyn Glenwood).

## Desarrollo

- `npm install`, `npm run dev`, `npm test`, `npm run typecheck`
- Caché SQLite en `data/cache.sqlite` (borrarla fuerza a recargar los datos).

## Notas

- La API de Forever no está documentada oficialmente. Desde finales de noviembre de 2026 no devuelve el nivel de objeto, así que el ilvl y los iconos se obtienen de los tooltips de Wowhead.
- Un personaje aparece en la API a partir de nivel 10 y después de cerrar sesión.
```

- [ ] **Step 5: Construir y verificar**

```bash
docker compose up --build -d
sleep 10
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/
curl -s localhost:3000/api/character/morwyn-glenwood | head -c 200; echo
ls data/
docker compose logs --tail 20 app
```
Expected: `200`; JSON que empieza por `{"slug":"morwyn-glenwood"`; `data/` contiene `cache.sqlite`; logs sin errores (en particular, sin fallo al cargar `better-sqlite3`). Repetir en el navegador los puntos 1–4 de la Task 9 Step 13 contra el contenedor.

- [ ] **Step 6: Commit**

```bash
git add Dockerfile docker-compose.yml .dockerignore README.md
git commit -m "chore: Docker Compose y README"
```
