import { configuredLlmProvider } from "@/lib/providers/llm/adapters";
import { ProviderRequestError, ProviderUnavailableError } from "@/lib/providers/types";
import { generateLocalStory, type GeneratedStory } from "@/lib/story/engine";
import { generateStoryWithLlm } from "@/lib/story/llm";
import { planScenes, type PlannedScene } from "@/lib/story/scenes";
import type { StoryConfig } from "@/lib/story/config";

export interface GenerationOutcome {
  story: GeneratedStory;
  scenes: PlannedScene[];
  engine: string;
  /** Present when the requested provider failed and a fallback was used. */
  fallbackReason?: string;
  providerConfigured: boolean;
}

/**
 * Single entry point for story generation.
 *
 * `preferProvider: true` attempts the configured LLM first and falls back to
 * the local engine — but the fallback is always reported back to the caller so
 * the UI can say which engine produced the text. We never claim an external
 * model ran when it did not.
 */
export async function generateStory(
  cfg: StoryConfig,
  opts: { preferProvider?: boolean; seed?: string } = {},
): Promise<GenerationOutcome> {
  const provider = configuredLlmProvider();
  const wantProvider = opts.preferProvider !== false && provider !== null;

  if (wantProvider && provider) {
    try {
      const story = await generateStoryWithLlm(cfg, provider);
      return {
        story: { ...story, engine: provider.info().id },
        scenes: planScenes(story.sections, cfg),
        engine: provider.info().id,
        providerConfigured: true,
      };
    } catch (err) {
      const reason =
        err instanceof ProviderUnavailableError || err instanceof ProviderRequestError
          ? `${err.provider}: ${err.message}`
          : (err as Error).message;
      const story = generateLocalStory(cfg, opts.seed);
      return {
        story,
        scenes: planScenes(story.sections, cfg),
        engine: "local-deterministic",
        fallbackReason: reason,
        providerConfigured: true,
      };
    }
  }

  const story = generateLocalStory(cfg, opts.seed);
  return {
    story,
    scenes: planScenes(story.sections, cfg),
    engine: "local-deterministic",
    providerConfigured: provider !== null,
  };
}

export * from "@/lib/story/config";
export * from "@/lib/story/engine";
export * from "@/lib/story/continuity";
export * from "@/lib/story/evaluate";
export * from "@/lib/story/scenes";
export * from "@/lib/story/shorts";
