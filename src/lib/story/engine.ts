import { createRng, type Rng } from "@/lib/util/rng";
import { hashSeed, wordCount } from "@/lib/util/text";
import {
  type StoryConfig,
  targetWordCount,
  genreLabel,
} from "@/lib/story/config";
import { poolsFor } from "@/lib/story/genres";

/**
 * The Local Story Engine.
 *
 * A deterministic, fully offline generator. It composes original prose from
 * purpose-written atmosphere pools and beat structure — it is NOT a language
 * model, and the UI labels it as such. Its value: the whole production
 * pipeline (scenes, narration, images, video) can be exercised end-to-end
 * without an API key, and output is reproducible from the seed.
 */

export interface Beat {
  id: string;
  title: string;
  purpose: string;
  tension: number; // 0..1
}

const BEAT_LADDER: Beat[] = [
  { id: "hook", title: "Cold open", purpose: "Establish place, person and the wrongness in one image.", tension: 0.35 },
  { id: "ordinary", title: "The ordinary room", purpose: "Show what is normal so the break can be measured.", tension: 0.2 },
  { id: "disturbance", title: "First disturbance", purpose: "One detail refuses to behave.", tension: 0.4 },
  { id: "narrowing", title: "Options narrow", purpose: "Remove one way out without naming the threat.", tension: 0.5 },
  { id: "investigation", title: "Following the thread", purpose: "The protagonist asks a question they cannot unask.", tension: 0.55 },
  { id: "escalation", title: "Escalation", purpose: "The rule becomes visible; breaking it costs something.", tension: 0.65 },
  { id: "isolation", title: "Isolation", purpose: "Cut the connections that would bring help.", tension: 0.7 },
  { id: "reversal", title: "Reversal", purpose: "The protagonist's own account stops being trustworthy.", tension: 0.8 },
  { id: "revelation", title: "Revelation", purpose: "The shape of the thing is finally legible.", tension: 0.85 },
  { id: "climax", title: "Climax", purpose: "The choice is made and cannot be unmade.", tension: 0.95 },
  { id: "aftermath", title: "Aftermath", purpose: "Account for the cost; leave one thread alive.", tension: 0.6 },
  { id: "final", title: "Last image", purpose: "Close on the detail that reframes the opening.", tension: 0.45 },
];

export interface StorySection {
  index: number;
  title: string;
  beatId: string;
  narration: string;
  targetWords: number;
  tension: number;
}

export interface StoryOutlineItem {
  index: number;
  title: string;
  beatId: string;
  summary: string;
  targetWords: number;
}

export interface GeneratedStory {
  title: string;
  logline: string;
  outline: StoryOutlineItem[];
  sections: StorySection[];
  body: string;
  engine: string;
  meta: {
    seed: number;
    wordCount: number;
    targetWords: number;
    durationMinutes: number;
    genreLabel: string;
    perspective: StoryConfig["perspective"];
  };
}

interface Ctx {
  cfg: StoryConfig;
  lead: string;
  second: string;
  place: string;
  object: string;
  sound: string;
  smell: string;
  threat: string;
  motif: string;
  dread: string;
  other: string;
  rng: Rng;
}

const FIRST_NAMES = [
  "Mira", "Ishaan", "Tara", "Rohan", "Nadia", "Dev", "Anika", "Kabir", "Leela", "Arun",
  "Sana", "Vikram", "Noor", "Mohan", "Priya", "Sameer", "Farah", "Girish", "Anya", "Rahul",
];
const LAST_NAMES = ["Ghosh", "Mehra", "Iyer", "Bhatt", "Kaur", "Nair", "Dutta", "Rao", "Shaikh", "Bose"];

const TITLE_A = ["Quiet", "Hollow", "Second", "Late", "Small", "Unlit", "Borrowed", "Patient", "Thin", "Long"];
const TITLE_B = ["Hours", "Rooms", "Visitors", "Weather", "Harvest", "Tenants", "Recordings", "Neighbours", "Corridor", "Season"];

