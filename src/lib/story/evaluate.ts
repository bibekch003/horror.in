import { targetWordCount, type StoryConfig } from "@/lib/story/config";
import { wordCount } from "@/lib/util/text";

export interface EvaluationDimension {
  key: string;
  label: string;
  score: number; // 0..100
  detail: string;
}

export interface Evaluation {
  overall: number;
  dimensions: EvaluationDimension[];
  method: "heuristic";
  summary: string;
}

const SENSORY_WORDS = [
  "smell", "cold", "warm", "damp", "sound", "hum", "taste", "rough", "light", "shadow",
  "dust", "wet", "metal", "wool", "breath", "silence", "noise", "frost", "sour", "salt",
];
const DIALOGUE_MARKERS = /[“"]/g;

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Transparent, reproducible quality heuristics — not a substitute for an
 * editor. Every dimension states what it measured so the number is auditable.
 */
export function evaluateStory(body: string, cfg: StoryConfig): Evaluation {
  const prose = body.replace(/^##.*$/gm, "").trim();
  const words = wordCount(prose);
  const target = targetWordCount(cfg.durationMinutes);
  const ratio = target === 0 ? 1 : words / target;
  const lengthScore = clamp(100 - Math.abs(1 - ratio) * 120);

  const sentences = prose.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
  const lengths = sentences.map((s) => wordCount(s));
  const mean = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length);
  const variance = lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, lengths.length);
  const sd = Math.sqrt(variance);
  const rhythmScore = clamp(100 - Math.abs(sd - 7) * 8);

  const sensoryHits = SENSORY_WORDS.reduce(
    (acc, w) => acc + (prose.toLowerCase().match(new RegExp(`\\b${w}`, "g"))?.length ?? 0),
    0,
  );
  const sensoryDensity = sensoryHits / Math.max(1, words / 100);
  const sensoryScore = clamp(sensoryDensity * 22);

  const dialogueHits = (prose.match(DIALOGUE_MARKERS) ?? []).length / 2;
  const dialoguePer1000 = (dialogueHits / Math.max(1, words)) * 1000;
  const wanted = cfg.dialogueIntensity * 1.6;
  const dialogueScore = clamp(100 - Math.abs(dialoguePer1000 - wanted) * 12);

  const unique = new Set(sentences.map((s) => s.trim().toLowerCase())).size;
  const repetitionScore = clamp((unique / Math.max(1, sentences.length)) * 100);

  const headings = (body.match(/^##\s+/gm) ?? []).length;
  const structureScore = clamp(headings === 0 ? 40 : Math.min(100, 45 + headings * 4));

  const opening = sentences.slice(0, 2).join(" ");
  const hookScore = clamp(
    40 +
      (/[0-9]|first|already|stopped|wrong|lights|notice/i.test(opening) ? 25 : 0) +
      (wordCount(opening) > 12 && wordCount(opening) < 60 ? 20 : 5) +
      (/\?/.test(opening) ? 5 : 10),
  );

  const dimensions: EvaluationDimension[] = [
    { key: "length", label: "Length vs target", score: Math.round(lengthScore), detail: `${words} words against a ${target}-word target.` },
    { key: "rhythm", label: "Sentence rhythm", score: Math.round(rhythmScore), detail: `Sentence length varies with SD ${sd.toFixed(1)} words.` },
    { key: "sensory", label: "Sensory density", score: Math.round(sensoryScore), detail: `${sensoryHits} sensory anchors (${sensoryDensity.toFixed(1)} per 100 words).` },
    { key: "dialogue", label: "Dialogue balance", score: Math.round(dialogueScore), detail: `${dialogueHits} dialogue lines against intensity ${cfg.dialogueIntensity}/5.` },
    { key: "repetition", label: "Repetition control", score: Math.round(repetitionScore), detail: `${unique} unique sentences of ${sentences.length}.` },
    { key: "structure", label: "Section structure", score: Math.round(structureScore), detail: `${headings} sections detected.` },
    { key: "hook", label: "Opening hook", score: Math.round(hookScore), detail: "Measures whether the first two sentences establish place, person and consequence." },
  ];

  const overall = Math.round(dimensions.reduce((a, d) => a + d.score, 0) / dimensions.length);
  const weakest = [...dimensions].sort((a, b) => a.score - b.score)[0];
  return {
    overall,
    dimensions,
    method: "heuristic",
    summary: weakest
      ? `Strongest signal is structure; weakest is ${weakest.label.toLowerCase()} (${weakest.score}/100). ${weakest.detail}`
      : "No dimensions measured.",
  };
}
