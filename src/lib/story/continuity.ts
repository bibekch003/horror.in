import { wordCount } from "@/lib/util/text";

export type Severity = "info" | "warning" | "error";

export interface ContinuityIssue {
  code: string;
  severity: Severity;
  message: string;
  sectionIndex?: number;
}

export interface ContinuityReport {
  issues: ContinuityIssue[];
  ok: boolean;
}

const PRESENT_MARKERS = /\b(is|are|walks|says|looks|stands|waits|listens|feels|seems|turns|opens|closes)\b/gi;
const PAST_MARKERS = /\b(was|were|walked|said|looked|stood|waited|listened|felt|seemed|turned|opened|closed)\b/gi;

function splitSections(body: string): { title: string; text: string; index: number }[] {
  const parts = body.split(/^##\s+/m).filter((p) => p.trim().length > 0);
  if (parts.length <= 1 && !/^##\s+/m.test(body)) {
    return [{ title: "Body", text: body, index: 0 }];
  }
  return parts.map((part, index) => {
    const nl = part.indexOf("\n");
    const title = (nl === -1 ? part : part.slice(0, nl)).trim();
    const text = (nl === -1 ? "" : part.slice(nl + 1)).trim();
    return { title, text, index };
  });
}

/**
 * Heuristic continuity pass. It cannot prove literary consistency; it catches
 * the mechanical faults that break narration: missing characters, repeated
 * sentences, POV drift and tense drift.
 */
export function checkContinuity(
  body: string,
  opts: { characters?: string[]; perspective?: string } = {},
): ContinuityReport {
  const issues: ContinuityIssue[] = [];
  const sections = splitSections(body);

  if (sections.length === 0) {
    return { ok: false, issues: [{ code: "empty", severity: "error", message: "Story body is empty." }] };
  }

  const totalWords = wordCount(body.replace(/^##.*$/gm, ""));
  if (totalWords < 50) {
    issues.push({ code: "too_short", severity: "error", message: "Story is under 50 words — narration would be unusable." });
  }

  // Repeated sentences (a common symptom of generation loops).
  const seen = new Map<string, number>();
  for (const section of sections) {
    for (const sentence of section.text.split(/(?<=[.!?])\s+/)) {
      const key = sentence.trim().toLowerCase();
      if (key.length < 40) continue;
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      if (count === 2) {
        issues.push({
          code: "repeated_sentence",
          severity: "warning",
          message: `A sentence repeats verbatim: "${sentence.trim().slice(0, 80)}…"`,
          sectionIndex: section.index,
        });
      }
    }
  }

  // Character presence: every named character should appear in the body.
  for (const name of opts.characters ?? []) {
    const first = name.split(/\s+/)[0];
    if (!first || first.length < 2) continue;
    const hits = sections.filter((s) => new RegExp(`\\b${escapeRegExp(first)}\\b`, "i").test(s.text)).length;
    if (hits === 0) {
      issues.push({ code: "character_missing", severity: "warning", message: `"${first}" is listed as a character but never appears.` });
    }
  }

  // POV drift.
  if (opts.perspective === "first_person") {
    const thirdPerson = sections.filter((s) => /\b(he|she)\s+(walked|said|looked|stood)\b/i.test(s.text)).length;
    if (thirdPerson > Math.max(2, sections.length / 2)) {
      issues.push({ code: "pov_drift", severity: "warning", message: "Third-person narration detected in a first-person story." });
    }
  }

  // Tense drift per section.
  for (const section of sections) {
    const present = (section.text.match(PRESENT_MARKERS) ?? []).length;
    const past = (section.text.match(PAST_MARKERS) ?? []).length;
    if (present > 0 && past > 0 && present / (present + past) > 0.6 && past > 3) {
      issues.push({
        code: "tense_drift",
        severity: "info",
        message: `Section "${section.title}" mixes present and past tense heavily.`,
        sectionIndex: section.index,
      });
    }
  }

  // Structural completeness.
  const hasClimax = /climax|the choice|one thing left/i.test(body);
  if (!hasClimax) {
    issues.push({ code: "no_climax", severity: "info", message: "No clear climax was detected in the structure." });
  }

  return { ok: !issues.some((i) => i.severity === "error"), issues };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
