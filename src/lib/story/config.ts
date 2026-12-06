import { z } from "zod";

export const GENRES = [
  "psychological_horror",
  "paranormal_horror",
  "crime_fiction",
  "mystery",
  "survival_horror",
  "urban_legend",
  "sci_fi_horror",
  "creature_horror",
  "folk_horror",
  "historical_horror",
  "supernatural_fiction",
  "custom",
] as const;
export type Genre = (typeof GENRES)[number];

export const GENRE_LABELS: Record<Genre, string> = {
  psychological_horror: "Psychological horror",
  paranormal_horror: "Paranormal horror",
  crime_fiction: "Crime-inspired fiction",
  mystery: "Mystery",
  survival_horror: "Survival horror",
  urban_legend: "Urban legend",
  sci_fi_horror: "Sci-fi horror",
  creature_horror: "Creature horror",
  folk_horror: "Folk horror",
  historical_horror: "Historical horror",
  supernatural_fiction: "Supernatural fiction",
  custom: "Custom genre",
};

export const PERSPECTIVES = ["first_person", "third_limited", "third_omniscient", "second_person"] as const;
export const ENDINGS = ["bleak", "ambiguous", "costly_escape", "twist", "bittersweet"] as const;
export const PACING = ["slow_burn", "measured", "relentless"] as const;
export const AUDIENCES = ["general", "young_adult", "mature"] as const;
export const DURATIONS = [5, 10, 15, 20, 30] as const;

export const storyConfigSchema = z.object({
  genre: z.enum(GENRES),
  customGenre: z.string().trim().max(80).optional(),
  durationMinutes: z.number().int().min(1).max(90),
  perspective: z.enum(PERSPECTIVES).default("third_limited"),
  setting: z.string().trim().min(2).max(160),
  characters: z.string().trim().max(400).default(""),
  mood: z.string().trim().max(80).default("quiet dread"),
  suspenseLevel: z.number().int().min(1).max(5).default(3),
  pacing: z.enum(PACING).default("slow_burn"),
  dialogueIntensity: z.number().int().min(0).max(5).default(2),
  ending: z.enum(ENDINGS).default("ambiguous"),
  language: z.string().trim().max(40).default("English"),
  audience: z.enum(AUDIENCES).default("mature"),
  narratorPersonality: z.string().trim().max(80).default("measured, low and unhurried"),
  title: z.string().trim().max(120).optional(),
});

export type StoryConfig = z.infer<typeof storyConfigSchema>;

/** Words per minute used for narration budgeting (measured, audiobook pace). */
export const WORDS_PER_MINUTE = 150;

export function targetWordCount(minutes: number): number {
  return Math.round(minutes * WORDS_PER_MINUTE);
}

export function genreLabel(genre: string, customGenre?: string): string {
  if (genre === "custom") return customGenre?.trim() || "Custom";
  return GENRE_LABELS[genre as Genre] ?? "Horror";
}
