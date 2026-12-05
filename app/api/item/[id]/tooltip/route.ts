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
