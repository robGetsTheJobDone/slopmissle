import { NextResponse } from "next/server";
import { realPreview } from "@/lib/real-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as { source?: string; surfaceId?: string; mode?: string; project?: string; origin?: string };
  if (typeof body.source !== "string" || typeof body.surfaceId !== "string") return NextResponse.json({ error: "Source and surface are required." }, { status: 400 });
  const mode = body.mode === "dark" ? "dark" : "light";
  try {
    return NextResponse.json(await realPreview(body.source, body.surfaceId, mode, body.project ?? "untitled", body.origin === "example" ? "example" : "workspace"));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 422 });
  }
}
