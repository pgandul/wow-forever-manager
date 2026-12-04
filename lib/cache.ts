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
