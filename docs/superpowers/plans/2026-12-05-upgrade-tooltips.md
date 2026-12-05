# Upgrade Tooltips & "How to get it" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Mejoras tab, show a full Spanish item tooltip on hover/tap for each suggestion, and a short "how to get it" line per source (drop with dungeon info, crafting with reagents, other).

**Architecture:** Wowhead Spanish tooltips (`?locale=6`) are converted server-side into structured lines (never raw HTML) and served by `GET /api/item/[id]/tooltip` with a permanent cache. A curated dungeon list (zone id + English boss names) is joined at catalog-download time with Wowhead zone tooltips (Spanish name, levels, location) stored in a new `zones` table; the engine attaches zone info to drop sources and reagents to craft sources.

**Tech Stack:** Next.js 15.5 App Router, React 19, TypeScript 5.9, better-sqlite3, vitest 3.

**Spec:** `docs/superpowers/specs/2026-12-05-upgrade-tooltips-design.md`

## Global Constraints

- Branch `feature/upgrade-tooltips` (based on `feature/mejoras`). Commit messages, code identifiers, code comments, test descriptions and log messages in **English**. User-facing UI text stays in **Spanish**.
- Never send Wowhead HTML to the client; only `TooltipLine[]` plain text.
- Tooltip cache key `wh:tt-es:v1:{id}` in `cache.sqlite`, no TTL, successes only.
- Zone tooltip fetches: at most 4 concurrent; a failed zone is logged and skipped (never aborts the download).
- No new dependencies. Never print secrets.
- Deviation from spec (accepted, keeps existing call sites working): `replaceAll(items, recipes, downloadedAt, zones = [])` — zones is an optional 4th parameter instead of the 3rd.

## File map

| File | Responsibility |
|---|---|
| `lib/wowhead/tooltipLines.ts` | `TooltipLine`, `tooltipLines(html)` (pure) |
| `lib/wowhead/tooltip.ts` | + `fetchWowheadTooltip(kind, id, opts)`; `fetchTooltipJson` delegates to it |
| `lib/wowhead/itemTooltip.ts` | `loadItemTooltipLines(id, deps)` (cache + fetch + convert) |
| `app/api/item/[id]/tooltip/route.ts` | GET route |
| `lib/server.ts` | + `getTooltipService()`; catalog download wires `fetchZone` |
| `lib/dungeons/dungeons.ts` | curated `DUNGEONS` |
| `lib/wowhead/zone.ts` | `ZoneInfo`, `parseZoneTooltip(id, json)` |
| `lib/catalog/store.ts` | `zones` table, `zones()`, `replaceAll(..., zones)` |
| `lib/catalog/download.ts` | `zones` phase via optional `fetchZone` |
| `lib/catalog/job.ts` | passes zones to the store |
| `lib/upgrades/engine.ts`, `lib/upgrades/service.ts` | richer `Source` (zone, reagents) |
| `components/WowheadTooltip.tsx`, `components/UpgradeCard.tsx`, `components/CatalogStatus.tsx`, `app/globals.css` | UI |

---

### Task 1: Tooltip lines, fetch helper and tooltip API

**Files:**
- Create: `lib/wowhead/tooltipLines.ts`, `lib/wowhead/itemTooltip.ts`, `app/api/item/[id]/tooltip/route.ts`
- Modify: `lib/wowhead/tooltip.ts`, `lib/server.ts`
- Test: `tests/tooltipLines.test.ts`, `tests/itemTooltip.test.ts`

**Interfaces:**
- Produces:
  - `type TooltipTone = "q0" | "q1" | "q2" | "q3" | "q4" | "q5" | "q6" | "q7" | "green" | "gold" | "dim" | "normal"`
  - `interface TooltipLine { left: string; right?: string; tone: TooltipTone }`
  - `tooltipLines(html: string): TooltipLine[]`
  - `fetchWowheadTooltip(kind: "item" | "zone", id: number, opts?: { locale?: "es"; fetchFn?: typeof fetch }): Promise<unknown | null>`
  - `loadItemTooltipLines(id: number, deps: { cache: Cache; fetchFn?: typeof fetch }): Promise<TooltipLine[] | null>`
  - `isValidItemId(raw: string): number | null` (exported from `lib/wowhead/itemTooltip.ts`)
  - `getTooltipService(): { lines: (id: number) => Promise<TooltipLine[] | null> }` in `lib/server.ts`

