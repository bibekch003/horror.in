import { describe, expect, it } from "vitest";
import { generateLocalStory } from "@/lib/story/engine";
import { storyConfigSchema, targetWordCount } from "@/lib/story/config";
import { checkContinuity } from "@/lib/story/continuity";
import { evaluateStory } from "@/lib/story/evaluate";
import { planScenes } from "@/lib/story/scenes";
import { buildShortCandidates } from "@/lib/story/shorts";
import { wordCount } from "@/lib/util/text";

const base = storyConfigSchema.parse({
  genre: "psychological_horror",
  durationMinutes: 10,
  setting: "a rented flat above a shuttered shop",
  characters: "Mira, Arun",
  mood: "quiet dread",
  suspenseLevel: 4,
  pacing: "slow_burn",
  dialogueIntensity: 3,
  perspective: "third_limited",
  ending: "ambiguous",
});

describe("local story engine", () => {
  it("is deterministic for the same seed", () => {
    const a = generateLocalStory(base, "seed-1");
    const b = generateLocalStory(base, "seed-1");
    expect(a.body).toBe(b.body);
    expect(a.title).toBe(b.title);
  });

  it("produces different prose for a different seed", () => {
    const a = generateLocalStory(base, "seed-1");
    const b = generateLocalStory(base, "seed-2");
    expect(a.body).not.toBe(b.body);
  });

  it("hits the word budget within a reasonable tolerance", () => {
    const story = generateLocalStory(base, "budget");
    const target = targetWordCount(base.durationMinutes);
    const words = wordCount(story.body.replace(/^##.*$/gm, ""));
    expect(words).toBeGreaterThan(target * 0.75);
    expect(words).toBeLessThan(target * 1.6);
  });

  it("creates a section per beat with narration", () => {
    const story = generateLocalStory(base, "sections");
    expect(story.sections.length).toBeGreaterThanOrEqual(5);
    for (const section of story.sections) {
      expect(section.narration.trim().length).toBeGreaterThan(80);
      expect(section.title.length).toBeGreaterThan(0);
    }
    expect(story.body).toContain("## ");
  });

  it("uses the characters supplied by the creator", () => {
    const story = generateLocalStory(base, "characters");
    expect(story.body).toContain("Mira");
  });

  it("keeps the requested perspective", () => {
    const first = generateLocalStory({ ...base, perspective: "first_person" }, "pov");
    expect(/\b(I|my)\b/.test(first.body)).toBe(true);
  });

  it("scales section count with duration", () => {
    const short = generateLocalStory({ ...base, durationMinutes: 5 }, "d5");
    const long = generateLocalStory({ ...base, durationMinutes: 30 }, "d30");
    expect(long.sections.length).toBeGreaterThan(short.sections.length);
  });

  it("never returns an empty body for every genre", () => {
    const genres = ["paranormal_horror", "crime_fiction", "mystery", "survival_horror", "urban_legend", "sci_fi_horror", "creature_horror", "folk_horror", "historical_horror", "supernatural_fiction", "custom"] as const;
    for (const genre of genres) {
      const story = generateLocalStory({ ...base, genre }, `g-${genre}`);
      expect(wordCount(story.body)).toBeGreaterThan(300);
    }
  });
});

describe("scene planning", () => {
  it("creates one scene per section with a prompt and duration", () => {
    const story = generateLocalStory(base, "scenes");
    const scenes = planScenes(story.sections, base);
    expect(scenes.length).toBe(story.sections.length);
    for (const scene of scenes) {
      expect(scene.visualPrompt.length).toBeGreaterThan(30);
      expect(scene.durationSeconds).toBeGreaterThanOrEqual(6);
      expect(scene.narration.length).toBeGreaterThan(0);
    }
    expect(scenes.map((s) => s.position)).toEqual(scenes.map((_, i) => i));
  });
});

describe("continuity checking", () => {
  it("flags a verbatim repeated sentence", () => {
    const line = "The corridor held its heat like a held breath and would not let it go anywhere at all.";
    const body = `## One\n\n${line}\n\n## Two\n\n${line}`;
    const report = checkContinuity(body, {});
    expect(report.issues.some((i) => i.code === "repeated_sentence")).toBe(true);
  });

  it("flags a character that never appears", () => {
    const report = checkContinuity("## One\n\nA room, a door, and nothing else worth naming in the dark.", {
      characters: ["Kavya"],
    });
    expect(report.issues.some((i) => i.code === "character_missing")).toBe(true);
  });

  it("reports ok for generated prose", () => {
    const story = generateLocalStory(base, "continuity");
    const report = checkContinuity(story.body, { characters: ["Mira"], perspective: "third_limited" });
    expect(report.issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });
});

describe("quality evaluation", () => {
  it("scores every dimension between 0 and 100", () => {
    const story = generateLocalStory(base, "eval");
    const evaluation = evaluateStory(story.body, base);
    expect(evaluation.overall).toBeGreaterThan(0);
    expect(evaluation.overall).toBeLessThanOrEqual(100);
    expect(evaluation.dimensions.length).toBeGreaterThanOrEqual(5);
    for (const d of evaluation.dimensions) {
      expect(d.score).toBeGreaterThanOrEqual(0);
      expect(d.score).toBeLessThanOrEqual(100);
    }
    expect(evaluation.method).toBe("heuristic");
  });

  it("scores a too-short body lower on length", () => {
    const story = generateLocalStory(base, "eval2");
    const short = evaluateStory("## One\n\nA door.", base);
    const full = evaluateStory(story.body, base);
    const shortLen = short.dimensions.find((d) => d.key === "length")!.score;
    const fullLen = full.dimensions.find((d) => d.key === "length")!.score;
    expect(shortLen).toBeLessThan(fullLen);
  });
});

describe("shorts", () => {
  it("returns ranked candidates with hooks and scripts", () => {
    const story = generateLocalStory({ ...base, durationMinutes: 15 }, "shorts");
    const shorts = buildShortCandidates(story.body, base, 3);
    expect(shorts.length).toBe(3);
    for (const s of shorts) {
      expect(s.script.length).toBeGreaterThan(50);
      expect(s.hook.length).toBeGreaterThan(10);
      expect(s.estimatedSeconds).toBeGreaterThan(0);
      expect(s.score).toBeGreaterThanOrEqual(0);
    }
  });
});
