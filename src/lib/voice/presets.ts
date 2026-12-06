/**
 * Narrator presets. Each one is a set of synthesis parameters that any TTS
 * adapter can consume, so switching provider does not change the creative
 * choice — only the rendering quality.
 */
export interface VoicePreset {
  id: string;
  label: string;
  description: string;
  gender: "male" | "female" | "neutral";
  accent: string;
  /** Multiplier on base rate. */
  speed: number;
  /** Multiplier on base pitch. */
  pitch: number;
  /** 0..1 — used by providers that support style, and by the preview synth. */
  breathiness: number;
  language: string;
  tags: string[];
}

export const VOICE_PRESETS: VoicePreset[] = [
  {
    id: "narrator-deep",
    label: "The Archivist",
    description: "Low, close and unhurried. Reads like someone who has told this before.",
    gender: "male",
    accent: "neutral",
    speed: 0.92,
    pitch: 0.82,
    breathiness: 0.25,
    language: "en",
    tags: ["deep", "calm", "documentary"],
  },
  {
    id: "narrator-warm",
    label: "Night Radio",
    description: "Warm mid-range, gentle fall at the end of sentences.",
    gender: "female",
    accent: "neutral",
    speed: 0.95,
    pitch: 1.02,
    breathiness: 0.3,
    language: "en",
    tags: ["warm", "intimate"],
  },
  {
    id: "narrator-cold",
    label: "The Clinician",
    description: "Flat, precise, no comfort. Good for psychological horror.",
    gender: "neutral",
    accent: "neutral",
    speed: 1.0,
    pitch: 0.95,
    breathiness: 0.1,
    language: "en",
    tags: ["clinical", "detached"],
  },
  {
    id: "narrator-elder",
    label: "The Elder",
    description: "Slower, textured, folk-tale cadence.",
    gender: "male",
    accent: "neutral",
    speed: 0.86,
    pitch: 0.78,
    breathiness: 0.45,
    language: "en",
    tags: ["folk", "slow"],
  },
  {
    id: "narrator-british",
    label: "The Correspondent",
    description: "Neutral British accent, measured news cadence.",
    gender: "female",
    accent: "en-GB",
    speed: 1.0,
    pitch: 1.0,
    breathiness: 0.15,
    language: "en-GB",
    tags: ["british", "news"],
  },
  {
    id: "narrator-indian",
    label: "The Storyteller",
    description: "Indian English accent, natural storytelling rhythm.",
    gender: "male",
    accent: "en-IN",
    speed: 0.96,
    pitch: 0.9,
    breathiness: 0.2,
    language: "en-IN",
    tags: ["indian", "storyteller"],
  },
];

export function findPreset(id: string): VoicePreset | undefined {
  return VOICE_PRESETS.find((p) => p.id === id);
}
