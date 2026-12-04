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
