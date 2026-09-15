import Link from "next/link";
import { listProjects } from "@/lib/workspace";
import { NewProject } from "@/components/new-project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Home() {
  const { workspace, examples } = await listProjects();

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-10 px-5 py-12">
      <header className="flex flex-col gap-2">
        <p className="font-mono text-[11px] tracking-widest text-muted uppercase">Slopmissle Studio</p>
        <h1 className="text-3xl font-semibold tracking-tight">Your projects</h1>
      </header>

      <NewProject examples={examples.map((example) => example.slug)} />

      <section className="flex flex-col gap-3">
        <h2 className="font-mono text-[11px] tracking-widest text-muted uppercase">
          Workspace · {workspace.length}
        </h2>
        {workspace.length === 0 ? (
          <p className="text-sm text-muted">
            Nothing here yet. Start from the starter above, or fork an example.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {workspace.map((project) => (
              <li key={project.slug}>
                <Link
                  href={`/p/${project.slug}`}
                  className="flex items-baseline justify-between rounded border border-rule bg-surface px-4 py-3 hover:border-accent"
                >
                  <span className="font-medium">{project.slug}</span>
                  <span className="font-mono text-[10px] text-muted">
                    {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-mono text-[11px] tracking-widest text-muted uppercase">
          Examples · {examples.length}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {examples.map((example) => (
            <li key={example.slug}>
              <Link
                href={`/p/${example.slug}?origin=example`}
                className="rounded border border-rule bg-surface px-3 py-1.5 text-sm hover:border-accent"
              >
                {example.slug}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
