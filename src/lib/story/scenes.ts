import type { StoryConfig } from "@/lib/story/config";
import { poolsFor } from "@/lib/story/genres";
import type { StorySection } from "@/lib/story/engine";
import { truncate } from "@/lib/util/text";

export interface PlannedScene {
  position: number;
  title: string;
  narration: string;
  visualPrompt: string;
  durationSeconds: number;
}

const LIGHTING = ["low key single source", "cold moonlight through blinds", "sodium streetlight spill", "flickering practical bulb", "grey overcast dawn", "candle-warm and unstable"];
const CAMERA = ["slow push in", "static wide", "handheld medium close", "high angle looking down a corridor", "over-the-shoulder", "slow dolly along a wall"];
const TEXTURE = ["fine film grain", "slight lens breathing", "shallow depth of field", "muted desaturated palette", "wet surfaces with specular highlights"];

/**
 * Converts story sections into production scenes with an image prompt.
 * Prompts are assembled from the story's own setting and mood so visuals stay
 * consistent across a project.
 */
export function planScenes(sections: StorySection[], cfg: StoryConfig): PlannedScene[] {
  const pools = poolsFor(cfg.genre);
  return sections.map((section, i) => {
    const lighting = LIGHTING[i % LIGHTING.length];
    const camera = CAMERA[i % CAMERA.length];
    const texture = TEXTURE[i % TEXTURE.length];
    const place = cfg.setting.trim() || pools.places[i % pools.places.length];
    const object = pools.objects[i % pools.objects.length];
    const prompt = [
      `Cinematic still, ${cfg.mood} atmosphere, ${place}.`,
      `Key element: ${object}.`,
      `Lighting: ${lighting}. Camera: ${camera}.`,
      `Texture: ${texture}.`,
      `Mood reference: ${cfg.mood}; suspense ${cfg.suspenseLevel}/5.`,
      "No text, no watermark, no logos.",
    ].join(" ");
    // Narration pace: 150 wpm -> seconds. Minimum 6s so a still reads.
    const words = section.narration.trim().split(/\s+/).filter(Boolean).length;
    const durationSeconds = Math.max(6, Math.round((words / 150) * 60));
    return {
      position: i,
      title: section.title,
      narration: section.narration,
      visualPrompt: truncate(prompt, 900),
      durationSeconds,
    };
  });
}
