import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Clapperboard, Film, FolderOpen, HardDrive, Sparkles } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";
import { Badge, Card, CardBody, CardHeader, EmptyState, Progress, SectionTitle, Stat } from "@/components/ui/primitives";
import { formatBytes, formatDuration, truncate } from "@/lib/util/text";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const current = await getSession();
  if (!current) return null;
  const userId = current.user.id;

  const [stats, projects, jobs, notifications] = await Promise.all([
    queryOne<Record<string, string>>(
      `SELECT
         (SELECT count(*)::text FROM projects WHERE owner_id = $1 AND deleted_at IS NULL) AS projects,
         (SELECT count(*)::text FROM stories WHERE owner_id = $1) AS stories,
         (SELECT count(*)::text FROM video_exports WHERE owner_id = $1 AND status = 'ready') AS exports,
         (SELECT count(*)::text FROM scenes WHERE owner_id = $1) AS scenes,
         (SELECT coalesce(sum(size_bytes),0)::text FROM audio_assets WHERE owner_id = $1) AS audio_bytes,
         (SELECT coalesce(sum(size_bytes),0)::text FROM video_exports WHERE owner_id = $1) AS video_bytes`,
      [userId],
    ),
    query<{ id: string; title: string; genre: string; status: string; updated_at: string; story_count: number; export_count: number }>(
      `SELECT p.id, p.title, p.genre, p.status, p.updated_at,
              (SELECT count(*)::int FROM stories s WHERE s.project_id = p.id) AS story_count,
              (SELECT count(*)::int FROM video_exports v WHERE v.project_id = p.id AND v.status = 'ready') AS export_count
         FROM projects p WHERE p.owner_id = $1 AND p.deleted_at IS NULL
        ORDER BY p.updated_at DESC LIMIT 6`,
      [userId],
    ),
    query<{ id: string; kind: string; status: string; progress: number; created_at: string; error: string | null; project_id: string | null }>(
      `SELECT id, kind, status, progress, created_at, error, project_id FROM generation_jobs
        WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 5`,
      [userId],
    ),
    query<{ id: string; title: string; body: string | null; kind: string; link: string | null; created_at: string }>(
      `SELECT id, title, body, kind, link, created_at FROM notifications
        WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 4`,
      [userId],
    ),
  ]);

  const projectCount = Number(stats?.projects ?? 0);
  const audioBytes = Number(stats?.audio_bytes ?? 0);
  const videoBytes = Number(stats?.video_bytes ?? 0);
  const storageUsed = audioBytes + videoBytes;
  const storageCap = 5 * 1024 * 1024 * 1024; // free plan allowance, documented in docs/PLANS.md
  const storagePct = Math.min(100, (storageUsed / storageCap) * 100);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Dashboard</p>
          <h1 className="mt-2 font-display text-2xl font-semibold">
            Welcome back, {current.user.displayName.split(" ")[0]}
          </h1>
          <p className="mt-1 text-[13px] text-content-muted">
            {projectCount === 0
              ? "Your studio is empty. Start with an idea — the story engine handles the rest."
              : `${projectCount} active ${projectCount === 1 ? "project" : "projects"} in production.`}
          </p>
        </div>
        <Link
          href="/studio"
          className="inline-flex h-9.5 items-center gap-2 rounded-lg bg-ember px-4 text-sm font-medium text-white transition-colors hover:bg-ember-bright"
        >
          <Sparkles size={15} aria-hidden /> New story
        </Link>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Projects" value={projectCount} hint="Not archived" />
        <Stat label="Stories" value={Number(stats?.stories ?? 0)} hint={`${Number(stats?.scenes ?? 0)} scenes planned`} />
        <Stat label="Rendered videos" value={Number(stats?.exports ?? 0)} hint="Ready to download" />
        <Stat label="Credits" value={current.user.creditBalance} hint={`${current.user.plan} plan`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className="space-y-3">
          <SectionTitle
            title="Recent projects"
            description="Ordered by last edit"
            action={
              projectCount > 0 ? (
                <Link href="/projects" className="inline-flex items-center gap-1 text-[13px] text-content-muted hover:text-content">
                  View all <ArrowUpRight size={13} aria-hidden />
                </Link>
              ) : undefined
            }
          />
          {projects.length === 0 ? (
            <EmptyState
              icon={<FolderOpen size={22} />}
              title="No projects yet"
              description="Describe a place, a person and the wrong detail. The studio turns that into a full production plan."
              action={
                <Link
                  href="/studio"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] hover:bg-panel-raised"
                >
                  <Sparkles size={14} aria-hidden /> Create your first story
                </Link>
              }
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {projects.map((p) => (
                <li key={p.id}>
                  <Link href={`/projects/${p.id}`} className="surface group block p-4 transition-colors hover:border-line-strong">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-[14px] font-medium leading-5">{truncate(p.title, 60)}</h3>
                      <Badge tone={p.status === "completed" ? "success" : p.status === "in_production" ? "ember" : "neutral"}>
                        {p.status.replace("_", " ")}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-2xs uppercase tracking-[0.1em] text-content-faint">
                      {p.genre.replace(/_/g, " ")}
                    </p>
                    <div className="mt-3 flex items-center gap-3 text-2xs text-content-faint">
                      <span className="inline-flex items-center gap-1">
                        <Film size={11} aria-hidden /> {p.story_count} stories
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clapperboard size={11} aria-hidden /> {p.export_count} exports
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-[14px] font-semibold">Storage</h2>
                <p className="mt-0.5 text-2xs text-content-faint">Audio and video assets</p>
              </div>
              <HardDrive size={15} className="text-content-faint" aria-hidden />
            </CardHeader>
            <CardBody className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="font-display text-lg font-semibold tabular-nums">{formatBytes(storageUsed)}</span>
                <span className="text-2xs text-content-faint">of {formatBytes(storageCap)}</span>
              </div>
              <Progress value={storagePct} label="Storage used" />
              <dl className="grid grid-cols-2 gap-2 pt-1 text-2xs">
                <div>
                  <dt className="text-content-faint">Audio</dt>
                  <dd className="tabular-nums text-content-muted">{formatBytes(audioBytes)}</dd>
                </div>
                <div>
                  <dt className="text-content-faint">Video</dt>
                  <dd className="tabular-nums text-content-muted">{formatBytes(videoBytes)}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Generation activity</h2>
            </CardHeader>
            <CardBody className="space-y-2.5">
              {jobs.length === 0 ? (
                <p className="text-[13px] text-content-muted">Nothing generated yet.</p>
              ) : (
                jobs.map((j) => (
                  <div key={j.id} className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="capitalize text-content-muted">{j.kind.replace(/_/g, " ")}</span>
                    <span className="flex items-center gap-2">
                      <Badge
                        tone={
                          j.status === "completed" ? "success" : j.status === "failed" ? "danger" : j.status === "processing" ? "ember" : "neutral"
                        }
                      >
                        {j.status}
                      </Badge>
                    </span>
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Notifications</h2>
            </CardHeader>
            <CardBody className="space-y-3">
              {notifications.length === 0 ? (
                <p className="text-[13px] text-content-muted">No notifications.</p>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className="border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                    <p className="text-[13px] font-medium">{n.title}</p>
                    {n.body ? <p className="mt-0.5 text-xs leading-5 text-content-muted">{n.body}</p> : null}
                    {n.link ? (
                      <Link href={n.link} className="mt-1 inline-block text-2xs text-ember-bright hover:underline">
                        Open
                      </Link>
                    ) : null}
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <p className="text-2xs text-content-faint">
        Storage figures come from recorded asset sizes, not estimates. Empty values mean nothing has been generated yet.
      </p>
      <span className="sr-only">{formatDuration(0)}</span>
    </div>
  );
}
