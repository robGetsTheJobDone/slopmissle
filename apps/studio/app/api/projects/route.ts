/** List every project, and create new ones. */
import { NextResponse } from "next/server";
import { ProjectError, createProject, listProjects } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(await listProjects());
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as { slug?: string; from?: "starter" | "empty" | { example: string } };
  if (typeof body.slug !== "string") {
    return NextResponse.json({ error: "slug must be a string" }, { status: 400 });
  }
  try {
    return NextResponse.json(await createProject(body.slug, body.from ?? "starter"), { status: 201 });
  } catch (error) {
    if (error instanceof ProjectError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
    }
    throw error;
  }
}
