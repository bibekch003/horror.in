import { z } from "zod";
import { storyConfigSchema } from "@/lib/story/config";

const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);

export const registerSchema = z.object({
  email,
  password: z.string().min(10, "Password must be at least 10 characters.").max(200),
  displayName: z.string().trim().min(2, "Tell us what to call you.").max(60),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required.").max(200),
});

export const createProjectSchema = z.object({
  title: z.string().trim().min(2, "Give the project a title.").max(120),
  description: z.string().trim().max(2000).optional(),
  genre: z.string().trim().max(60).default("psychological_horror"),
  format: z.enum(["long", "short"]).default("long"),
});

export const updateProjectSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  genre: z.string().trim().max(60).optional(),
  format: z.enum(["long", "short"]).optional(),
  status: z.enum(["draft", "in_production", "completed", "archived"]).optional(),
});

export const generateStorySchema = z.object({
  config: storyConfigSchema,
  preferProvider: z.boolean().default(true),
});

export const updateStorySchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  logline: z.string().trim().max(400).optional(),
  body: z.string().max(400_000).optional(),
  changeSummary: z.string().trim().max(200).optional(),
});

export const regenerateSectionSchema = z.object({
  sectionIndex: z.number().int().min(0).max(40),
  instruction: z.string().trim().max(300).optional(),
});

export const voiceProfileSchema = z.object({
  name: z.string().trim().min(1).max(60),
  provider: z.string().trim().min(1).max(40).default("local-preview"),
  providerVoice: z.string().trim().min(1).max(80).default("narrator-deep"),
  language: z.string().trim().min(2).max(20).default("en"),
  accent: z.string().trim().max(40).default("neutral"),
  gender: z.enum(["male", "female", "neutral"]).default("neutral"),
  speed: z.number().min(0.5).max(2).default(1),
  pitch: z.number().min(0.5).max(2).default(1),
  style: z.string().trim().max(40).default("calm"),
});

export const narrationRequestSchema = z.object({
  voiceProfileId: z.string().uuid().optional(),
  /** Built-in narrator preset, used when no saved profile is supplied. */
  presetId: z.string().trim().max(40).optional(),
  sceneIds: z.array(z.string().uuid()).max(60).optional(),
});

export const renderRequestSchema = z.object({
  profile: z.enum(["long", "short"]).default("long"),
  musicAssetId: z.string().uuid().optional(),
  musicVolume: z.number().min(0).max(1).default(0.18),
  includeSubtitles: z.boolean().default(true),
  includeIntro: z.boolean().default(true),
  brandName: z.string().trim().max(40).optional(),
  /** Fast 720p preview instead of the full-resolution master. */
  previewQuality: z.boolean().default(false),
});

export const shortsRequestSchema = z.object({
  count: z.number().int().min(1).max(5).default(3),
});

export const thumbnailRequestSchema = z.object({
  headline: z.string().trim().min(1).max(70),
  subline: z.string().trim().max(90).optional(),
  sceneId: z.string().uuid().optional(),
});

export const referenceUploadSchema = z.object({
  title: z.string().trim().min(2).max(160),
  sourceType: z.enum(["upload", "public_domain", "licensed", "url"]),
  url: z.string().url().max(500).optional(),
  licence: z.string().trim().min(2).max(80),
  attribution: z.string().trim().max(300).optional(),
  content: z.string().max(200_000).optional(),
});

export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const adminUserUpdateSchema = z.object({
  role: z.enum(["user", "admin"]).optional(),
  status: z.enum(["active", "suspended"]).optional(),
  plan: z.enum(["free", "creator", "professional", "studio"]).optional(),
  creditDelta: z.number().int().min(-10_000).max(10_000).optional(),
});

export const flagUpdateSchema = z.object({
  key: z.string().trim().min(1).max(60),
  enabled: z.boolean(),
});
