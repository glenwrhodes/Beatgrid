import { DEFAULT_BPM, DEFAULT_SWING, MAX_SWING, MIN_SWING } from './timing';

export const MIN_BPM = 60;
export const MAX_BPM = 200;

/** How a rotary knob maps onto a whole-number value. */
export interface KnobSpec {
  min: number;
  max: number;
  default: number;
  /** Screen pixels of vertical drag per unit; `pxPerUnitFine` with Shift held. */
  pxPerUnit: number;
  pxPerUnitFine: number;
}

export const TEMPO_KNOB: KnobSpec = { min: MIN_BPM, max: MAX_BPM, default: DEFAULT_BPM, pxPerUnit: 2, pxPerUnitFine: 8 };
/** Swing has only 25 steps, so each one gets more travel than a BPM does. */
export const SWING_KNOB: KnobSpec = { min: MIN_SWING, max: MAX_SWING, default: DEFAULT_SWING, pxPerUnit: 4, pxPerUnitFine: 12 };

/** Whole number inside the knob's range. Non-numbers fall back to `fallback`. */
export function clampKnob(spec: KnobSpec, value: number, fallback = spec.default): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(spec.max, Math.max(spec.min, Math.round(value)));
}

/**
 * Value while dragging a knob: up increases. `dy` is the pointer's total
 * vertical movement since the drag began, in screen pixels (down positive).
 */
export function dragKnobValue(spec: KnobSpec, start: number, dy: number, fine = false): number {
  return clampKnob(spec, start - dy / (fine ? spec.pxPerUnitFine : spec.pxPerUnit));
}

export const PX_PER_BPM = TEMPO_KNOB.pxPerUnit;
export const PX_PER_BPM_FINE = TEMPO_KNOB.pxPerUnitFine;

/** Whole BPM inside the machine's range. */
export function clampBpm(bpm: number, fallback = DEFAULT_BPM): number {
  return clampKnob(TEMPO_KNOB, bpm, fallback);
}

/** Tempo while dragging the tempo knob. */
export function dragTempo(startBpm: number, dy: number, fine = false): number {
  return dragKnobValue(TEMPO_KNOB, startBpm, dy, fine);
}

/** Knob sweep: -135° (min) to +135° (max), 0° pointing straight up. */
export const KNOB_SWEEP = (135 * Math.PI) / 180;

/** Knob pointer angle in radians for a value in [min, max]. */
export function knobAngle(value: number, min: number, max: number): number {
  const t = (Math.min(max, Math.max(min, value)) - min) / (max - min);
  return -KNOB_SWEEP + t * 2 * KNOB_SWEEP;
}
