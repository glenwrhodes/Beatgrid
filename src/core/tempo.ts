export const MIN_BPM = 60;
export const MAX_BPM = 200;

/** Whole BPM inside the machine's range. Non-numbers fall back to `fallback`. */
export function clampBpm(bpm: number, fallback = 120): number {
  if (!Number.isFinite(bpm)) return fallback;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

/** Screen pixels of vertical drag per BPM; with Shift held it is finer. */
export const PX_PER_BPM = 2;
export const PX_PER_BPM_FINE = 8;

/**
 * Tempo while dragging the knob: up is faster. `dy` is the pointer's total
 * vertical movement since the drag began, in screen pixels (down positive).
 */
export function dragTempo(startBpm: number, dy: number, fine = false): number {
  return clampBpm(startBpm - dy / (fine ? PX_PER_BPM_FINE : PX_PER_BPM));
}

/** Knob sweep: -135° (min) to +135° (max), 0° pointing straight up. */
export const KNOB_SWEEP = (135 * Math.PI) / 180;

/** Knob pointer angle in radians for a value in [min, max]. */
export function knobAngle(value: number, min: number, max: number): number {
  const t = (Math.min(max, Math.max(min, value)) - min) / (max - min);
  return -KNOB_SWEEP + t * 2 * KNOB_SWEEP;
}
