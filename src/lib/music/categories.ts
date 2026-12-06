export const MUSIC_CATEGORIES = [
  "dark_ambient",
  "suspense",
  "mystery",
  "psychological_tension",
  "cinematic_horror",
  "paranormal_atmosphere",
  "melancholic",
  "dramatic",
  "atmospheric",
] as const;

export const SFX_CATEGORIES = [
  "environment",
  "footsteps",
  "doors",
  "wind",
  "rain",
  "thunder",
  "clocks",
  "radio",
  "telephone",
  "room_tone",
] as const;

export type MusicCategory = (typeof MUSIC_CATEGORIES)[number];
export type SfxCategory = (typeof SFX_CATEGORIES)[number];
