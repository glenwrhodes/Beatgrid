import type { Pattern } from './core/pattern';
import { STEPS } from './core/pattern';
import { stepDuration } from './core/timing';
import { Transport, type Engine } from './transport';

/** What to export: the same inputs live playback reads. */
export interface ExportSpec {
  patterns: readonly Pattern[];
  /** Pattern slots in play order; empty = one bar of `startSlot`. */
  chain: readonly number[];
  /** Pattern played when the chain is empty (the one on the grid). */
  startSlot: number;
  bpm: number;
  swing: number;
}

/** Bars in the export: one pass of the chain, or one bar without a chain. */
export function exportBars(spec: ExportSpec): number {
  return Math.max(1, spec.chain.length);
}

/** Length of the bars themselves (without the ring-out), in seconds. */
export function exportSeconds(spec: ExportSpec): number {
  return exportBars(spec) * STEPS * stepDuration(spec.bpm);
}

/**
 * Run the real Transport — the same StepSequencer, swing rule, chain and bar
 * logic as live playback — on a virtual clock starting at 0, and pass every
 * hit in the exported bars to `trigger(track, time)`. Step 1 of bar 1 is at
 * time 0. Hits from the bar after the last are not passed on.
 */
export async function scheduleExport(spec: ExportSpec, trigger: (track: number, time: number) => void): Promise<number> {
  const end = exportSeconds(spec);
  let now = 0;
  let hits = 0;
  const engine: Engine = {
    mode: 'offline',
    start: async () => {},
    now: () => now,
    displayNow: () => now,
    trigger: (track, time) => {
      if (time < end - 1e-9) {
        trigger(track, time);
        hits++;
      }
    },
    cancelAfter: () => {},
  };
  const transport = new Transport(engine, (slot) => spec.patterns[slot], () => spec.bpm, {
    startDelay: 0,
    getSwing: () => spec.swing,
    getStartSlot: () => spec.startSlot,
    getChain: () => spec.chain,
  });
  await transport.play();
  // Tick the way the live timer does, just without waiting in between.
  while (now < end) {
    now += 0.025;
    transport.tick();
  }
  transport.stop();
  return hits;
}
