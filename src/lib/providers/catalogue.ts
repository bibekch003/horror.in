import { env } from "@/lib/env";
import { llmProviderCatalogue } from "@/lib/providers/llm/adapters";
import type { ProviderInfo } from "@/lib/providers/types";

/** Everything the UI needs to explain what is available and what is missing. */
export function providerCatalogue(): Record<string, ProviderInfo[]> {
  const e = env();
  const tts: ProviderInfo[] = [
    {
      id: "local-preview",
      label: "Offline preview voice (built in)",
      kind: "tts",
      configured: true,
      note: "Robotic formant synthesis for timing previews. Not production narration.",
      requiresKey: false,
    },
    {
      id: "openai-compatible",
      label: "OpenAI-compatible speech endpoint",
      kind: "tts",
      configured: e.TTS_PROVIDER === "openai-compatible" && Boolean(e.TTS_BASE_URL),
      note: e.TTS_BASE_URL ? `Endpoint ${e.TTS_BASE_URL}` : "Set TTS_BASE_URL (+ TTS_API_KEY) to enable.",
      requiresKey: true,
    },
    {
      id: "kokoro",
      label: "Kokoro TTS server",
      kind: "tts",
      configured: e.TTS_PROVIDER === "kokoro" && Boolean(e.TTS_BASE_URL),
      note: e.TTS_BASE_URL ? `Endpoint ${e.TTS_BASE_URL}` : "Run a Kokoro HTTP server and set TTS_BASE_URL.",
      requiresKey: false,
    },
    {
      id: "piper",
      label: "Piper TTS server",
      kind: "tts",
      configured: e.TTS_PROVIDER === "piper" && Boolean(e.TTS_BASE_URL),
      note: e.TTS_BASE_URL ? `Endpoint ${e.TTS_BASE_URL}` : "Run piper-http and set TTS_BASE_URL.",
      requiresKey: false,
    },
    {
      id: "elevenlabs",
      label: "ElevenLabs",
      kind: "tts",
      configured: e.TTS_PROVIDER === "elevenlabs" && Boolean(e.TTS_API_KEY),
      note: e.TTS_API_KEY ? "API key configured" : "Set TTS_API_KEY to enable.",
      requiresKey: true,
    },
  ];

  const image: ProviderInfo[] = [
    {
      id: "placeholder",
      label: "Procedural placeholder art (built in)",
      kind: "image",
      configured: true,
      note: "Deterministic atmospheric artwork for storyboarding. Labelled as placeholder in exports.",
      requiresKey: false,
    },
    {
      id: "openai-compatible",
      label: "OpenAI-compatible image endpoint",
      kind: "image",
      configured: e.IMAGE_PROVIDER === "openai-compatible" && Boolean(e.IMAGE_BASE_URL),
      note: e.IMAGE_BASE_URL ? `Endpoint ${e.IMAGE_BASE_URL}` : "Set IMAGE_BASE_URL (+ IMAGE_API_KEY) to enable.",
      requiresKey: true,
    },
    {
      id: "stability",
      label: "Stability AI",
      kind: "image",
      configured: e.IMAGE_PROVIDER === "stability" && Boolean(e.IMAGE_API_KEY),
      note: e.IMAGE_API_KEY ? "API key configured" : "Set IMAGE_API_KEY to enable.",
      requiresKey: true,
    },
  ];

  const video: ProviderInfo[] = [
    {
      id: "ffmpeg",
      label: "FFmpeg local renderer (built in)",
      kind: "video",
      configured: true,
      note: "H.264 MP4, 1920×1080 or 1080×1920. Runs in the media worker.",
      requiresKey: false,
    },
  ];

  const storage: ProviderInfo[] = [
    {
      id: "local",
      label: "Local filesystem",
      kind: "storage",
      configured: e.STORAGE_DRIVER === "local",
      note: e.STORAGE_DRIVER === "local" ? `Writing to ${e.STORAGE_LOCAL_DIR}` : "Not selected.",
      requiresKey: false,
    },
    {
      id: "s3",
      label: "S3-compatible object storage",
      kind: "storage",
      configured: e.STORAGE_DRIVER === "s3",
      note: e.STORAGE_DRIVER === "s3" ? `Bucket ${e.S3_BUCKET ?? "(unset)"}` : "Set STORAGE_DRIVER=s3 to enable.",
      requiresKey: true,
    },
    {
      id: "supabase",
      label: "Supabase Storage",
      kind: "storage",
      configured: e.STORAGE_DRIVER === "supabase",
      note: e.STORAGE_DRIVER === "supabase" ? `Bucket ${e.SUPABASE_BUCKET ?? "(unset)"}` : "Set STORAGE_DRIVER=supabase to enable.",
      requiresKey: true,
    },
  ];

  return { llm: llmProviderCatalogue(), tts, image, video, storage };
}

export function activeProviders() {
  const e = env();
  return {
    llm: e.LLM_PROVIDER === "local" ? "local (built-in engine)" : e.LLM_PROVIDER,
    tts: e.TTS_PROVIDER,
    image: e.IMAGE_PROVIDER,
    video: "ffmpeg",
    storage: e.STORAGE_DRIVER,
  };
}
