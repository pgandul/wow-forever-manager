import { NextResponse } from "next/server";
import { isValidSlug } from "@/lib/slug";
import { NotFoundError, UpstreamError } from "@/lib/blizzard/client";
import { CatalogMissingError, loadUpgrades } from "@/lib/upgrades/service";
import { getUpgradeServices } from "@/lib/server";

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
    return NextResponse.json(await loadUpgrades(slug, getUpgradeServices()));
  } catch (err) {
    if (err instanceof CatalogMissingError) return NextResponse.json({ error: "catalog_missing" }, { status: 409 });
    if (err instanceof NotFoundError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (err instanceof UpstreamError) {
      console.warn("[api/upgrades]", err.message);
      return NextResponse.json({ error: "upstream" }, { status: 502 });
    }
    console.error("[api/upgrades]", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
