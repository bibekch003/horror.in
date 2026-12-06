import type { StoryConfig } from "@/lib/story/config";
import { truncate, wordCount } from "@/lib/util/text";

export interface ShortCandidate {
  id: string;
  title: string;
  hook: string;
  script: string;
  sourceSections: number[];
  estimatedSeconds: number;
  score: number;
  rationale: string;
}

const HOOK_TEMPLATES = [
  (s: string) => `They were told not to go back. ${s}`,
  (s: string) => `This is the part of the story nobody tells at the funeral. ${s}`,
  (s: string) => `It started with something so small it felt rude to mention. ${s}`,
  (s: string) => `By the third night, the house had stopped pretending. ${s}`,
];

const ENDING_TEMPLATES = [
  "That was the last time anyone described the room as empty.",
  "The tape is still in evidence. Nobody has played it twice.",
  "They moved out in spring. The lights stayed on.",
  "The official report runs to two pages. The rest is redacted.",
];

/**
 * Selects self-contained, hook-forward excerpts from a long story.
 * Scoring is heuristic and documented, so a creator can see why a section
 * was chosen rather than trusting an opaque number.
 */
export function buildShortCandidates(body: string, cfg: StoryConfig, count = 3): ShortCandidate[] {
  const parts = body.split(/^##\s+/m).filter((p) => p.trim());
  const sections = parts.map((part, i) => {
    const nl = part.indexOf("\n");
    return {
      index: i,
      title: (nl === -1 ? part : part.slice(0, nl)).trim() || `Section ${i + 1}`,
      text: (nl === -1 ? "" : part.slice(nl + 1)).trim(),
    };
  });
  if (sections.length === 0) return [];

  const scored = sections.map((s) => {
    const words = wordCount(s.text);
    const sentences = s.text.split(/(?<=[.!?])\s+/).filter(Boolean);
    const firstTwo = sentences.slice(0, 2).join(" ");
    const concrete = /[0-9]|door|light|phone|clock|road|room|window|voice|footstep/i.test(firstTwo) ? 25 : 0;
    const dialogue = (s.text.match(/[“"]/g) ?? []).length > 0 ? 15 : 0;
    const lengthFit = words >= 90 && words <= 320 ? 30 : Math.max(0, 30 - Math.abs(words - 200) / 6);
    const tension = Math.min(20, (s.text.match(/stop|wrong|quiet|silence|locked|missing|again/gi) ?? []).length * 4);
    return { section: s, score: Math.round(concrete + dialogue + lengthFit + tension) };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((entry, i) => {
      const s = entry.section;
      const sentences = s.text.split(/(?<=[.!?])\s+/).filter(Boolean);
      const hook = HOOK_TEMPLATES[i % HOOK_TEMPLATES.length]?.(sentences[0] ?? "") ?? s.text;
      const core = sentences.slice(0, 12).join(" ");
      const ending = ENDING_TEMPLATES[i % ENDING_TEMPLATES.length] ?? "";
      const script = `${hook}\n\n${core}\n\n${ending}`;
      return {
        id: `short-${i + 1}`,
        title: truncate(s.title, 60),
        hook,
        script,
        sourceSections: [s.index],
        estimatedSeconds: Math.round((wordCount(script) / 150) * 60),
        score: entry.score,
        rationale: `Section scored ${entry.score}/100 on concrete opening, dialogue presence, length fit (${wordCount(s.text)} words) and tension keywords.`,
      };
    });
}
