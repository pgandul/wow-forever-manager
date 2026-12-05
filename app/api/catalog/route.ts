import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return NextResponse.json(getCatalog().job.status());
}

export function POST() {
  return NextResponse.json(getCatalog().job.start(), { status: 202 });
}
