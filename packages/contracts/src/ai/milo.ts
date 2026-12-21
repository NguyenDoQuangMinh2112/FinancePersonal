import { z } from 'zod';

/** Canonical list of Milo mascot moods (apps/web/public/milo/<MOOD>.png). */
export const MILO_MOODS = [
  'happy',
  'celebration',
  'saving',
  'reminder',
  'warning',
  'thinking',
  'sleeping',
  'love',
  'travel',
  'encouragement',
  'sad',
  'welcome',
] as const;

export type MiloMood = (typeof MILO_MOODS)[number];
export const MiloMoodSchema = z.enum(MILO_MOODS);
