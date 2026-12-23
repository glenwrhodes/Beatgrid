import { STEPS, TRACK_COUNT } from './pattern';

/** A step that has been scheduled, and the tracks that played on it. */
export interface FiredStep {
  step: number;
  time: number;
  tracks: readonly number[];
  /** Pattern slot the step was played from (0 = A). */
  slot?: number;
  /** Chain cell the step's bar came from, or null when no chain was playing. */
  chainPos?: number | null;
}

/** How long a pad flash takes to fade, in seconds. */
export const FLASH_DECAY = 0.18;

/** The latest step that has started by `now`, or null before the first one. */
export function stepAt(fired: readonly FiredStep[], now: number): FiredStep | null {
  let best: FiredStep | null = null;
  for (const f of fired) {
    if (f.time <= now && (best === null || f.time >= best.time)) best = f;
  }
  return best;
}

/** The step shown under the running light at `now`, or -1 before the first step. */
export function playheadAt(fired: readonly FiredStep[], now: number): number {
  return stepAt(fired, now)?.step ?? -1;
}

/**
 * Brightness (0..1) of each pad's hit flash at `now`, indexed track * 16 + step.
 * A flash starts at 1 when its step begins and fades linearly to 0.
 */
export function flashLevels(fired: readonly FiredStep[], now: number, decay = FLASH_DECAY): Float32Array {
  const out = new Float32Array(TRACK_COUNT * STEPS);
  for (const f of fired) {
    const age = now - f.time;
    if (age < 0 || age >= decay) continue;
    const level = 1 - age / decay;
    for (const t of f.tracks) {
      const i = t * STEPS + f.step;
      if (level > out[i]) out[i] = level;
    }
  }
  return out;
}
