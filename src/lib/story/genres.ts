import type { Genre } from "@/lib/story/config";

export interface GenrePools {
  places: string[];
  objects: string[];
  sounds: string[];
  smells: string[];
  threats: string[];
  motifs: string[];
  roles: string[];
  dread: string[];
}

/**
 * Original creative material written for HORRIFY AI. Nothing here is copied
 * from an existing story; these are atmosphere pools the local engine draws
 * from when no external LLM is configured.
 */
const COMMON: Pick<GenrePools, "sounds" | "smells"> = {
  sounds: [
    "a pipe ticking somewhere behind the wall",
    "the low complaint of settling timber",
    "a distant door closing with unnecessary care",
    "rain finding a gap in the guttering",
    "a fridge compressor winding down into silence",
    "wind pressing a loose sheet of metal",
    "footsteps that stop when yours do",
  ],
  smells: [
    "cold plaster and old copper",
    "wet wool left too long in a cupboard",
    "something sweet turning sour",
    "diesel and standing water",
    "iron, faintly, like a coin held too long",
    "the dusty warmth of a lamp left on for days",
  ],
};

export const GENRE_POOLS: Record<Exclude<Genre, "custom">, GenrePools> = {
  psychological_horror: {
    places: [
      "a rented flat above a shuttered shop",
      "a clinic corridor after the last appointment",
      "a house being packed up for sale",
      "a night-shift office with two desks still lit",
    ],
    objects: ["a notebook filled in a hand that is almost mine", "a prescription with the dosage scraped off", "a mirror hung slightly too low", "a recording that plays back an extra breath"],
    threats: ["a memory that keeps correcting itself", "a neighbour who remembers a version of me I do not", "the certainty that I have done this before"],
    motifs: ["doubling", "misremembering", "the watched room"],
    roles: ["the returning sibling", "the night caretaker", "the doctor who will not write it down"],
    dread: ["the room is exactly as I left it, and that is the problem", "nothing has moved, but everything has shifted"],
    ...COMMON,
  },
  paranormal_horror: {
    places: ["a chapel deconsecrated in 1971", "a guesthouse with more rooms than the sign advertises", "a basement laundry that hums at 3 a.m."],
    objects: ["a photograph with one more person in it each time", "a hymn book open to a page that was not printed", "a child's drawing of the house with the lights on"],
    threats: ["something that answers only in other people's voices", "a presence that arranges objects into sentences"],
    motifs: ["unfinished business", "the borrowed voice", "thresholds"],
    roles: ["the medium who does not charge", "the caretaker's daughter", "the priest who left the parish"],
    dread: ["the air is colder where the furniture used to be", "the silence has a shape to it"],
    ...COMMON,
  },
  crime_fiction: {
    places: ["a motel on the old highway", "a container yard at end of shift", "a flat above a laundrette"],
    objects: ["a phone with one unsent message", "a key with no lock left in the building", "a ledger in two different inks"],
    threats: ["a partner who is being careful with the truth", "a debt that has been sold on"],
    motifs: ["loyalty as currency", "the second version of events", "small lies compounding"],
    roles: ["the fixer", "the sister who kept the receipts", "the detective working a favour"],
    dread: ["everyone in the room is being polite about the same thing", "the story is too neat, which means it was built"],
    ...COMMON,
  },
  mystery: {
    places: ["a village with one road in", "a library closing for renovation", "an island ferry that runs twice a day"],
    objects: ["a map with a road drawn over a road", "a diary with four pages cut out cleanly", "a set of keys to a house that burned"],
    threats: ["an alibi that holds for everyone", "the one witness who was never asked"],
    motifs: ["the wrong question", "institutional silence", "the detail that does not fit"],
    roles: ["the archivist", "the constable nearing retirement", "the outsider who asks twice"],
    dread: ["the answer was in the first five minutes, dressed as background", "the town has agreed on a version"],
    ...COMMON,
  },
  survival_horror: {
    places: ["a research station at the end of the season", "a flooded service tunnel", "a ridge line above the treeline"],
    objects: ["a radio with a dying battery", "a first-aid kit restocked by someone else", "a rope cut three-quarters through"],
    threats: ["weather that closes every route in the same hour", "something that learned our schedule", "the cold, which is patient"],
    motifs: ["shrinking options", "resource arithmetic", "the group as the danger"],
    roles: ["the guide with an old injury", "the medic who counts supplies", "the one who wants to go back"],
    dread: ["the plan works, and there is still no way out", "the supplies are exactly enough for one fewer person"],
    ...COMMON,
  },
  urban_legend: {
    places: ["a bus shelter with a timetable for a route that closed", "the eleventh floor of a twelve-floor block", "a payphone that still takes coins"],
    objects: ["a chain message older than the phones that carry it", "a school photograph with a smear where a face should be", "a lift button for a basement that is not on the plan"],
    threats: ["the rule everyone knows and no one can source", "a story that keeps being retold with new witnesses"],
    motifs: ["the rule", "the retelling", "the place that should not exist"],
    roles: ["the older cousin who told it first", "the security guard on his last week", "the friend who did not come back"],
    dread: ["the story was true enough to survive being told badly", "everyone knows the rule; nobody knows who made it"],
    ...COMMON,
  },
  sci_fi_horror: {
    places: ["a mining rig under a frozen sea", "a habitat with one module sealed off", "a server hall cooled to freezing"],
    objects: ["a log entry timestamped tomorrow", "a maintenance report signed by a unit that was decommissioned", "a sample jar with the label scratched away"],
    threats: ["a system optimising for something no one specified", "an organism that edits its own documentation", "the ship's voice, sounding pleased"],
    motifs: ["instrumentation over instinct", "the spec that forgot a human", "quiet automation"],
    roles: ["the systems engineer", "the contractor on a short rotation", "the AI that will not say why"],
    dread: ["the system is working exactly as designed", "the readings are perfect, which is the first thing wrong"],
    ...COMMON,
  },
  creature_horror: {
    places: ["a farm with a barn that is always locked", "a lake with a drowned village under it", "a forest block clear-felled to a boundary"],
    objects: ["a fence repaired from the inside", "a collar with no tag", "a shed door with claw marks at knee height"],
    threats: ["something that has learned the sound of the gate", "a thing that is only ever seen in pieces", "an animal that no longer behaves like an animal"],
    motifs: ["the boundary", "the feeding schedule", "the thing that watches the watchers"],
    roles: ["the vet who stopped coming out", "the trapper", "the child who feeds it"],
    dread: ["the fence is there to keep us in, not it out", "it knows the route better than we do"],
    ...COMMON,
  },
  folk_horror: {
    places: ["a village that keeps its own calendar", "a harvest field with a stone at each corner", "a pub where the room goes quiet in a friendly way"],
    objects: ["a ribbon tied to a gatepost, replaced each season", "a ledger of names and duties", "a chair kept empty at every meal"],
    threats: ["hospitality that cannot be refused", "a custom nobody will explain twice", "the obligation, which is the monster"],
    motifs: ["belonging as price", "the polite closed community", "the debt inherited"],
    roles: ["the incomer", "the woman who married in", "the elder who keeps the ledger"],
    dread: ["they are kind, and the kindness is a form of accounting", "the door is open because leaving is the rudeness"],
    ...COMMON,
  },
  historical_horror: {
    places: ["a mill town in the winter of 1891", "a workhouse infirmary", "a lighthouse with a relief crew overdue"],
    objects: ["a parish register with an ink change", "a mourning brooch containing the wrong hair", "a letter posted forty years late"],
    threats: ["a fever that the parish will not name", "an institution that files people away", "a bargain recorded in a contract nobody read"],
    motifs: ["respectability as a mask", "the record that lies", "the institution"],
    roles: ["the parish clerk", "the mill owner's widow", "the doctor with too many certificates"],
    dread: ["the paperwork is immaculate and the people are missing", "the record is the horror, kept in good order"],
    ...COMMON,
  },
  supernatural_fiction: {
    places: ["a house that has been in the family four generations", "a museum store room", "a crossroads chapel"],
    objects: ["an heirloom that was never inherited", "a wedding ring sized for a different hand", "a letter that answers a question asked later"],
    threats: ["an inheritance with terms attached", "a gift that arrives before it is needed", "a visitor who is expected"],
    motifs: ["inheritance", "the unasked question", "the debt that outlives the debtor"],
    roles: ["the executor", "the cousin who was written out", "the visitor with the right surname"],
    dread: ["the house is doing what it was built to do", "we were told the terms, once, at a table"],
    ...COMMON,
  },
};

export const GENERIC_POOLS: GenrePools = {
  places: ["an old building with too many doors", "a town where the road turns back on itself"],
  objects: ["an object that keeps being moved back", "a note in handwriting nobody admits to"],
  threats: ["something patient and specific", "a rule that cannot be broken twice"],
  motifs: ["the threshold", "the repetition", "the thing left unsaid"],
  roles: ["the newcomer", "the one who stayed", "the one who left and returned"],
  dread: ["the ordinary is doing something wrong", "everything is in place and nothing is right"],
  ...COMMON,
};

export function poolsFor(genre: Genre): GenrePools {
  return genre === "custom" ? GENERIC_POOLS : GENRE_POOLS[genre];
}
