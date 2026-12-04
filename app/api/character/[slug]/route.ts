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
    if (err instanceof UpstreamError) {
      console.warn("[api/character]", err.message);
      return NextResponse.json({ error: "upstream" }, { status: 502 });
    }
    console.error("[api/character]", err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