function derivePeople(cfg: StoryConfig, rng: Rng): { lead: string; second: string } {
  const raw = cfg.characters
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const names = raw.map((entry) => {
    // "Mira, a night nurse" -> "Mira"
    const first = entry.split(/\s+/)[0] ?? entry;
    return first.replace(/[^A-Za-z\u00C0-\u024F'\-]/g, "") || rng.pick(FIRST_NAMES);
  });
  const lead = names[0] ?? `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
  const second = names[1] ?? `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
  return { lead, second };
}

function subjectPronoun(cfg: StoryConfig): "I" | "you" | "they" {
  if (cfg.perspective === "first_person") return "I";
  if (cfg.perspective === "second_person") return "you";
  return "they";
}

function verb(cfg: StoryConfig, singular: string, plural: string): string {
  return subjectPronoun(cfg) === "they" ? plural : singular;
}

/** Sentence builders. Each returns one complete, grammatical sentence. */
type Builder = (c: Ctx) => string;

const atmosphere: Builder[] = [
  (c) => `The ${c.place} held its heat like a held breath.`,
  (_c) => `Light from the corridor lay in a long strip across the floor, and did not move.`,
  (_c) => `It was the kind of cold that gets in through the wrists.`,
  (c) => `There was ${c.sound}, and then nothing that could account for it.`,
  (c) => `The room smelled of ${c.smell}.`,
  (_c) => `Dust turned slowly in the air, unhurried, as if it had all the time in the building.`,
  (_c) => `Outside, the street did what streets do at that hour: nothing, carefully.`,
  (_c) => `Every surface had been wiped recently, and not well.`,
  (_c) => `The building settled, one long complaint from the floor above.`,
  (_c) => `A bulb somewhere was failing at a rhythm that was almost regular.`,
];

const action: Builder[] = [
  (c) => `${c.lead} ${verb(c.cfg, "walked", "walked")} the length of it twice before stopping.`,
  (c) => `${c.lead} checked the lock, then checked it again, because the first check had not registered.`,
  (c) => `${c.lead} put a hand flat against the wall and felt the small tremor of a building doing its work.`,
  (c) => `${c.lead} counted the doors on the way in, and on the way out the count was different.`,
  (c) => `${c.lead} set the ${c.object} down where it could be seen from the doorway.`,
  (c) => `${c.lead} stood still and listened until listening became its own noise.`,
  (c) => `${c.lead} wrote the time on the back of a receipt, as if the time were the thing that needed keeping.`,
  (c) => `${c.second} arrived without knocking, which was not how ${c.second} did things.`,
];

const dreadLines: Builder[] = [
  (c) => `${c.dread}.`,
  (_c) => `Nothing had moved, and yet the arrangement was wrong in a way that had no name.`,
  (_c) => `The thought arrived fully formed, the way unwelcome thoughts do: someone had been in here, and had been careful.`,
  (_c) => `It was not fear exactly. Fear has an object. This was the absence of one.`,
  (c) => `${c.threat}, and the not-knowing was doing more damage than the thing itself.`,
  (c) => `There was a version of this evening in which everything was fine, and ${c.lead} could feel how close it had been.`,
  (_c) => `The silence had a shape now, and the shape was roughly the size of a person standing very still.`,
  (_c) => `Somewhere below, a door was tried, gently, and then left alone.`,
];

const sensory: Builder[] = [
  (c) => `Under the smell of ${c.smell} there was something older, mineral and patient.`,
  (c) => `The ${c.object} was warm, though nothing in the room was warm.`,
  (c) => `${c.sound.charAt(0).toUpperCase()}${c.sound.slice(1)}, close enough to be in the next room.`,
  (_c) => `Frost had formed on the inside of the window in a pattern that repeated.`,
  (c) => `The floorboards gave at a point ${c.lead} had not stepped on.`,
  (c) => `A hairline of light showed under a door that ${c.lead} had watched being locked.`,
];

const transition: Builder[] = [
  (c) => `By the time ${c.lead} thought to check the clock, an hour had gone somewhere.`,
  (_c) => `The rest of the evening passed in the flat, administrative way that bad evenings do.`,
  (c) => `Later, ${c.lead} would remember the order of events differently, and would not be sure which memory was the edit.`,
  (_c) => `It took a while to notice that the sounds outside had stopped.`,
  (c) => `${c.lead} did the sensible thing, which was to leave it until morning. Morning did not arrive in any useful way.`,
];

const DIALOGUE_LINES = [
  "We should not have come back.",
  "Say that again. Slowly.",
  "It was locked when I left.",
  "You are doing the thing where you decide I am wrong before I finish.",
  "I am not asking you to believe me. I am asking you to stay in the room.",
  "There is a difference between quiet and empty.",
  "Who else has a key?",
  "I keep hearing my own voice from the other side of the wall.",
  "Do not open it. I am serious. Not tonight.",
  "If I am not back in twenty minutes, do not come looking. Call someone.",
];

const CLOSERS: Builder[] = [
  (c) => `${c.lead} did not sleep, and did not admit to not sleeping.`,
  (c) => `In the morning, the ${c.object} was where it should be, and that was worse.`,
  (c) => `${c.lead} left the light on and told no one why.`,
  (c) => `The ${c.motif} had begun, and it would not need to be invited twice.`,
  (_c) => `Somewhere in the building, a door closed with the particular care of someone trying to be quiet.`,
  (_c) => `The story would be told later, in a kitchen, badly, to people who would not believe it.`,
];

function buildParagraph(c: Ctx, beat: Beat, rng: Rng): string {
  const cfg = c.cfg;
  const density = 3 + (cfg.pacing === "relentless" ? 0 : 1) + (cfg.pacing === "slow_burn" ? 1 : 0);
  const sentences: string[] = [];
  const pools: Builder[][] = [atmosphere, sensory, action, transition];
  const used = new Set<string>();

  const draw = (pool: Builder[]): string => {
    for (let i = 0; i < 6; i++) {
      const s = pool[Math.floor(rng.next() * pool.length)];
      if (s && !used.has(s.toString())) {
        used.add(s.toString());
        return s(c);
      }
    }
    const fallback = pool[0];
    return fallback ? fallback(c) : "";
  };

  sentences.push(draw(pools[Math.floor(rng.next() * pools.length)] ?? atmosphere));
  if (beat.tension > 0.45 && rng.next() < 0.35 + cfg.suspenseLevel * 0.1) {
    sentences.push(draw(dreadLines));
  }
  sentences.push(draw(atmosphere));
  sentences.push(draw(action));

  if (cfg.dialogueIntensity > 0 && rng.next() < cfg.dialogueIntensity / 5) {
    const line = rng.pick(DIALOGUE_LINES);
    const speaker = rng.next() < 0.5 ? c.lead : c.second;
    const listener = speaker === c.lead ? c.second : c.lead;
    const tag = rng.pick([
      `said ${speaker}, not looking up`,
      `${speaker} said, and then wished it had been phrased differently`,
      `said ${speaker}, quietly, to ${listener}`,
    ]);
    sentences.push(`“${line}” ${tag}.`);
  }

  while (sentences.length < density) sentences.push(draw(rng.pick(pools)));
  if (cfg.suspenseLevel >= 4 && rng.next() < 0.4) sentences.push(draw(dreadLines));

  return sentences.filter(Boolean).join(" ");
}

/** Drops trailing sentences until the section is close to its word budget. */
function trimToWords(text: string, target: number): string {
  const paragraphs = text.split("\n\n");
  let total = wordCount(text);
  while (total > target * 1.12 && paragraphs.length > 0) {
    const last = paragraphs[paragraphs.length - 1] ?? "";
    const sentences = last.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (sentences.length <= 2) break;
    sentences.pop();
    paragraphs[paragraphs.length - 1] = sentences.join(" ");
    total = wordCount(paragraphs.join("\n\n"));
  }
  return paragraphs.join("\n\n");
}

function buildSection(c: Ctx, beat: Beat, index: number, targetWords: number, isLast: boolean): StorySection {
  const paragraphs: string[] = [];
  let words = 0;
  let guard = 0;
  const opener = rng0(c, beat);
  paragraphs.push(opener);
  words += wordCount(opener);
  while (words < targetWords && guard < 40) {
    const p = buildParagraph(c, beat, c.rng);
    paragraphs.push(p);
    words += wordCount(p);
    guard++;
  }
  if (!isLast) {
    const closer = c.rng.pick(CLOSERS)(c);
    paragraphs[paragraphs.length - 1] = `${paragraphs[paragraphs.length - 1]} ${closer}`;
  }
  return {
    index,
    title: beat.title,
    beatId: beat.id,
    narration: trimToWords(paragraphs.join("\n\n"), targetWords),
    targetWords,
    tension: beat.tension,
  };
}

/** Beat-specific opening line so each section starts with its own promise. */
function rng0(c: Ctx, beat: Beat): string {
  const openers: Record<string, string[]> = {
    hook: [
      `The first thing ${c.lead} noticed about the ${c.place} was that the lights were already on.`,
      `${c.lead} arrived after dark, which was the plan, and the plan had been made by someone who had not been here before.`,
    ],
    ordinary: [
      `Nothing about the day had been unusual, which is why ${c.lead} kept turning it over afterwards.`,
      `It had been a good week, by the standards of recent weeks.`,
    ],
    disturbance: [
      `It started small, the way these things do: an object in the wrong place, a sound with no source.`,
      `The first sign was a detail so minor that ${c.lead} apologised to it for noticing.`,
    ],
    narrowing: [
      `One by one, the exits became theoretical.`,
      `The options were counted, and then recounted, and the second count was shorter.`,
    ],
    investigation: [
      `${c.lead} began asking questions in the way people do when they already suspect the answer will cost them something.`,
      `There were records. Records are supposed to be the sane part of any story.`,
    ],
    escalation: [
      `The rule, once ${c.lead} understood it, was simple, and simplicity was the worst part.`,
      `It escalated in the way the tide does: without argument, and without stopping.`,
    ],
    isolation: [
      `By the third night, ${c.lead} had stopped expecting the phone to work, which is not the same as the phone not working.`,
      `Help was a thing that existed elsewhere, at a distance measured in hours.`,
    ],
    reversal: [
      `The account ${c.lead} had been keeping stopped matching the evidence.`,
      `${c.lead} read back the notes and found that they had been written by someone with more confidence than memory.`,
    ],
    revelation: [
      `It was legible at last, and being legible did not make it bearable.`,
      `The whole shape of it arrived in a single, unhurried moment.`,
    ],
    climax: [
      `There was one thing left to do, and doing it would settle everything except the question of who ${c.lead} was afterwards.`,
      `The choice arrived already made, wearing the costume of a decision.`,
    ],
    aftermath: [
      `Afterwards there was paperwork, and daylight, and the strange administrative calm of survival.`,
      `The building was fine. The building had always been fine.`,
    ],
    final: [
      `Months later, in a different city, ${c.lead} heard ${c.sound} and stopped walking.`,
      `The last detail was the one ${c.lead} had been carrying without knowing: the ${c.object}.`,
    ],
  };
  const pool = openers[beat.id] ?? [`${c.lead} moved through the ${c.place} with the care of someone who had been warned.`];
  return c.rng.pick(pool);
}

function planBeats(minutes: number, pacing: StoryConfig["pacing"]): Beat[] {
  const count = Math.max(5, Math.min(16, Math.round(minutes * 0.6) + 3));
  const middle = BEAT_LADDER.slice(1, 10);
  const head = BEAT_LADDER[0] as Beat;
  const tail = BEAT_LADDER.slice(10);
  const chosen: Beat[] = [head];
  for (let i = 0; i < count - 3; i++) {
    const idx = Math.min(middle.length - 1, Math.floor((i / Math.max(1, count - 4)) * middle.length));
    const beat = middle[idx];
    if (beat) chosen.push({ ...beat, title: i === 0 ? beat.title : `${beat.title}` });
  }
  chosen.push(...tail);
  if (pacing === "relentless") chosen.sort((a, b) => a.tension - b.tension);
  return chosen.slice(0, count);
}

export function generateLocalStory(cfg: StoryConfig, seedInput?: string): GeneratedStory {
  const seed = hashSeed(seedInput ?? `${cfg.genre}|${cfg.setting}|${cfg.mood}|${cfg.durationMinutes}|${cfg.characters}`);
  const rng = createRng(seed);
  const pools = poolsFor(cfg.genre);
  const { lead, second } = derivePeople(cfg, rng);

  const ctx: Ctx = {
    cfg,
    lead,
    second,
    place: cfg.setting.trim() || rng.pick(pools.places),
    object: rng.pick(pools.objects),
    sound: rng.pick(pools.sounds),
    smell: rng.pick(pools.smells),
    threat: rng.pick(pools.threats),
    motif: rng.pick(pools.motifs),
    dread: rng.pick(pools.dread),
    other: rng.pick(pools.roles),
    rng,
  };

  const beats = planBeats(cfg.durationMinutes, cfg.pacing);
  const total = targetWordCount(cfg.durationMinutes);
  const per = Math.round(total / beats.length);

  const sections = beats.map((beat, i) =>
    buildSection(ctx, beat, i, i === beats.length - 1 ? total - per * (beats.length - 1) : per, i === beats.length - 1),
  );

  const title =
    cfg.title?.trim() ||
    `The ${rng.pick(TITLE_A)} ${rng.pick(TITLE_B)}`;
  const logline = `${lead} returns to ${ctx.place} expecting a short stay, and finds that ${ctx.threat.toLowerCase()}.`;

  const body = sections
    .map((s) => `## ${s.title}\n\n${s.narration}`)
    .join("\n\n");

  const outline: StoryOutlineItem[] = sections.map((s) => {
    const beat = beats[s.index];
    return {
      index: s.index,
      title: s.title,
      beatId: s.beatId,
      summary: beat?.purpose ?? "",
      targetWords: s.targetWords,
    };
  });

  return {
    title,
    logline,
    outline,
    sections,
    body,
    engine: "local-deterministic",
    meta: {
      seed,
      wordCount: wordCount(body.replace(/^##.*$/gm, "")),
      targetWords: total,
      durationMinutes: cfg.durationMinutes,
      genreLabel: genreLabel(cfg.genre, cfg.customGenre),
      perspective: cfg.perspective,
    },
  };
}
