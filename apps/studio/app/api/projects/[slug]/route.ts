/** Read, save, rename and delete one project. */
import { NextResponse } from "next/server";
import { ProjectError, deleteProject, readProject, renameProject, writeProject } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

const failed = (error: unknown): NextResponse => {
  if (error instanceof ProjectError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.code === "missing" ? 404 : 400 });
  }
  throw error;
};

export async function GET(request: Request, { params }: Params): Promise<NextResponse> {
  const { slug } = await params;
  const origin = new URL(request.url).searchParams.get("origin") === "example" ? "example" : "workspace";
  try {
    return NextResponse.json({ slug, origin, source: await readProject(slug, origin) });
  } catch (error) {
    return failed(error);
  }
}

export async function PUT(request: Request, { params }: Params): Promise<NextResponse> {
  const { slug } = await params;
  const body = (await request.json()) as { source?: string };
  if (typeof body.source !== "string") {
    return NextResponse.json({ error: "source must be a string" }, { status: 400 });
  }
  try {
    await writeProject(slug, body.source);
    return NextResponse.json({ slug, saved: true });
  } catch (error) {
    return failed(error);
  }
}

export async function PATCH(request: Request, { params }: Params): Promise<NextResponse> {
  const { slug } = await params;
  const body = (await request.json()) as { to?: string };
  if (typeof body.to !== "string") {
    return NextResponse.json({ error: "to must be a string" }, { status: 400 });
  }
  try {
    return NextResponse.json(await renameProject(slug, body.to));
  } catch (error) {
    return failed(error);
  }
}

export async function DELETE(_request: Request, { params }: Params): Promise<NextResponse> {
  const { slug } = await params;
  try {
    await deleteProject(slug);
    return NextResponse.json({ slug, deleted: true });
  } catch (error) {
    return failed(error);
  }
}
