import Link from "next/link";
import { FlowView } from "@/components/flow";
import { Overview } from "@/components/overview";
import { explainApp, listApps } from "@/lib/explain";

interface PageProps {
  searchParams: Promise<{ app?: string; flow?: string }>;
}

export default async function Page({ searchParams }: PageProps) {
  const params = await searchParams;
  const apps = listApps();
  const slug = apps.some((app) => app.slug === params.app) ? params.app! : (apps[0]?.slug ?? "");
  const explained = await explainApp(slug);
  const flow = explained.flows.find((candidate) => candidate.id === params.flow);

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-8 px-5 py-8">
      <header className="flex flex-wrap items-baseline justify-between gap-4 border-b border-rule pb-4">
        <Link href={`/?app=${slug}`} className="font-mono text-[11px] tracking-widest text-muted uppercase">
          Slopmissle Studio
        </Link>
        <nav className="flex flex-wrap gap-1">
          {apps.map((app) => (
            <Link
              key={app.slug}
              href={`/?app=${app.slug}`}
              className={`rounded px-2 py-1 font-mono text-[11px] ${
                app.slug === slug ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"
              }`}
            >
              {app.slug}
              {app.errors > 0 ? <span className="ml-1 text-bad">{app.errors}</span> : null}
            </Link>
          ))}
        </nav>
      </header>

      {flow ? (
        <>
          <Link href={`/?app=${slug}`} className="text-sm text-accent">
            ← {explained.name}
          </Link>
          <FlowView flow={flow} names={explained.names} />
        </>
      ) : (
        <>
          <Overview model={explained.studio} names={explained.names} />
          <section className="flex flex-col gap-2 border-t border-rule pt-6">
            <h2 className="font-mono text-[11px] tracking-widest text-muted uppercase">How it works</h2>
            <p className="text-sm text-muted">
              The causal graph behind each screen, straight from the Explain IR.
            </p>
            <ul className="flex flex-wrap gap-2">
              {explained.flows.map((candidate) => (
                <li key={candidate.id}>
                  <Link
                    href={`/?app=${slug}&flow=${encodeURIComponent(candidate.id)}`}
                    className="rounded border border-rule bg-surface px-3 py-1.5 text-sm hover:border-accent"
                  >
                    {candidate.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
