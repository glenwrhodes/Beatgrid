import { STEPS } from './pattern';
import { stepDuration, swingDelay } from './timing';

/** What the swing rule says: how late each step lands against the straight grid (seconds). */
export function predictedOffsets(bpm: number, swing: number): number[] {
  return Array.from({ length: STEPS }, (_, s) => swingDelay(s, bpm, swing));
}

/**
 * Where steps really landed, from scheduled step times: for each step, how
 * late it was against the straight grid (seconds), using its latest
 * occurrence. An odd step is measured from the step just before it (the
 * pair's start); an even step from the even step two before it, so a steady
 * grid gives 0. Null where there isn't enough history yet.
 */
export function measuredOffsets(fired: readonly { step: number; time: number }[], bpm: number): (number | null)[] {
  const dur = stepDuration(bpm);
  const out: (number | null)[] = Array(STEPS).fill(null);
  for (let i = 1; i < fired.length; i++) {
    const s = fired[i].step;
    const prev = fired[i - 1];
    if (prev.step !== (s + STEPS - 1) % STEPS) continue; // not consecutive: a gap in the history
    if (s % 2 === 1) {
      out[s] = fired[i].time - prev.time - dur;
    } else if (i >= 2 && fired[i - 2].step === (s + STEPS - 2) % STEPS) {
      out[s] = fired[i].time - fired[i - 2].time - 2 * dur;
    }
  }
  return out;
}

/**
 * Where "now" is within the bar, in steps (0 ≤ pos < 16), for the moving
 * cursor on the timing strip. Works back from the latest step that has
 * started to its place on the straight grid, then forward by elapsed time.
 * Null before the first step.
 */
export function cursorPosition(
  fired: readonly { step: number; time: number }[],
  now: number,
  bpm: number,
  swing: number,
): number | null {
  let last: { step: number; time: number } | null = null;
  for (const f of fired) if (f.time <= now && (last === null || f.time >= last.time)) last = f;
  if (!last) return null;
  const gridTime = last.time - swingDelay(last.step, bpm, swing);
  const pos = last.step + (now - gridTime) / stepDuration(bpm);
  return ((pos % STEPS) + STEPS) % STEPS;
}

/** Min and max sample in each of `columns` equal slices: a waveform picture. */
export function waveformColumns(samples: Float32Array, columns: number): { min: Float32Array; max: Float32Array } {
  const min = new Float32Array(columns);
  const max = new Float32Array(columns);
  const per = samples.length / columns;
  for (let c = 0; c < columns; c++) {
    const a = Math.floor(c * per);
    const b = Math.max(a + 1, Math.floor((c + 1) * per));
    let lo = 0;
    let hi = 0;
    for (let i = a; i < b && i < samples.length; i++) {
      const v = samples[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    min[c] = lo;
    max[c] = hi;
  }
  return { min, max };
}
