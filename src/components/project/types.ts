export interface ProjectDTO {
  id: string;
  title: string;
  description: string | null;
  genre: string;
  format: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface StoryDTO {
  id: string;
  title: string;
  logline: string | null;
  body: string;
  word_count: number;
  status: string;
  engine: string;
  engine_note: string | null;
  version: number;
  config: Record<string, unknown>;
  evaluation: {
    overall?: number;
    dimensions?: { key: string; label: string; score: number; detail: string }[];
    summary?: string;
    method?: string;
  };
  continuity: {
    ok?: boolean;
    issues?: { code: string; severity: "info" | "warning" | "error"; message: string; sectionIndex?: number }[];
  };
  updated_at: string;
}

export interface SceneDTO {
  id: string;
  story_id: string;
  position: number;
  title: string;
  narration: string;
  visual_prompt: string;
  duration_seconds: string | number;
  image_key: string | null;
  audio_key: string | null;
  status: string;
}

export interface JobDTO {
  id: string;
  kind: string;
  status: "pending" | "processing" | "completed" | "failed" | "cancelled";
  progress: number;
  error: string | null;
  result: Record<string, unknown> | null;
  created_at: string;
  finished_at: string | null;
}

export interface ExportDTO {
  id: string;
  profile: string;
  status: string;
  storage_key: string | null;
  duration_seconds: string | number | null;
  size_bytes: string | number | null;
  created_at: string;
  error: string | null;
  manifest: Record<string, unknown>;
}

export interface VoiceDTO {
  id: string;
  name: string;
  provider: string;
  provider_voice: string;
  language: string;
  accent: string;
  gender: string;
  speed: string | number;
  pitch: string | number;
  style: string;
  is_default: boolean;
}

export interface VersionDTO {
  version: number;
  change_summary: string | null;
  created_at: string;
}

export interface MusicDTO {
  id: string;
  title: string;
  kind: string;
  category: string;
  duration_seconds: string | number | null;
  licence_type: string;
  attribution: string | null;
  commercial_use: boolean;
  verified: boolean;
}
