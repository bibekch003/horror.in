import type { Metadata } from "next";
import Link from "next/link";
import { FolderOpen, Search, Sparkles } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { query } from "@/lib/db/pool";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { truncate } from "@/lib/util/text";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const current = await getSession();
  if (!current) return null;
  const { q } = await searchParams;
  const term = (q ?? "").trim();

  const projects = await query<{
    id: string;
    title: string;
    genre: string;
    status: string;
    updated_at: string;
    story_count: number;
    scene_count: number;
    export_count: number;
  }>(
    `SELECT p.id, p.title, p.genre, p.status, p.updated_at,
            (SELECT count(*)::int FROM stories s WHERE s.project_id = p.id) AS story_count,
            (SELECT count(*)::int FROM scenes sc WHERE sc.project_id = p.id) AS scene_count,
            (SELECT count(*)::int FROM video_exports v WHERE v.project_id = p.id AND v.status = 'ready') AS export_count
       FROM projects p
      WHERE p.owner_id = $1 AND p.deleted_at IS NULL
        AND ($2 = '' OR p.title ILIKE '%' || $2 || '%')
      ORDER BY p.updated_at DESC LIMIT 60`,
    [current.user.id, term],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Projects</p>
          <h1 className="mt-2 font-display text-2xl font-semibold">All productions</h1>
        </div>
        <form className="flex items-center gap-2" action="/projects" method="get">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-content-faint" aria-hidden />
            <input
              name="q"
              defaultValue={term}
              placeholder="Search titles"
              aria-label="Search projects"
              className="h-9 w-56 rounded-lg border border-line bg-panel-sunken pl-8 pr-3 text-[13px] text-content placeholder:text-content-faint focus:border-line-strong focus:outline-none"
            />
          </div>
        </form>
      </header>

      {projects.length === 0 ? (
        <EmptyState
          icon={<FolderOpen size={22} />}
          title={term ? "No projects match that search" : "No projects yet"}
          description={
            term
              ? "Try a different title, or clear the search."
              : "Every production starts with a place and one wrong detail."
          }
          action={
            <Link
              href="/studio"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] hover:bg-panel-raised"
            >
              <Sparkles size={14} aria-hidden /> New story
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/projects/${p.id}`} className="surface block h-full p-4 transition-colors hover:border-line-strong">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-[14px] font-medium leading-5">{truncate(p.title, 70)}</h2>
                  <Badge tone={p.status === "completed" ? "success" : p.status === "in_production" ? "ember" : "neutral"}>
                    {p.status.replace("_", " ")}
                  </Badge>
                </div>
                <p className="mt-1.5 text-2xs uppercase tracking-[0.1em] text-content-faint">{p.genre.replace(/_/g, " ")}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-2xs">
                  <div>
                    <dt className="text-content-faint">Stories</dt>
                    <dd className="tabular-nums text-content-muted">{p.story_count}</dd>
                  </div>
                  <div>
                    <dt className="text-content-faint">Scenes</dt>
                    <dd className="tabular-nums text-content-muted">{p.scene_count}</dd>
                  </div>
                  <div>
                    <dt className="text-content-faint">Exports</dt>
                    <dd className="tabular-nums text-content-muted">{p.export_count}</dd>
                  </div>
                </dl>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
