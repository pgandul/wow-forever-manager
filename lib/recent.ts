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
