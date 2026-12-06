"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Clapperboard, Image as ImageIcon, Mic2, Scissors, ScrollText } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Progress } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/util/cn";
import { ApiError, apiPost } from "@/lib/client/api";
import { formatDuration } from "@/lib/util/text";
import type { VoicePreset } from "@/lib/voice/presets";
import { CreatorPanel, ScenesPanel, StoryPanel, VideoPanel, VoicePanel } from "@/components/project/panels";
import type { ExportDTO, JobDTO, MusicDTO, ProjectDTO, SceneDTO, StoryDTO, VersionDTO, VoiceDTO } from "@/components/project/types";

const TABS = [
  { id: "story", label: "Story", icon: ScrollText },
  { id: "scenes", label: "Scenes", icon: ImageIcon },
  { id: "voice", label: "Voice", icon: Mic2 },
  { id: "video", label: "Video", icon: Clapperboard },
  { id: "creator", label: "Shorts & thumbnails", icon: Scissors },
  { id: "activity", label: "Activity", icon: Activity },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function ProjectWorkspace({
  project,
  stories,
  scenes,
  jobs,
  exports: exportsList,
  voices,
  versions,
  music,
  presets,
  credits,
}: {
  project: ProjectDTO;
  stories: StoryDTO[];
  scenes: SceneDTO[];
  jobs: JobDTO[];
  exports: ExportDTO[];
  voices: VoiceDTO[];
  versions: VersionDTO[];
  music: MusicDTO[];
  presets: VoicePreset[];
  credits: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = React.useState<TabId>("story");
  const [busyJob, setBusyJob] = React.useState<string | null>(null);

  const story = stories[0];
  const activeJobs = jobs.filter((j) => j.status === "pending" || j.status === "processing");

  // Poll only while something is actually running: no idle traffic.
  React.useEffect(() => {
    if (activeJobs.length === 0) return;
    const timer = window.setInterval(() => router.refresh(), 3000);
    return () => window.clearInterval(timer);
  }, [activeJobs.length, router]);

  const totalRuntime = scenes.reduce((acc, s) => acc + Number(s.duration_seconds), 0);

  async function jobAction(jobId: string, action: "cancel" | "retry") {
    setBusyJob(jobId);
    try {
      await apiPost(`/api/jobs/${jobId}/${action}`);
      toast.push({ tone: "info", title: action === "cancel" ? "Job cancelled" : "Job requeued" });
      router.refresh();
    } catch (err) {
      toast.push({
        tone: "error",
        title: action === "cancel" ? "Could not cancel" : "Could not retry",
        description: err instanceof ApiError ? err.message : "Try again.",
      });
    } finally {
      setBusyJob(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href="/projects" className="text-2xs uppercase tracking-[0.12em] text-content-faint hover:text-content-muted">
              Projects
            </Link>
            <h1 className="mt-1.5 font-display text-2xl font-semibold">{project.title}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-2xs text-content-faint">
              <span className="uppercase tracking-[0.1em]">{project.genre.replace(/_/g, " ")}</span>
              <span aria-hidden>·</span>
              <span>{scenes.length} scenes</span>
              <span aria-hidden>·</span>
              <span>{formatDuration(totalRuntime)} planned runtime</span>
              <span aria-hidden>·</span>
              <span>{credits} credits</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {story ? <Badge tone="forest">{story.engine}</Badge> : null}
            <Badge tone={project.status === "completed" ? "success" : "ember"}>{project.status.replace("_", " ")}</Badge>
          </div>
        </div>

        {activeJobs.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-ember/30 bg-ember/5 px-3 py-2 text-[13px] text-content-muted">
            <span className="inline-flex h-1.5 w-1.5 animate-pulse rounded-full bg-ember" aria-hidden />
            {activeJobs.map((j) => (
              <span key={j.id} className="inline-flex items-center gap-1.5">
                <span className="capitalize">{j.kind.replace(/_/g, " ")}</span>
                <span className="tabular-nums text-content-faint">{j.progress}%</span>
              </span>
            ))}
            <span className="ml-auto text-2xs text-content-faint">Updating automatically</span>
          </div>
        ) : null}
      </header>

      <nav className="flex gap-1 overflow-x-auto border-b border-line pb-px" aria-label="Project sections">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-medium transition-colors",
                active
                  ? "border-ember text-content"
                  : "border-transparent text-content-muted hover:border-line-strong hover:text-content",
              )}
            >
              <Icon size={14} aria-hidden /> {t.label}
            </button>
          );
        })}
      </nav>

      <div role="tabpanel" aria-label={tab}>
        {!story && tab !== "activity" ? (
          <Card>
            <CardBody className="flex flex-col items-start gap-3">
              <p className="text-[14px] font-medium">This project has no story yet</p>
              <p className="text-[13px] text-content-muted">
                Generate one from the studio, then come back to plan scenes, narration and the render.
              </p>
              <Link href="/studio" className="inline-flex h-9 items-center rounded-lg bg-ember px-3 text-[13px] font-medium text-white hover:bg-ember-bright">
                Open story studio
              </Link>
            </CardBody>
          </Card>
        ) : null}

        {story && tab === "story" ? (
          <StoryPanel story={story} versions={versions} onChanged={() => router.refresh()} />
        ) : null}
        {story && tab === "scenes" ? (
          <ScenesPanel projectId={project.id} scenes={scenes} onQueued={() => router.refresh()} />
        ) : null}
        {story && tab === "voice" ? (
          <VoicePanel
            projectId={project.id}
            scenes={scenes}
            voices={voices}
            presets={presets}
            onQueued={() => router.refresh()}
          />
        ) : null}
        {story && tab === "video" ? (
          <VideoPanel projectId={project.id} exportsList={exportsList} music={music} onQueued={() => router.refresh()} />
        ) : null}
        {story && tab === "creator" ? (
          <CreatorPanel projectId={project.id} jobs={jobs} onQueued={() => router.refresh()} />
        ) : null}
        {tab === "activity" ? (
          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Generation jobs</h2>
              <span className="text-2xs text-content-faint">Newest first</span>
            </CardHeader>
            <CardBody className="divide-y divide-line/70">
              {jobs.length === 0 ? (
                <p className="py-2 text-[13px] text-content-muted">No jobs yet.</p>
              ) : (
                jobs.map((job) => (
                  <div key={job.id} className="space-y-1.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] capitalize text-content">
                        {job.kind.replace(/_/g, " ")}
                        <span className="ml-2 text-2xs text-content-faint">{new Date(job.created_at).toLocaleString()}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <Badge
                          tone={
                            job.status === "completed"
                              ? "success"
                              : job.status === "failed"
                                ? "danger"
                                : job.status === "processing"
                                  ? "ember"
                                  : "neutral"
                          }
                        >
                          {job.status}
                        </Badge>
                        {job.status === "pending" || job.status === "processing" ? (
                          <Button size="sm" variant="ghost" onClick={() => jobAction(job.id, "cancel")} loading={busyJob === job.id}>
                            Cancel
                          </Button>
                        ) : null}
                        {job.status === "failed" || job.status === "cancelled" ? (
                          <Button size="sm" variant="ghost" onClick={() => jobAction(job.id, "retry")} loading={busyJob === job.id}>
                            Retry
                          </Button>
                        ) : null}
                      </span>
                    </div>
                    {job.status === "processing" || job.status === "pending" ? <Progress value={job.progress} /> : null}
                    {job.error ? <p className="text-2xs leading-5 text-[#F0A9A3]">{job.error}</p> : null}
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
