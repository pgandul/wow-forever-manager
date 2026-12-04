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