- [ ] **Step 1: Failing test `tests/tooltipLines.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { tooltipLines } from "@/lib/wowhead/tooltipLines";
import grasp from "./fixtures/tooltips-es/6460.json";
import benediction from "./fixtures/tooltips-es/289296.json";
import dagger from "./fixtures/tooltips-es/3108.json";
import branch from "./fixtures/tooltips-es/9769.json";

describe("tooltipLines", () => {
  it("converts a drop item (quality name, two-column row, coins, drop lines)", () => {
    expect(tooltipLines(grasp.tooltip)).toEqual([
      { left: "Garra de Cobrahn", tone: "q3" },
      { left: "Nivel de objeto 22", tone: "normal" },
      { left: "Se liga al recogerlo", tone: "normal" },
      { left: "Cintura", right: "Malla", tone: "normal" },
      { left: "107 armadura", tone: "normal" },
      { left: "+7 fuerza", tone: "normal" },
      { left: "+3 agilidad", tone: "normal" },
      { left: "Durabilidad 35 / 35", tone: "normal" },
      { left: "Necesitas ser de nivel 17", tone: "normal" },
      { left: "Precio de venta: 6p 77c", tone: "dim" },
      { left: "Botín de: Lord Cobrahn", tone: "gold" },
      { left: "Probabilidad de Botín: 30.43%", tone: "gold" },
    ]);
  });

  it("handles weapon rows, class restriction and green equip/use lines", () => {
    const lines = tooltipLines(benediction.tooltip);
    expect(lines).toContainEqual({ left: "72 - 108 Daño", right: "Velocidad 3.00", tone: "normal" });
    expect(lines).toContainEqual({ left: "+12 resistencia a Sombras", tone: "normal" });
    expect(lines).toContainEqual({ left: "Clases: Sacerdote", tone: "normal" });
    expect(lines).toContainEqual({ left: "Uso: Invoca a Anatema. (1 Min Reutilización)", tone: "green" });
    expect(lines.filter((l) => l.tone === "green" && l.left.startsWith("Equipar:"))).toHaveLength(2);
  });

  it("thrown weapon without sell-price ambiguity", () => {
    const lines = tooltipLines(dagger.tooltip);
    expect(lines[0]).toEqual({ left: "Daga arrojadiza pesada", tone: "q1" });
    expect(lines).toContainEqual({ left: "Precio de venta: 15p 18c", tone: "dim" });
  });

  it("green-quality name is a quality tone; empty right column is omitted; entities decoded", () => {
    const lines = tooltipLines(branch.tooltip);
    expect(lines[0]).toEqual({ left: "Rama de tejido verde", tone: "q2" });
    expect(lines).toContainEqual({ left: "Sostener con la mano izquierda", tone: "normal" });
    expect(lines).toContainEqual({ left: "<Encantamiento aleatorio>", tone: "green" });
  });

  it("never returns markup", () => {
    for (const f of [grasp, benediction, dagger, branch]) {
      for (const l of tooltipLines(f.tooltip)) {
        expect(l.left).not.toMatch(/<\/?[a-z]/i);
        expect(l.right ?? "").not.toMatch(/<\/?[a-z]/i);
      }
    }
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `npx vitest run tests/tooltipLines.test.ts` (module missing).

- [ ] **Step 3: Implement `lib/wowhead/tooltipLines.ts`**

```ts
export type TooltipTone = "q0" | "q1" | "q2" | "q3" | "q4" | "q5" | "q6" | "q7" | "green" | "gold" | "dim" | "normal";
export interface TooltipLine { left: string; right?: string; tone: TooltipTone }

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&nbsp;": " ", "&quot;": '"', "&#39;": "'" };
const COIN: Record<string, string> = { gold: "o", silver: "p", copper: "c" };
const ROW_START = "\u0001";
const ROW_SPLIT = "\u0002";

