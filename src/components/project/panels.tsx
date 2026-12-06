"use client";

import * as React from "react";
import { AlertTriangle, Check, Download, Image as ImageIcon, Mic2, RefreshCw, RotateCcw, Save, Upload, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState, Field, Input, Progress, Select } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, apiFetch, apiPatch, apiPost } from "@/lib/client/api";
import { formatBytes, formatDuration, truncate, wordCount } from "@/lib/util/text";
import type { ExportDTO, JobDTO, MusicDTO, SceneDTO, StoryDTO, VersionDTO, VoiceDTO } from "@/components/project/types";
import type { VoicePreset } from "@/lib/voice/presets";

const errMessage = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export function StoryPanel({
  story,
  versions,
  onChanged,
}: {
  story: StoryDTO;
  versions: VersionDTO[];
  onChanged: () => void;
}) {
  const toast = useToast();
  const [body, setBody] = React.useState(story.body);
  const [title, setTitle] = React.useState(story.title);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [evaluation, setEvaluation] = React.useState(story.evaluation);
  const [continuity, setContinuity] = React.useState(story.continuity);

  React.useEffect(() => {
    setBody(story.body);
    setTitle(story.title);
    setEvaluation(story.evaluation);
    setContinuity(story.continuity);
  }, [story]);

  const dirty = body !== story.body || title !== story.title;
  const sections = React.useMemo(() => {
    const parts = body.split(/^##\s+/m).filter((p) => p.trim());
    return parts.map((part, index) => {
      const nl = part.indexOf("\n");
      return { index, title: (nl === -1 ? part : part.slice(0, nl)).trim() || `Section ${index + 1}` };
    });
  }, [body]);

  async function save() {
    setBusy("save");
    try {
      const res = await apiPatch<{ version: number; evaluation: StoryDTO["evaluation"]; continuity: StoryDTO["continuity"] }>(
        `/api/stories/${story.id}`,
        { body, title, changeSummary: "Editor save" },
      );
      setEvaluation(res.evaluation);
      setContinuity(res.continuity);
      toast.push({ tone: "success", title: `Saved as version ${res.version}` });
      onChanged();
    } catch (err) {
      toast.push({ tone: "error", title: "Save failed", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(null);
    }
  }

  async function regenerate(index: number) {
    setBusy(`regen-${index}`);
    try {
      const res = await apiPost<{ body: string; version: number }>(`/api/stories/${story.id}/regenerate`, {
        sectionIndex: index,
      });
      setBody(res.body);
      toast.push({ tone: "success", title: `Section ${index + 1} rebuilt`, description: `Now version ${res.version}.` });
      onChanged();
    } catch (err) {
      toast.push({ tone: "error", title: "Could not rebuild", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(null);
    }
  }

  async function evaluate() {
    setBusy("eval");
    try {
      const res = await apiPost<{ evaluation: StoryDTO["evaluation"]; continuity: StoryDTO["continuity"] }>(
        `/api/stories/${story.id}/evaluate`,
      );
      setEvaluation(res.evaluation);
      setContinuity(res.continuity);
      toast.push({ tone: "info", title: "Report refreshed" });
    } catch (err) {
      toast.push({ tone: "error", title: "Evaluation failed", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(null);
    }
  }

  async function restore(version: number) {
    setBusy(`restore-${version}`);
    try {
      const res = await apiPost<{ body: string; version: number }>(`/api/stories/${story.id}/versions`, { version });
      setBody(res.body);
      toast.push({ tone: "success", title: `Restored v${version}`, description: `Saved as v${res.version}.` });
      onChanged();
    } catch (err) {
      toast.push({ tone: "error", title: "Restore failed", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <div className="space-y-3">
        <Card>
          <CardHeader>
            <div className="min-w-0">
              <p className="label">Story · v{story.version}</p>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Story title"
                className="mt-1 w-full bg-transparent font-display text-lg font-semibold text-content outline-none focus:underline"
              />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge tone="neutral">{story.engine}</Badge>
              <Button size="sm" variant={dirty ? "primary" : "secondary"} onClick={save} loading={busy === "save"} disabled={!dirty}>
                <Save size={13} aria-hidden /> {dirty ? "Save" : "Saved"}
              </Button>
            </div>
          </CardHeader>
          <CardBody className="space-y-2">
            {story.engine_note ? (
              <p className="rounded-lg border border-signal-warning/30 bg-signal-warning/5 px-3 py-2 text-xs leading-5 text-[#E3CE7C]">
                Provider fallback: {story.engine_note}
              </p>
            ) : null}
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              spellCheck={false}
              aria-label="Story body"
              className="min-h-[520px] w-full resize-y rounded-lg border border-line bg-panel-sunken px-4 py-3 font-sans text-[14px] leading-7 text-content outline-none focus:border-line-strong"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-content-faint">
              <span className="tabular-nums">
                {wordCount(body.replace(/^##.*$/gm, ""))} words · {sections.length} sections
              </span>
              <span>{dirty ? "Unsaved changes — save to create a version" : "All changes saved"}</span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-[14px] font-semibold">Sections</h3>
            <Button size="sm" variant="secondary" onClick={evaluate} loading={busy === "eval"}>
              <RefreshCw size={13} aria-hidden /> Re-evaluate
            </Button>
          </CardHeader>
          <CardBody className="divide-y divide-line/70">
            {sections.map((s) => (
              <div key={s.index} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-[13px] text-content-muted">
                  <span className="mr-2 tabular-nums text-content-faint">{String(s.index + 1).padStart(2, "0")}</span>
                  {s.title}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => regenerate(s.index)}
                  loading={busy === `regen-${s.index}`}
                  disabled={busy !== null}
                >
                  <RotateCcw size={12} aria-hidden /> Rebuild
                </Button>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <h3 className="text-[14px] font-semibold">Quality report</h3>
            <Badge tone="neutral">{evaluation.method ?? "heuristic"}</Badge>
          </CardHeader>
          <CardBody className="space-y-3">
            {typeof evaluation.overall === "number" ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-3xl font-semibold tabular-nums">{evaluation.overall}</span>
                  <span className="text-2xs text-content-faint">/ 100 overall</span>
                </div>
                <div className="space-y-2">
                  {(evaluation.dimensions ?? []).map((d) => (
                    <div key={d.key}>
                      <div className="flex items-center justify-between text-2xs">
                        <span className="text-content-muted">{d.label}</span>
                        <span className="tabular-nums text-content-faint">{d.score}</span>
                      </div>
                      <Progress value={d.score} label={d.label} className="mt-1 h-1" />
                    </div>
                  ))}
                </div>
                {evaluation.summary ? <p className="text-xs leading-5 text-content-muted">{evaluation.summary}</p> : null}
                <p className="text-2xs text-content-faint">
                  Heuristic measurements of the text, not an editorial judgement.
                </p>
              </>
            ) : (
              <p className="text-[13px] text-content-muted">No report yet — run an evaluation.</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-[14px] font-semibold">Continuity</h3>
            <Badge tone={continuity.ok === false ? "danger" : "success"}>{continuity.ok === false ? "issues" : "clear"}</Badge>
          </CardHeader>
          <CardBody className="space-y-2">
            {(continuity.issues ?? []).length === 0 ? (
              <p className="flex items-center gap-2 text-[13px] text-content-muted">
                <Check size={14} className="text-signal-success" aria-hidden /> No mechanical faults detected.
              </p>
            ) : (
              (continuity.issues ?? []).map((issue, i) => (
                <p key={i} className="flex gap-2 text-xs leading-5 text-content-muted">
                  <AlertTriangle
                    size={13}
                    className={issue.severity === "error" ? "mt-0.5 shrink-0 text-signal-danger" : "mt-0.5 shrink-0 text-signal-warning"}
                    aria-hidden
                  />
                  {issue.message}
                </p>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-[14px] font-semibold">Version history</h3>
          </CardHeader>
          <CardBody className="divide-y divide-line/70">
            {versions.length === 0 ? (
              <p className="text-[13px] text-content-muted">No snapshots yet.</p>
            ) : (
              versions.map((v) => (
                <div key={v.version} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[13px] text-content">v{v.version}</p>
                    <p className="truncate text-2xs text-content-faint">{v.change_summary ?? "—"}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => restore(v.version)} loading={busy === `restore-${v.version}`}>
                    Restore
                  </Button>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

export function ScenesPanel({
  projectId,
  scenes,
  onQueued,
}: {
  projectId: string;
  scenes: SceneDTO[];
  onQueued: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const [uploading, setUploading] = React.useState<string | null>(null);

  async function generateAll() {
    setBusy(true);
    try {
      const res = await apiPost<{ deduplicated: boolean }>(`/api/projects/${projectId}/jobs`, {
        kind: "image",
        options: {},
      });
      toast.push({
        tone: "info",
        title: res.deduplicated ? "Already queued" : "Image generation queued",
        description: res.deduplicated ? "An identical job was requested in the last two minutes." : "The media worker will render each scene.",
      });
      onQueued();
    } catch (err) {
      toast.push({ tone: "error", title: "Could not queue", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(false);
    }
  }

  async function upload(sceneId: string, file: File) {
    setUploading(sceneId);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("projectId", projectId);
      form.set("sceneId", sceneId);
      await apiFetch("/api/uploads", { method: "POST", body: form });
      toast.push({ tone: "success", title: "Image uploaded" });
      onQueued();
    } catch (err) {
      toast.push({ tone: "error", title: "Upload rejected", description: errMessage(err, "Check the file type and size.") });
    } finally {
      setUploading(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Scenes</h2>
          <p className="text-[13px] text-content-muted">{scenes.length} scenes · prompts are generated with the story</p>
        </div>
        <Button variant="primary" size="sm" onClick={generateAll} loading={busy}>
          <Wand2 size={13} aria-hidden /> Generate images
        </Button>
      </div>

      {scenes.length === 0 ? (
        <EmptyState icon={<ImageIcon size={20} />} title="No scenes yet" description="Generate a story to create the scene plan." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {scenes.map((scene) => (
            <li key={scene.id} className="surface overflow-hidden">
              <div className="relative aspect-video bg-panel-sunken">
                {scene.image_key ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/api/assets/${scene.image_key.split("/").map(encodeURIComponent).join("/")}`}
                    alt={`Scene ${scene.position + 1}: ${scene.title}`}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-2xs uppercase tracking-[0.1em] text-content-faint">
                    No image yet
                  </div>
                )}
                <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-2xs tabular-nums text-white">
                  {String(scene.position + 1).padStart(2, "0")}
                </span>
                <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-2xs tabular-nums text-white">
                  {formatDuration(Number(scene.duration_seconds))}
                </span>
              </div>
              <div className="space-y-2 p-3">
                <p className="text-[13px] font-medium">{truncate(scene.title, 48)}</p>
                <p className="line-clamp-3 text-2xs leading-5 text-content-muted">{truncate(scene.narration, 180)}</p>
                <details className="text-2xs text-content-faint">
                  <summary className="cursor-pointer select-none hover:text-content-muted">Visual prompt</summary>
                  <p className="mt-1 leading-5">{scene.visual_prompt}</p>
                </details>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2 py-1 text-2xs text-content-muted hover:border-line-strong hover:text-content">
                  <Upload size={11} aria-hidden />
                  {uploading === scene.id ? "Uploading…" : "Replace image"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void upload(scene.id, file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function VoicePanel({
  projectId,
  scenes,
  voices,
  presets,
  onQueued,
}: {
  projectId: string;
  scenes: SceneDTO[];
  voices: VoiceDTO[];
  presets: VoicePreset[];
  onQueued: () => void;
}) {
  const toast = useToast();
  const [presetId, setPresetId] = React.useState(voices.find((v) => v.is_default)?.provider_voice ?? presets[0]?.id ?? "narrator-deep");
  const [busy, setBusy] = React.useState(false);
  const preset = presets.find((p) => p.id === presetId);

  async function generate() {
    setBusy(true);
    try {
      await apiPost(`/api/projects/${projectId}/jobs`, {
        kind: "narration",
        options: { presetId },
      });
      toast.push({ tone: "info", title: "Narration queued", description: "The media worker synthesises each scene." });
      onQueued();
    } catch (err) {
      toast.push({ tone: "error", title: "Could not queue narration", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(false);
    }
  }

  const narrated = scenes.filter((s) => s.audio_key);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      <Card>
        <CardHeader>
          <h3 className="text-[14px] font-semibold">Narrator</h3>
          <Badge tone="neutral">local-preview</Badge>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="Voice preset" htmlFor="voice-preset" hint={preset?.description}>
            <Select id="voice-preset" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} · {p.gender} · {p.accent}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2 text-2xs text-content-faint">
            <p>Speed {preset?.speed ?? 1}×</p>
            <p>Pitch {preset?.pitch ?? 1}×</p>
          </div>
          <p className="rounded-lg border border-signal-warning/30 bg-signal-warning/5 px-3 py-2 text-xs leading-5 text-[#E3CE7C]">
            The built-in voice is robotic formant synthesis for timing previews. Configure a TTS provider (Kokoro, Piper,
            OpenAI-compatible or ElevenLabs) for production narration — the label on each clip tells you which was used.
          </p>
          <Button variant="primary" className="w-full" onClick={generate} loading={busy} disabled={scenes.length === 0}>
            <Mic2 size={14} aria-hidden /> Generate narration
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-[14px] font-semibold">Narration clips</h3>
          <span className="text-2xs text-content-faint">
            {narrated.length}/{scenes.length} ready
          </span>
        </CardHeader>
        <CardBody className="space-y-3">
          {narrated.length === 0 ? (
            <p className="text-[13px] text-content-muted">No narration yet. Queue a narration job to synthesise the scenes.</p>
          ) : (
            narrated.map((s) => (
              <div key={s.id} className="space-y-1">
                <p className="text-2xs text-content-faint">
                  {String(s.position + 1).padStart(2, "0")} · {truncate(s.title, 40)}
                </p>
                <audio
                  controls
                  preload="none"
                  className="h-9 w-full"
                  src={`/api/assets/${(s.audio_key ?? "").split("/").map(encodeURIComponent).join("/")}`}
                />
              </div>
            ))
          )}
          {voices.length > 0 ? (
            <p className="pt-2 text-2xs text-content-faint">{voices.length} saved voice profiles on this account.</p>
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}

export function VideoPanel({
  projectId,
  exportsList,
  music,
  onQueued,
}: {
  projectId: string;
  exportsList: ExportDTO[];
  music: MusicDTO[];
  onQueued: () => void;
}) {
  const toast = useToast();
  const [profile, setProfile] = React.useState<"long" | "short">("long");
  const [musicId, setMusicId] = React.useState("");
  const [musicVolume, setMusicVolume] = React.useState(0.18);
  const [subtitles, setSubtitles] = React.useState(true);
  const [intro, setIntro] = React.useState(true);
  const [brand, setBrand] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const verifiedMusic = music.filter((m) => m.verified && m.commercial_use);

  async function render() {
    setBusy(true);
    try {
      const res = await apiPost<{ deduplicated: boolean }>(`/api/projects/${projectId}/jobs`, {
        kind: "render",
        options: {
          profile,
          musicAssetId: musicId || undefined,
          musicVolume,
          includeSubtitles: subtitles,
          includeIntro: intro,
          brandName: brand || undefined,
        },
      });
      toast.push({
        tone: "info",
        title: res.deduplicated ? "Render already queued" : "Render queued",
        description: "FFmpeg runs in the media worker, not in this request.",
      });
      onQueued();
    } catch (err) {
      toast.push({ tone: "error", title: "Could not queue render", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
      <Card>
        <CardHeader>
          <h3 className="text-[14px] font-semibold">Render settings</h3>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="Format" htmlFor="profile">
            <Select id="profile" value={profile} onChange={(e) => setProfile(e.target.value as "long" | "short")}>
              <option value="long">Long-form · 1920×1080 · 16:9</option>
              <option value="short">Short · 1080×1920 · 9:16</option>
            </Select>
          </Field>
          <Field
            label="Music bed"
            htmlFor="music"
            hint={verifiedMusic.length === 0 ? "No verified commercial-use music in the library yet — import and verify one first." : undefined}
          >
            <Select id="music" value={musicId} onChange={(e) => setMusicId(e.target.value)}>
              <option value="">No music</option>
              {verifiedMusic.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} · {m.category.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Music volume ${Math.round(musicVolume * 100)}%`} htmlFor="vol">
            <input
              id="vol"
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              value={musicVolume}
              onChange={(e) => setMusicVolume(Number(e.target.value))}
              className="mt-2 w-full accent-ember"
            />
          </Field>
          <div className="space-y-2 text-[13px] text-content-muted">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={subtitles} onChange={(e) => setSubtitles(e.target.checked)} className="h-3.5 w-3.5 accent-ember" />
              Burn in subtitles
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={intro} onChange={(e) => setIntro(e.target.checked)} className="h-3.5 w-3.5 accent-ember" />
              Add title card
            </label>
          </div>
          <Field label="Brand name on the title card" htmlFor="brand">
            <Input id="brand" value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={40} placeholder="Optional" />
          </Field>
          <Button variant="primary" className="w-full" onClick={render} loading={busy}>
            Queue render
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-[14px] font-semibold">Exports</h3>
        </CardHeader>
        <CardBody className="space-y-4">
          {exportsList.length === 0 ? (
            <p className="text-[13px] text-content-muted">No renders yet.</p>
          ) : (
            exportsList.map((exp) => (
              <div key={exp.id} className="space-y-2 rounded-lg border border-line p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] text-content">
                    {exp.profile === "short" ? "Vertical short" : "Long-form"} · {formatDuration(Number(exp.duration_seconds ?? 0))}
                  </span>
                  <Badge
                    tone={exp.status === "ready" ? "success" : exp.status === "failed" ? "danger" : "neutral"}
                  >
                    {exp.status}
                  </Badge>
                </div>
                {exp.status === "ready" && exp.storage_key ? (
                  <>
                    <video
                      controls
                      preload="metadata"
                      className="w-full rounded-md bg-black"
                      src={`/api/assets/${exp.storage_key.split("/").map(encodeURIComponent).join("/")}`}
                    />
                    <div className="flex items-center justify-between text-2xs text-content-faint">
                      <span>{formatBytes(Number(exp.size_bytes ?? 0))}</span>
                      <a
                        href={`/api/assets/${exp.storage_key.split("/").map(encodeURIComponent).join("/")}`}
                        download
                        className="inline-flex items-center gap-1 text-ember-bright hover:underline"
                      >
                        <Download size={12} aria-hidden /> Download MP4
                      </a>
                    </div>
                  </>
                ) : exp.status === "failed" ? (
                  <p className="text-2xs leading-5 text-[#F0A9A3]">{exp.error ?? "Render failed."}</p>
                ) : (
                  <p className="text-2xs text-content-faint">Rendering in the media worker…</p>
                )}
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export function CreatorPanel({
  projectId,
  jobs,
  onQueued,
}: {
  projectId: string;
  jobs: JobDTO[];
  onQueued: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [headline, setHeadline] = React.useState("");
  const [count, setCount] = React.useState(3);

  const shortsJob = jobs.find((j) => j.kind === "shorts" && j.status === "completed");
  const thumbJob = jobs.find((j) => j.kind === "thumbnail" && j.status === "completed");
  const shorts = (shortsJob?.result?.shorts ?? []) as { title: string; hook: string; script: string; estimatedSeconds: number; rationale: string }[];
  const thumbnail = thumbJob?.result as { key?: string; headline?: string } | undefined;

  async function queue(kind: "shorts" | "thumbnail", options: Record<string, unknown>) {
    setBusy(kind);
    try {
      await apiPost(`/api/projects/${projectId}/jobs`, { kind, options });
      toast.push({ tone: "info", title: `${kind === "shorts" ? "Shorts" : "Thumbnail"} queued` });
      onQueued();
    } catch (err) {
      toast.push({ tone: "error", title: "Could not queue", description: errMessage(err, "Try again.") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <h3 className="text-[14px] font-semibold">Vertical shorts</h3>
        </CardHeader>
        <CardBody className="space-y-3">
          <div className="flex items-end gap-2">
            <Field label="How many" htmlFor="short-count" className="w-28">
              <Select id="short-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            <Button variant="primary" onClick={() => queue("shorts", { count })} loading={busy === "shorts"}>
              Extract shorts
            </Button>
          </div>
          {shorts.length === 0 ? (
            <p className="text-[13px] text-content-muted">
              Shorts are scored from the story&apos;s most self-contained sections — concrete opening, dialogue, length fit.
            </p>
          ) : (
            <div className="space-y-3">
              {shorts.map((s, i) => (
                <div key={i} className="rounded-lg border border-line p-3">
                  <p className="text-[13px] font-medium">{s.title}</p>
                  <p className="mt-1 text-2xs text-content-faint">
                    {formatDuration(s.estimatedSeconds)} · {s.rationale}
                  </p>
                  <p className="mt-2 line-clamp-4 text-xs leading-5 text-content-muted">{s.script}</p>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-[14px] font-semibold">Thumbnail</h3>
        </CardHeader>
        <CardBody className="space-y-3">
          <Field label="Headline" htmlFor="headline" hint="Short, concrete, no clickbait punctuation.">
            <Input id="headline" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={70} placeholder="The room was already lit" />
          </Field>
          <Button
            variant="primary"
            onClick={() => queue("thumbnail", { headline })}
            loading={busy === "thumbnail"}
            disabled={headline.trim().length < 3}
          >
            Generate thumbnail
          </Button>
          {thumbnail?.key ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={`/api/assets/${thumbnail.key.split("/").map(encodeURIComponent).join("/")}`}
              alt="Generated thumbnail"
              className="aspect-video w-full rounded-lg object-cover"
            />
          ) : (
            <p className="text-[13px] text-content-muted">No thumbnail generated yet.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
