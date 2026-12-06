import { z } from "zod";
import type { LlmProvider } from "@/lib/providers/llm/types";
import { genreLabel, targetWordCount, type StoryConfig } from "@/lib/story/config";
import { poolsFor } from "@/lib/story/genres";
import type { GeneratedStory, StorySection } from "@/lib/story/engine";
import { wordCount } from "@/lib/util/text";

const responseSchema = z.object({
  title: z.string().min(1).max(160),
  logline: z.string().min(1).max(400),
  sections: z
    .array(
      z.object({
        title: z.string().min(1).max(120),
        narration: z.string().min(40),
      }),
    )
    .min(3)
    .max(24),
});

export function buildStoryPrompt(cfg: StoryConfig): { system: string; user: string } {
  const pools = poolsFor(cfg.genre);
  const words = targetWordCount(cfg.durationMinutes);
  const system = [
    "You are a professional horror fiction writer and story editor for an audio-first production studio.",
    "Write ORIGINAL prose. Never reproduce or closely paraphrase any existing published story, character or scene.",
    "Avoid graphic cruelty to children or animals, and avoid glorifying real-world violence.",
    "Return ONLY minified JSON matching the requested schema — no markdown fences, no commentary.",
  ].join(" ");

  const user = `Write a ${cfg.durationMinutes}-minute narrated horror story (about ${words} words total) for an audio-first production.

Genre: ${genreLabel(cfg.genre, cfg.customGenre)}${cfg.customGenre ? ` (${cfg.customGenre})` : ""}
Setting: ${cfg.setting || "choose something specific and enclosed"}
Characters: ${cfg.characters || "two characters, one of whom is withholding something"}
Mood: ${cfg.mood}
Suspense level: ${cfg.suspenseLevel}/5
Pacing: ${cfg.pacing.replace("_", " ")}
Dialogue intensity: ${cfg.dialogueIntensity}/5
Narrative perspective: ${cfg.perspective.replace(/_/g, " ")}
Ending type: ${cfg.ending.replace(/_/g, " ")}
Audience: ${cfg.audience}
Narrator personality: ${cfg.narratorPersonality}
Language: ${cfg.language}

Craft requirements:
- Escalate by removing the protagonist's options, not by raising volume.
- Place one wrong detail inside an otherwise ordinary room.
- Use concrete sensory detail; avoid describing emotions by name.
- Each section must end on forward pressure.
- Reference material you may draw on for texture (do not copy): ${pools.motifs.join(", ")}.

Return JSON exactly like:
{"title":"...","logline":"...","sections":[{"title":"...","narration":"..."}]}
Aim for ${Math.max(3, Math.min(14, Math.round(cfg.durationMinutes * 0.5) + 2))} sections.`;
  return { system, user };
}

export function parseStoryResponse(raw: string, cfg: StoryConfig): GeneratedStory {
  const cleaned = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Tolerate a model that wrapped JSON in prose: take the outermost object.
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("Provider response was not JSON.");
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const data = responseSchema.parse(parsed);
  const sections: StorySection[] = data.sections.map((s, i) => ({
    index: i,
    title: s.title,
    beatId: "llm",
    narration: s.narration.trim(),
    targetWords: Math.round(targetWordCount(cfg.durationMinutes) / data.sections.length),
    tension: 0.5,
  }));
  const body = sections.map((s) => `## ${s.title}\n\n${s.narration}`).join("\n\n");
  return {
    title: cfg.title?.trim() || data.title,
    logline: data.logline,
    outline: sections.map((s) => ({
      index: s.index,
      title: s.title,
      beatId: "llm",
      summary: "",
      targetWords: s.targetWords,
    })),
    sections,
    body,
    engine: "local-deterministic", // replaced by caller with the real provider id
    meta: {
      seed: 0,
      wordCount: wordCount(body.replace(/^##.*$/gm, "")),
      targetWords: targetWordCount(cfg.durationMinutes),
      durationMinutes: cfg.durationMinutes,
      genreLabel: genreLabel(cfg.genre, cfg.customGenre),
      perspective: cfg.perspective,
    },
  };
}

export async function generateStoryWithLlm(
  cfg: StoryConfig,
  provider: LlmProvider,
): Promise<GeneratedStory> {
  const { system, user } = buildStoryPrompt(cfg);
  const result = await provider.generate({
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    json: true,
    maxTokens: Math.min(8000, Math.max(1500, cfg.durationMinutes * 220)),
    temperature: 0.85,
  });
  const story = parseStoryResponse(result.text, cfg);
  return { ...story, engine: "local-deterministic", meta: { ...story.meta, seed: 0 } };
}
