"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, apiPost } from "@/lib/client/api";
import { DURATIONS, GENRES, GENRE_LABELS, PERSPECTIVES, PACING, ENDINGS, AUDIENCES } from "@/lib/story/config";

interface Props {
  credits: number;
  providers: Record<string, string>;
}

const STEPS = ["Drafting structure", "Writing sections", "Planning scenes", "Scoring quality"] as const;

export function StudioForm({ credits, providers }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = React.useState("");
  const [genre, setGenre] = React.useState<string>("psychological_horror");
  const [customGenre, setCustomGenre] = React.useState("");
  const [duration, setDuration] = React.useState(10);
  const [perspective, setPerspective] = React.useState<string>("third_limited");
  const [setting, setSetting] = React.useState("");
  const [characters, setCharacters] = React.useState("");
  const [mood, setMood] = React.useState("quiet dread");
  const [suspense, setSuspense] = React.useState(3);
  const [pacing, setPacing] = React.useState<string>("slow_burn");
  const [dialogue, setDialogue] = React.useState(2);
  const [ending, setEnding] = React.useState<string>("ambiguous");
  const [audience, setAudience] = React.useState<string>("mature");
  const [narrator, setNarrator] = React.useState("measured, low and unhurried");
  const [preferProvider, setPreferProvider] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [step, setStep] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 900);
    return () => window.clearInterval(timer);
  }, [busy]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (setting.trim().length < 2) {
      setError("Describe where this happens — a place is what makes horror specific.");
      return;
    }
    setBusy(true);
    setStep(0);
    try {
      const project = await apiPost<{ id: string }>("/api/projects", {
        title: title.trim() || setting.trim().slice(0, 80),
        genre,
        format: "long",
      });
      const result = await apiPost<{ storyId: string; engine: string; fallbackReason: string | null; sceneCount: number }>(
        `/api/projects/${project.id}/story`,
        {
          preferProvider,
          config: {
            genre,
            customGenre: genre === "custom" ? customGenre : undefined,
            durationMinutes: duration,
            perspective,
            setting,
            characters,
            mood,
            suspenseLevel: suspense,
            pacing,
            dialogueIntensity: dialogue,
            ending,
            language: "English",
            audience,
            narratorPersonality: narrator,
            title: title.trim() || undefined,
          },
        },
      );
      if (result.fallbackReason) {
        toast.push({
          tone: "info",
          title: "Used the built-in engine",
          description: `The configured model was unavailable: ${result.fallbackReason}`,
        });
      }
      toast.push({
        tone: "success",
        title: "Story ready",
        description: `${result.sceneCount} scenes planned with ${result.engine}.`,
      });
      router.push(`/projects/${project.id}`);
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Generation failed. Please try again.";
      setError(message);
      toast.push({ tone: "error", title: "Could not generate", description: message });
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
      <div className="space-y-5">
        <Card>
          <CardBody className="space-y-4">
            <Field label="Working title" htmlFor="title" hint="Optional — the engine proposes one if you leave it blank.">
              <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="The Second Hour" />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Genre" htmlFor="genre">
                <Select id="genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
                  {GENRES.map((g) => (
                    <option key={g} value={g}>
                      {GENRE_LABELS[g]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Runtime" htmlFor="duration">
                <Select id="duration" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                  {DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} minutes
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {genre === "custom" ? (
              <Field label="Custom genre" htmlFor="customGenre">
                <Input id="customGenre" value={customGenre} onChange={(e) => setCustomGenre(e.target.value)} maxLength={80} placeholder="e.g. monsoon gothic" />
              </Field>
            ) : null}

            <Field
              label="Setting"
              htmlFor="setting"
              hint="Be specific. A named place with one wrong detail beats a general mood."
            >
              <Textarea
                id="setting"
                value={setting}
                onChange={(e) => setSetting(e.target.value)}
                rows={2}
                maxLength={160}
                required
                placeholder="A rented flat above a shuttered shop, third floor, one stairwell light"
              />
            </Field>

            <Field label="Characters" htmlFor="characters" hint="Comma separated. The first name becomes the protagonist.">
              <Input
                id="characters"
                value={characters}
                onChange={(e) => setCharacters(e.target.value)}
                maxLength={400}
                placeholder="Mira, a night nurse; Arun, her brother"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Narrative perspective" htmlFor="perspective">
                <Select id="perspective" value={perspective} onChange={(e) => setPerspective(e.target.value)}>
                  {PERSPECTIVES.map((p) => (
                    <option key={p} value={p}>
                      {p.replace(/_/g, " ")}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Ending" htmlFor="ending">
                <Select id="ending" value={ending} onChange={(e) => setEnding(e.target.value)}>
                  {ENDINGS.map((v) => (
                    <option key={v} value={v}>
                      {v.replace(/_/g, " ")}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Mood" htmlFor="mood">
                <Input id="mood" value={mood} onChange={(e) => setMood(e.target.value)} maxLength={80} />
              </Field>
              <Field label="Narrator personality" htmlFor="narrator">
                <Input id="narrator" value={narrator} onChange={(e) => setNarrator(e.target.value)} maxLength={80} />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={`Suspense ${suspense}/5`} htmlFor="suspense">
                <input
                  id="suspense"
                  type="range"
                  min={1}
                  max={5}
                  value={suspense}
                  onChange={(e) => setSuspense(Number(e.target.value))}
                  className="mt-2.5 w-full accent-ember"
                />
              </Field>
              <Field label={`Dialogue ${dialogue}/5`} htmlFor="dialogue">
                <input
                  id="dialogue"
                  type="range"
                  min={0}
                  max={5}
                  value={dialogue}
                  onChange={(e) => setDialogue(Number(e.target.value))}
                  className="mt-2.5 w-full accent-ember"
                />
              </Field>
              <Field label="Pacing" htmlFor="pacing">
                <Select id="pacing" value={pacing} onChange={(e) => setPacing(e.target.value)}>
                  {PACING.map((p) => (
                    <option key={p} value={p}>
                      {p.replace(/_/g, " ")}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Audience" htmlFor="audience">
              <Select id="audience" value={audience} onChange={(e) => setAudience(e.target.value)}>
                {AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {a.replace(/_/g, " ")}
                  </option>
                ))}
              </Select>
            </Field>
          </CardBody>
        </Card>
      </div>

      <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardBody className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="label">Engine</span>
              <Badge tone={providers.llm?.startsWith("local") ? "neutral" : "forest"}>{providers.llm}</Badge>
            </div>
            <label className="flex items-start gap-2.5 text-[13px] leading-5 text-content-muted">
              <input
                type="checkbox"
                checked={preferProvider}
                onChange={(e) => setPreferProvider(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-ember"
              />
              <span>
                Use the configured language model when available. If it fails, the built-in engine writes the story and
                the result says so.
              </span>
            </label>
            <div className="rule pt-3 text-2xs leading-5 text-content-faint">
              <p>
                <span className="text-content-muted">Credits:</span> {credits} remaining · 1 per story generation
              </p>
              <p className="mt-1">
                <span className="text-content-muted">Output:</span> ~{Math.round(duration * 150)} words across ~
                {Math.max(5, Math.min(16, Math.round(duration * 0.6) + 3))} sections
              </p>
            </div>
            {error ? (
              <p role="alert" className="rounded-lg border border-signal-danger/40 bg-signal-danger/10 px-3 py-2 text-[13px] text-[#F0A9A3]">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} disabled={credits < 1}>
              <Sparkles size={15} aria-hidden /> {busy ? STEPS[step] : "Generate production"}
            </Button>
            {credits < 1 ? (
              <p className="text-center text-2xs text-content-faint">
                No credits left. An administrator can top up your balance on the free plan.
              </p>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-2 text-2xs leading-5 text-content-faint">
            <p className="label">What happens next</p>
            <p>1. Story, sections and word budget.</p>
            <p>2. Scene plan with visual prompts and timings.</p>
            <p>3. Quality and continuity reports you can act on.</p>
            <p>4. Narration, images and the render are queued separately — nothing heavy runs inside this request.</p>
          </CardBody>
        </Card>
      </div>
    </form>
  );
}