const decode = (s: string) => s.replace(/&(lt|gt|amp|nbsp|quot|#39);/g, (m) => ENTITIES[m]);
const clean = (s: string) => decode(s.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();

function toneOf(html: string): TooltipTone {
  const name = html.match(/<b class="q(\d)"/);
  if (name) return `q${name[1]}` as TooltipTone;
  if (/class="q2"/.test(html)) return "green";
  if (/whtt-(droppedby|dropchance)/.test(html)) return "gold";
  if (/whtt-sellprice/.test(html)) return "dim";
  return "normal";
}

/** Converts Wowhead tooltip HTML into plain structured lines (no markup ever leaves this function). */
export function tooltipLines(html: string): TooltipLine[] {
  const s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<span class="money(gold|silver|copper)">(\d+)<\/span>/g, (_, k: string, n: string) => `${n}${COIN[k]}`)
    .replace(
      /<table width="100%"><tr>\s*<td>([\s\S]*?)<\/td>\s*<th>([\s\S]*?)<\/th>\s*<\/tr><\/table>/g,
      (_, a: string, b: string) => `${ROW_START}${a}${ROW_SPLIT}${b}${ROW_START}`,
    );
  const lines: TooltipLine[] = [];
  for (const raw of s.split(/(\u0001[^\u0001]*\u0001)|<br\s*\/?>|(?=<div\b)|<\/div>|<\/td>|<\/table>/)) {
    if (!raw) continue;
    if (raw.startsWith(ROW_START)) {
      const [a, b = ""] = raw.slice(1, -1).split(ROW_SPLIT);
      const right = clean(b);
      lines.push(right ? { left: clean(a), right, tone: "normal" } : { left: clean(a), tone: "normal" });
      continue;
    }
    const text = clean(raw);
    if (text) lines.push({ left: text, tone: toneOf(raw) });
  }
  return lines;
}
```

- [ ] **Step 4: Run, expect PASS** — `npx vitest run tests/tooltipLines.test.ts`.

- [ ] **Step 5: `fetchWowheadTooltip` in `lib/wowhead/tooltip.ts`** — replace the body of `fetchTooltipJson` so it delegates:

```ts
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
```

- [ ] **Step 6: Failing test `tests/itemTooltip.test.ts`**

```ts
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
```

- [ ] **Step 7: Run, expect FAIL.**

- [ ] **Step 8: Implement `lib/wowhead/itemTooltip.ts`**

```ts
import type { Cache } from "@/lib/cache";
import { fetchWowheadTooltip } from "@/lib/wowhead/tooltip";
import { tooltipLines, type TooltipLine } from "@/lib/wowhead/tooltipLines";

/** Bump the version when tooltipLines output changes. */
const KEY = (id: number) => `wh:tt-es:v1:${id}`;

export function isValidItemId(raw: string): number | null {
  return /^[1-9]\d{0,6}$/.test(raw) ? Number(raw) : null;
}

export async function loadItemTooltipLines(
  id: number,
  deps: { cache: Cache; fetchFn?: typeof fetch },
): Promise<TooltipLine[] | null> {
  const hit = deps.cache.get<TooltipLine[]>(KEY(id));
  if (hit) return hit;
  const json = await fetchWowheadTooltip("item", id, { locale: "es", fetchFn: deps.fetchFn });
  const html = json && typeof json === "object" ? (json as { tooltip?: unknown }).tooltip : null;
  if (typeof html !== "string") return null;
  const lines = tooltipLines(html);
  if (lines.length === 0) return null;
  deps.cache.set(KEY(id), lines, null);
  return lines;
}
```

- [ ] **Step 9: `getTooltipService` in `lib/server.ts`** (reuse the `cache.sqlite` path; do not change existing functions):

```ts
import { loadItemTooltipLines } from "@/lib/wowhead/itemTooltip";
import type { TooltipLine } from "@/lib/wowhead/tooltipLines";

let tooltipService: { lines: (id: number) => Promise<TooltipLine[] | null> } | null = null;

export function getTooltipService(): { lines: (id: number) => Promise<TooltipLine[] | null> } {
  if (!tooltipService) {
    const cfg = loadConfig();
    const cache = createCache(path.join(cfg.dataDir, "cache.sqlite"));
    tooltipService = { lines: (id) => loadItemTooltipLines(id, { cache }) };
  }
  return tooltipService;
}
```

- [ ] **Step 10: Route `app/api/item/[id]/tooltip/route.ts`**

```ts
import { NextResponse } from "next/server";
import { isValidItemId } from "@/lib/wowhead/itemTooltip";
import { getTooltipService } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = isValidItemId((await params).id);
  if (id === null) return NextResponse.json({ error: "invalid_id" }, { status: 400 });
  try {
    const lines = await getTooltipService().lines(id);
    if (!lines) return NextResponse.json({ error: "upstream" }, { status: 502 });
    return NextResponse.json({ id, lines });
  } catch (err) {
    console.error("[api/item/tooltip]", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
```

- [ ] **Step 11: Verify** — `npx vitest run tests/tooltipLines.test.ts tests/itemTooltip.test.ts tests/wowhead.test.ts && npm test && npm run typecheck` → all PASS, clean.

- [ ] **Step 12: Commit** — `git add lib/wowhead/tooltipLines.ts lib/wowhead/itemTooltip.ts lib/wowhead/tooltip.ts lib/server.ts "app/api/item/[id]/tooltip/route.ts" tests/tooltipLines.test.ts tests/itemTooltip.test.ts` then `git commit -m "feat: add Spanish item tooltip lines API"`.

---

### Task 2: Curated dungeons, zone parsing and zones in the catalog

**Files:**
- Create: `lib/dungeons/dungeons.ts`, `lib/wowhead/zone.ts`
- Modify: `lib/catalog/store.ts`, `lib/catalog/download.ts`, `lib/catalog/job.ts`, `lib/server.ts`, `components/CatalogStatus.tsx` (phase label only)
- Test: `tests/dungeons.test.ts`, `tests/zone.test.ts`, and extend `tests/catalogStore.test.ts`, `tests/catalogDownload.test.ts`, `tests/catalogJob.test.ts`

**Interfaces:**
- Consumes: `fetchWowheadTooltip` (Task 1).
- Produces:
  - `DUNGEONS: { zoneId: number; bosses: string[] }[]`
  - `interface ZoneInfo { id: number; name: string; type: string | null; levels: string | null; territory: string | null; location: string | null }`
  - `parseZoneTooltip(id: number, json: unknown): ZoneInfo | null`
  - Store: `zones(): Map<number, ZoneInfo>`; `replaceAll(items, recipes, downloadedAt, zones?: ZoneInfo[])`
  - Download: `DownloadDeps.fetchZone?: (id: number) => Promise<unknown | null>`; `Phase` gains `"zones"`; result `{ items, recipes, zones: ZoneInfo[] }`
  - Job: `run` resolves `{ items, recipes, zones? }` and the job calls `replaceAll(items, recipes, at, zones ?? [])`.

- [ ] **Step 1: `lib/dungeons/dungeons.ts`** (exact content)

```ts
/** Curated dungeons and raids: Wowhead zone id + boss names exactly as they appear in English "Dropped by" lines. */
export const DUNGEONS: { zoneId: number; bosses: string[] }[] = [
  { zoneId: 2437, bosses: ["Oggleflint", "Taragaman the Hungerer", "Jergosh the Invoker", "Bazzalan"] }, // Ragefire Chasm
  { zoneId: 718, bosses: ["Lady Anacondra", "Lord Cobrahn", "Kresh", "Lord Pythas", "Skum", "Lord Serpentis", "Verdan the Everliving", "Mutanus the Devourer", "Deviate Faerie Dragon"] }, // Wailing Caverns
  { zoneId: 1581, bosses: ["Rhahk'Zor", "Miner Johnson", "Sneed's Shredder", "Sneed", "Gilnid", "Mr. Smite", "Captain Greenskin", "Edwin VanCleef", "Cookie"] }, // Deadmines
  { zoneId: 209, bosses: ["Rethilgore", "Razorclaw the Butcher", "Baron Silverlaine", "Commander Springvale", "Odo the Blindwatcher", "Fenrus the Devourer", "Wolf Master Nandos", "Archmage Arugal", "Deathsworn Captain"] }, // Shadowfang Keep
  { zoneId: 719, bosses: ["Ghamoo-ra", "Lady Sarevess", "Gelihast", "Lorgus Jett", "Baron Aquanis", "Twilight Lord Kelris", "Old Serra'kis", "Aku'mai"] }, // Blackfathom Deeps
  { zoneId: 717, bosses: ["Targorr the Dread", "Kam Deepfury", "Hamhock", "Bazil Thredd", "Dextren Ward", "Bruegal Ironknuckle"] }, // The Stockade
  { zoneId: 721, bosses: ["Grubbis", "Viscous Fallout", "Electrocutioner 6000", "Crowd Pummeler 9-60", "Dark Iron Ambassador", "Mekgineer Thermaplugg", "Techbot"] }, // Gnomeregan
  { zoneId: 491, bosses: ["Roogug", "Aggem Thorncurse", "Death Speaker Jargba", "Overlord Ramtusk", "Agathelos the Raging", "Blind Hunter", "Charlga Razorflank", "Earthcaller Halmgar"] }, // Razorfen Kraul
  { zoneId: 796, bosses: ["Interrogator Vishas", "Bloodmage Thalnos", "Houndmaster Loksey", "Arcanist Doan", "Herod", "High Inquisitor Fairbanks", "Scarlet Commander Mograine", "High Inquisitor Whitemane", "Azshir the Sleepless", "Fallen Champion", "Ironspine", "Scorn"] }, // Scarlet Monastery
  { zoneId: 722, bosses: ["Tuten'kash", "Mordresh Fire Eye", "Glutton", "Ragglesnout", "Amnennar the Coldbringer", "Plaguemaw the Rotting"] }, // Razorfen Downs
  { zoneId: 1337, bosses: ["Revelosh", "Baelog", "Ironaya", "Obsidian Sentinel", "Ancient Stone Keeper", "Galgann Firehammer", "Grimlok", "Archaedas"] }, // Uldaman
  { zoneId: 1176, bosses: ["Antu'sul", "Theka the Martyr", "Witch Doctor Zum'rah", "Nekrum Gutchewer", "Shadowpriest Sezz'ziz", "Sergeant Bly", "Hydromancer Velratha", "Gahz'rilla", "Chief Ukorz Sandscalp", "Ruuzlu", "Zerillis", "Sandarr Dunereaver"] }, // Zul'Farrak
  { zoneId: 2100, bosses: ["Noxxion", "Razorlash", "Lord Vyletongue", "Celebras the Cursed", "Landslide", "Tinkerer Gizlock", "Rotgrip", "Princess Theradras", "Meshlok the Harvester"] }, // Maraudon
  { zoneId: 1477, bosses: ["Atal'alarion", "Dreamscythe", "Weaver", "Jammal'an the Prophet", "Ogom the Wretched", "Morphaz", "Hazzas", "Avatar of Hakkar", "Shade of Eranikus", "Spawn of Hakkar"] }, // Sunken Temple
  { zoneId: 1584, bosses: ["Lord Roccor", "High Interrogator Gerstahn", "Houndmaster Grebmar", "Pyromancer Loregrain", "Lord Incendius", "Warder Stilgiss", "Verek", "Fineous Darkvire", "Bael'Gar", "General Angerforge", "Golem Lord Argelmach", "Hurley Blackbreath", "Phalanx", "Ribbly Screwspigot", "Plugger Spazzring", "Ambassador Flamelash", "Panzor the Invincible", "Magmus", "Emperor Dagran Thaurissan", "Princess Moira Bronzebeard", "Gorosh the Dervish", "Grizzle", "Eviscerator", "Ok'thor the Breaker", "Anub'shiah", "Hedrum the Creeper"] }, // Blackrock Depths
  { zoneId: 1583, bosses: ["Highlord Omokk", "Shadow Hunter Vosh'gajin", "War Master Voone", "Mother Smolderweb", "Urok Doomhowl", "Quartermaster Zigris", "Halycon", "Gizrul the Slavener", "Overlord Wyrmthalak", "Bannok Grimaxe", "Spirestone Butcher", "Spirestone Battle Lord", "Spirestone Lord Magus", "Ghok Bashguud", "Crystal Fang", "Burning Felguard", "Pyroguard Emberseer", "Solakar Flamewreath", "Jed Runewatcher", "Goraluk Anvilcrack", "Warchief Rend Blackhand", "Gyth", "The Beast", "General Drakkisath", "Lord Valthalak"] }, // Blackrock Spire
  { zoneId: 2557, bosses: ["Zevrim Thornhoof", "Hydrospawn", "Lethtendris", "Alzzin the Wildshaper", "Isalien", "Tendris Warpwood", "Illyanna Ravenoak", "Magister Kalendris", "Immol'thar", "Prince Tortheldrin", "Guard Mol'dar", "Stomper Kreeg", "Guard Fengus", "Guard Slip'kik", "Captain Kromcrush", "Cho'Rush the Observer", "King Gordok", "Pusillin", "Lord Hel'nurath", "Tsu'zee"] }, // Dire Maul
  { zoneId: 2057, bosses: ["Kirtonos the Herald", "Jandice Barov", "Rattlegore", "Marduk Blackpool", "Vectus", "Ras Frostwhisper", "Instructor Malicia", "Doctor Theolen Krastinov", "Lorekeeper Polkelt", "The Ravenian", "Lord Alexei Barov", "Lady Illucia Barov", "Darkmaster Gandling", "Death Knight Darkreaver", "Kormok"] }, // Scholomance
  { zoneId: 2017, bosses: ["Fras Siabi", "The Unforgiven", "Timmy the Cruel", "Malor the Zealous", "Cannon Master Willey", "Archivist Galford", "Balnazzar", "Magistrate Barthilas", "Nerub'enkan", "Baroness Anastari", "Maleki the Pallid", "Ramstein the Gorger", "Baron Rivendare", "Hearthsinger Forresten", "Postmaster Malown", "Stonespine", "Skul", "Balzaphon", "Black Guard Swordsmith", "Sothos", "Jarien"] }, // Stratholme
  { zoneId: 2717, bosses: ["Lucifron", "Magmadar", "Gehennas", "Garr", "Shazzrah", "Baron Geddon", "Golemagg the Incinerator", "Sulfuron Harbinger", "Majordomo Executus", "Ragnaros"] }, // Molten Core
  { zoneId: 2159, bosses: ["Onyxia"] }, // Onyxia's Lair
  { zoneId: 2677, bosses: ["Razorgore the Untamed", "Vaelastrasz the Corrupt", "Broodlord Lashlayer", "Firemaw", "Ebonroc", "Flamegor", "Chromaggus", "Nefarian"] }, // Blackwing Lair
  { zoneId: 1977, bosses: ["High Priestess Jeklik", "High Priest Venoxis", "High Priestess Mar'li", "Bloodlord Mandokir", "Gri'lek", "Hazza'rah", "Renataki", "Wushoolay", "Gahz'ranka", "High Priest Thekal", "High Priestess Arlokk", "Jin'do the Hexxer", "Hakkar"] }, // Zul'Gurub
  { zoneId: 3429, bosses: ["Kurinnaxx", "General Rajaxx", "Moam", "Buru the Gorger", "Ayamiss the Hunter", "Ossirian the Unscarred"] }, // Ruins of Ahn'Qiraj
  { zoneId: 3428, bosses: ["The Prophet Skeram", "Lord Kri", "Princess Yauj", "Vem", "Battleguard Sartura", "Fankriss the Unyielding", "Viscidus", "Princess Huhuran", "Emperor Vek'lor", "Emperor Vek'nilash", "Ouro", "C'Thun"] }, // Ahn'Qiraj Temple
  { zoneId: 3456, bosses: ["Anub'Rekhan", "Grand Widow Faerlina", "Maexxna", "Noth the Plaguebringer", "Heigan the Unclean", "Loatheb", "Instructor Razuvious", "Gothik the Harvester", "Patchwerk", "Grobbulus", "Gluth", "Thaddius", "Sapphiron", "Kel'Thuzad"] }, // Naxxramas
];
```

- [ ] **Step 2: Failing tests**

`tests/dungeons.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { DUNGEONS } from "@/lib/dungeons/dungeons";

const EXPECTED_IDS = [2437, 718, 1581, 209, 719, 717, 721, 491, 796, 722, 1337, 1176, 2100, 1477, 1584, 1583, 2557, 2057, 2017, 2717, 2159, 2677, 1977, 3429, 3428, 3456];

describe("DUNGEONS", () => {
  it("has the 26 verified zone ids, without duplicates", () => {
    expect(DUNGEONS.map((d) => d.zoneId)).toEqual(EXPECTED_IDS);
  });
  it("has no boss listed twice", () => {
    const all = DUNGEONS.flatMap((d) => d.bosses);
    expect(new Set(all).size).toBe(all.length);
  });
  it("knows Lord Cobrahn is in Wailing Caverns", () => {
    expect(DUNGEONS.find((d) => d.bosses.includes("Lord Cobrahn"))?.zoneId).toBe(718);
  });
});
```

`tests/zone.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { parseZoneTooltip } from "@/lib/wowhead/zone";
import wailing from "./fixtures/wowhead/zone-718-es.json";

const tt = (body: string) => ({ name: "X", tooltip: `<table><tr><td><b>X</b></td></tr></table><table><tr><td>${body}</td></tr></table>` });

describe("parseZoneTooltip", () => {
  it("parses a dungeon", () => {
    expect(parseZoneTooltip(718, wailing)).toEqual({
      id: 718, name: "Cuevas de los Lamentos", type: "Mazmorra", levels: "17-27", territory: "Horda", location: "Los Baldíos",
    });
  });
  it("raid without location and zone without level", () => {
    expect(parseZoneTooltip(3456, tt("Nivel 60<br>Tipo: Banda<br>Territorio: En disputa"))).toMatchObject({
      levels: "60", type: "Banda", territory: "En disputa", location: null,
    });
    expect(parseZoneTooltip(2159, tt("Tipo: Zona<br>Territorio: En disputa<br>Lugar: Marjal Revolcafango"))).toMatchObject({
      levels: null, type: "Zona", location: "Marjal Revolcafango",
    });
  });
  it("null for invalid input", () => {
    expect(parseZoneTooltip(1, null)).toBeNull();
    expect(parseZoneTooltip(1, { tooltip: "x" })).toBeNull();
  });
});
```

Also add to `tests/catalogStore.test.ts` (new `it` blocks inside the existing describe):

```ts
  it("stores and returns zones; replaceAll without zones clears them", () => {
    const s = createCatalogStore(":memory:");
    const zone = { id: 718, name: "Cuevas de los Lamentos", type: "Mazmorra", levels: "17-27", territory: "Horda", location: "Los Baldíos" };
    s.replaceAll([item(1)], [], "2026-12-05T10:00:00.000Z", [zone]);
    expect(s.zones().get(718)).toEqual(zone);
    s.replaceAll([item(1)], [], "2026-12-06T10:00:00.000Z");
    expect(s.zones().size).toBe(0);
  });
```

Add to `tests/catalogDownload.test.ts` (inside the main describe, reusing that file's `makeClient` helper):

```ts
  it("downloads zone tooltips for the curated dungeons; a failed zone is logged and skipped", async () => {
    const client = makeClient();
    const log = vi.fn();
    const fetchZone = vi.fn(async (id: number) =>
      id === 718 ? { name: "Cuevas de los Lamentos", tooltip: "<table><tr><td>Nivel 17-27<br>Tipo: Mazmorra</td></tr></table>" } : null,
    );
    const progress = vi.fn();
    const { zones } = await downloadCatalog({ client, fetchTooltip: async () => null, fetchZone, maxLevel: 1, log, onProgress: progress });
    expect(fetchZone).toHaveBeenCalledTimes(26);
    expect(zones).toEqual([{ id: 718, name: "Cuevas de los Lamentos", type: "Mazmorra", levels: "17-27", territory: null, location: null }]);
    expect(log).toHaveBeenCalledWith("zone 2437 unavailable");
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: "zones", total: 26 }));
  });

  it("skips the zones phase when no fetchZone is given", async () => {
    const { zones } = await downloadCatalog({ client: makeClient(), fetchTooltip: async () => null, maxLevel: 1, log: vi.fn() });
    expect(zones).toEqual([]);
  });
```

Add to `tests/catalogJob.test.ts` a test that `run` resolving `{ items: [item], recipes: [], zones: [zone] }` ends with `store.zones().get(zone.id)` equal to the zone.

- [ ] **Step 3: Run, expect FAIL.**

- [ ] **Step 4: Implement `lib/wowhead/zone.ts`**

```ts
export interface ZoneInfo {
  id: number; name: string; type: string | null; levels: string | null; territory: string | null; location: string | null;
}

/** Parses a Spanish Wowhead zone tooltip ("Nivel 17-27", "Tipo: …", "Territorio: …", "Lugar: …"). */
export function parseZoneTooltip(id: number, json: unknown): ZoneInfo | null {
  if (!json || typeof json !== "object") return null;
  const o = json as { name?: unknown; tooltip?: unknown };
  if (typeof o.name !== "string" || typeof o.tooltip !== "string") return null;
  const text = o.tooltip.replace(/<br\s*\/?>|<\/(td|th|tr|table)>/gi, "\n").replace(/<[^>]*>/g, "");
  const field = (label: string) => text.match(new RegExp(`^\\s*${label}:\\s*(.+?)\\s*$`, "m"))?.[1] ?? null;
  return {
    id,
    name: o.name,
    type: field("Tipo"),
    levels: text.match(/^\s*Nivel\s+(\d+(?:-\d+)?)\s*$/m)?.[1] ?? null,
    territory: field("Territorio"),
    location: field("Lugar"),
  };
}
```

- [ ] **Step 5: Store changes (`lib/catalog/store.ts`)**
  - Add to the `CREATE TABLE IF NOT EXISTS` block: `CREATE TABLE IF NOT EXISTS zones (id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT, levels TEXT, territory TEXT, location TEXT);`
  - Also drop `zones` in the old-schema migration branch (`DROP TABLE IF EXISTS zones;`).
  - Interface: `zones(): Map<number, ZoneInfo>;` and `replaceAll(items: CatalogItem[], recipes: RecipeRow[], downloadedAt: string, zones?: ZoneInfo[]): void;`
  - In the transaction: `DELETE FROM zones;` then insert each zone with `INSERT INTO zones VALUES (@id, @name, @type, @levels, @territory, @location)`.
  - `zones()` = `new Map((db.prepare("SELECT * FROM zones").all() as ZoneInfo[]).map((z) => [z.id, z]))`.

- [ ] **Step 6: Download changes (`lib/catalog/download.ts`)**
  - `export type Phase = "items" | "tooltips" | "recipes" | "zones";`
  - `DownloadDeps.fetchZone?: (id: number) => Promise<unknown | null>;`
  - Return type `Promise<{ items: CatalogItem[]; recipes: RecipeRow[]; zones: ZoneInfo[] }>`.
  - After recipes, add:

```ts
  // 4. Zone tooltips for the curated dungeons (failures are logged and skipped)
  const zones: ZoneInfo[] = [];
  if (deps.fetchZone) {
    const fetchZone = deps.fetchZone;
    done = 0;
    await pool(DUNGEONS, size, async ({ zoneId }) => {
      let zone: ZoneInfo | null = null;
      try {
        zone = parseZoneTooltip(zoneId, await fetchZone(zoneId));
      } catch (err) {
        log(`zone ${zoneId}: ${(err as Error).message}`);
      }
      if (zone) zones.push(zone);
      else log(`zone ${zoneId} unavailable`);
      report({ phase: "zones", done: ++done, total: DUNGEONS.length });
    });
    zones.sort((a, b) => a.id - b.id);
  }
  return { items, recipes, zones };
```

  (When the catch branch runs, only log the error message once — i.e. use `else if` so a thrown error doesn't also log "unavailable": restructure as `try { ... if (zone) zones.push(zone); else log(...unavailable) } catch { log(error) }`.)

- [ ] **Step 7: Job (`lib/catalog/job.ts`)** — `run` type becomes `Promise<{ items: CatalogItem[]; recipes: RecipeRow[]; zones?: ZoneInfo[] }>`, and the success branch calls `deps.store.replaceAll(items, recipes, now().toISOString(), zones ?? [])`.

- [ ] **Step 8: Wiring (`lib/server.ts`)** — in `getCatalog`, pass `fetchZone: (id) => fetchWowheadTooltip("zone", id, { locale: "es" })` to `downloadCatalog`.

- [ ] **Step 9: UI phase label (`components/CatalogStatus.tsx`)** — add `zones: "Mazmorras"` to the `PHASE` map.

- [ ] **Step 10: Verify** — `npm test && npm run typecheck` → all PASS, clean, no console noise.

- [ ] **Step 11: Commit** — `git commit -m "feat: add curated dungeons and zone info to the catalog"` (add all files touched).

---

### Task 3: Richer sources (dungeon for drops, reagents for crafts)

**Files:**
- Modify: `lib/upgrades/engine.ts`, `lib/upgrades/service.ts`
- Test: extend `tests/upgradesEngine.test.ts`, `tests/upgradesService.test.ts`

**Interfaces:**
- Consumes: `ZoneInfo` (Task 2), `DUNGEONS` (Task 2), store `zones()` (Task 2).
- Produces:
  - `Source = { kind: "drop"; npc: string; chance: number | null; zone: ZoneInfo | null } | { kind: "craft"; profession: string; known: boolean; reagents: { name: string; quantity: number }[] } | { kind: "other" }`
  - `RecipeInfo { profession: string; known: boolean; reagents: { name: string; quantity: number }[] }`
  - `EngineInput.bossZones?: Map<string, ZoneInfo>` (optional; missing = no zones)
  - `UpgradeServiceDeps.catalog: Pick<CatalogStore, "info" | "items" | "recipesByItem" | "zones">`
  - `buildBossZones(zones: Map<number, ZoneInfo>): Map<string, ZoneInfo>` exported from `lib/upgrades/service.ts`

- [ ] **Step 1: Failing tests**
  - Engine: update the existing "orígenes" test expectations to the new shapes (`zone: null` on drop when no `bossZones`; `reagents` on craft from the `RecipeInfo` passed in the test). Add a test: with `bossZones = new Map([["Lord Cobrahn", wailingZone]])`, the drop source is `{ kind: "drop", npc: "Lord Cobrahn", chance: 30.43, zone: wailingZone }`.
  - Service: `buildBossZones(new Map([[718, wailingZone]]))` maps every Wailing Caverns boss (e.g. "Lord Cobrahn", "Mutanus the Devourer") to `wailingZone` and does not contain bosses of zones absent from the map (e.g. "Ragnaros"). Update the existing `deps()` fake catalog to include `zones: () => new Map()`; update the craft expectation to include `reagents: []` (the test recipe has `reagents: []`).

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Engine** — update the types as above; `sources(item, recipes, bossZones)`:

```ts
function sources(item: CatalogItem, recipes: Map<number, RecipeInfo[]>, bossZones: Map<string, ZoneInfo>): Source[] {
  const out: Source[] = [];
  if (item.drop) out.push({ kind: "drop", npc: item.drop.npc, chance: item.drop.chance, zone: bossZones.get(item.drop.npc) ?? null });
  for (const r of recipes.get(item.id) ?? []) out.push({ kind: "craft", profession: r.profession, known: r.known, reagents: r.reagents });
  return out.length ? out : [{ kind: "other" }];
}
```

  and in `computeUpgrades` read `const bossZones = input.bossZones ?? new Map<string, ZoneInfo>();` and pass it.

- [ ] **Step 4: Service**

```ts
export function buildBossZones(zones: Map<number, ZoneInfo>): Map<string, ZoneInfo> {
  const out = new Map<string, ZoneInfo>();
  for (const d of DUNGEONS) {
    const zone = zones.get(d.zoneId);
    if (zone) for (const boss of d.bosses) out.set(boss, zone);
  }
  return out;
}
```

  In `loadUpgrades`: recipes map entries include `reagents: r.reagents.map(({ name, quantity }) => ({ name, quantity }))`; pass `bossZones: buildBossZones(deps.catalog.zones())` to `computeUpgrades`. Update the `catalog` Pick to include `"zones"`. `lib/server.ts` already passes the full store, so no wiring change is needed.

- [ ] **Step 5: Verify** — `npm test && npm run typecheck` → PASS, clean.

- [ ] **Step 6: Commit** — `git commit -m "feat: attach dungeon info to drops and reagents to crafts"`.

---

### Task 4: Tooltip and "how to get it" in the UI

**Files:**
- Create: `components/WowheadTooltip.tsx`
- Modify: `components/UpgradeCard.tsx`, `app/globals.css`

**Interfaces:**
- Consumes: `GET /api/item/[id]/tooltip` → `{ id, lines: TooltipLine[] }` (Task 1); `Source` (Task 3). Use `import type` for everything from `lib/`.

- [ ] **Step 1: `components/WowheadTooltip.tsx`**

```tsx
"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TooltipLine } from "@/lib/wowhead/tooltipLines";

type Loaded = { state: "ok"; lines: TooltipLine[] } | { state: "error" };
const memo = new Map<number, Loaded>();

const QUALITY: Record<string, string> = {
  q0: "poor", q1: "common", q2: "uncommon", q3: "rare", q4: "epic", q5: "legendary", q6: "artifact", q7: "heirloom",
};

function toneClass(tone: TooltipLine["tone"]): { className?: string; color?: string } {
  if (tone in QUALITY) return { className: "tt-name-line", color: `var(--q-${QUALITY[tone]})` };
  if (tone === "green") return { className: "tt-green" };
  if (tone === "gold") return { className: "tt-gold" };
  if (tone === "dim") return { className: "tt-dim" };
  return {};
}

export default function WowheadTooltip({ id, x, y, wowheadUrl }: { id: number; x: number; y: number; wowheadUrl: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Loaded | null>(memo.get(id) ?? null);
  const [pos, setPos] = useState({ left: x + 16, top: y + 16, visible: false });

  useEffect(() => {
    if (memo.has(id)) { setData(memo.get(id)!); return; }
    let alive = true;
    fetch(`/api/item/${id}/tooltip`)
      .then(async (res) => (res.ok ? ({ state: "ok", lines: (await res.json()).lines } as Loaded) : ({ state: "error" } as Loaded)))
      .catch(() => ({ state: "error" }) as Loaded)
      .then((loaded) => {
        memo.set(id, loaded);
        if (alive) setData(loaded);
      });
    return () => { alive = false; };
  }, [id]);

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
  }, [x, y, data]);

  return createPortal(
    <div ref={ref} className="tooltip" role="tooltip"
      style={{ left: pos.left, top: pos.top, visibility: pos.visible ? "visible" : "hidden" }}>
      {!data && <div className="tt-dim">Cargando…</div>}
      {data?.state === "error" && <div className="tt-dim">No se pudo cargar el tooltip</div>}
      {data?.state === "ok" &&
        data.lines.map((l, i) => {
          const { className, color } = toneClass(l.tone);
          return l.right ? (
            <div key={i} className={`tt-row ${className ?? ""}`} style={color ? { color } : undefined}>
              <span>{l.left}</span><span>{l.right}</span>
            </div>
          ) : (
            <div key={i} className={className} style={color ? { color } : undefined}>{l.left}</div>
          );
        })}
      <a href={wowheadUrl} target="_blank" rel="noreferrer">Ver en Wowhead</a>
    </div>,
    document.body,
  );
}
```

- [ ] **Step 2: `components/UpgradeCard.tsx`** — make the card a hover/tap target with the same interaction as `components/ItemSlot.tsx` (mouse enter/move/leave follows cursor; click pins/unpins; outside click/touch and Escape close a pinned tooltip; clicks inside `.tooltip` are ignored by the outside handler; the card gets `tabIndex={0}`, `role="button"`, `aria-label={`Ver detalles de ${s.name}`}`, Enter/Space toggle pin, focus shows it). The name link keeps opening Wowhead (stop propagation on its click so it doesn't toggle the pin). Render `{tip && <WowheadTooltip id={s.id} x={tip.x} y={tip.y} wowheadUrl={s.wowheadUrl} />}`.

  Add a "how to get it" block under `.upgrade-sources`, one line per source, with this pure helper inside the file:

```tsx
function howToGet(src: Source): string {
  const pct = (c: number | null) => (c !== null ? ` (${c.toLocaleString("es-ES")} %)` : "");
  if (src.kind === "drop") {
    const z = src.zone;
    if (!z) return `Lo suelta ${src.npc}${pct(src.chance)}.`;
    const details = [z.type?.toLowerCase(), z.location, z.levels ? `niveles ${z.levels}` : null].filter(Boolean).join(" · ");
    return `Lo suelta ${src.npc}${pct(src.chance)} en ${z.name}${details ? ` — ${details}` : ""}.`;
  }
  if (src.kind === "craft") {
    const mats = src.reagents.map((r) => `${r.quantity}× ${r.name}`).join(", ");
    return `Se fabrica con ${src.profession}${mats ? `: ${mats}` : ""} · ${src.known ? "ya conoces la receta" : "receta no aprendida"}.`;
  }
  return "Origen no disponible (misión, vendedor o botín del mundo) — consúltalo en Wowhead.";
}
```

  and render `<ul className="upgrade-how">{s.sources.map((src, i) => <li key={i}>{howToGet(src)}</li>)}</ul>`.

- [ ] **Step 3: CSS (`app/globals.css`, append)**

```css
.upgrade-card { cursor: pointer; }
.upgrade-card:focus-visible { outline: 2px solid var(--cream-1); outline-offset: 2px; }
.upgrade-how { margin: 2px 0 0; padding-left: 16px; font-size: 12px; color: var(--text-dim); }
.upgrade-how li { margin: 1px 0; }
.tooltip .tt-name-line:first-child { font-size: 15px; font-weight: 600; }
```

- [ ] **Step 4: Verify** — `npm test && npm run typecheck` → PASS, clean.

- [ ] **Step 5: Commit** — `git commit -m "feat: show Wowhead tooltip and how-to-get info on upgrade cards"`.

- [ ] **Step 6: Browser verification (controller)** — `npx next dev -p 3001`; re-download the catalog (zones phase shows "Mazmorras"); in Mejoras for morwyn-glenwood: hovering a card shows the Spanish tooltip; tap/click pins; Esc closes; "Ver en Wowhead" link works; "how to get it" lines show crafting reagents and known/unknown recipe; a drop from a curated boss shows the dungeon line; no console errors; no horizontal overflow.
