import { STEPS } from './pattern';

export const DEFAULT_BPM = 120;

/** Swing, as the share of a pair of 16ths taken by the first one: 50% is straight. */
export const MIN_SWING = 50;
export const MAX_SWING = 75;
export const DEFAULT_SWING = 50;

/** Length of one 16th-note step in seconds. */
export function stepDuration(bpm: number): number {
  return 60 / bpm / 4;
}

/**
 * THE swing rule, used by live playback, capture mode and the WAV export:
 * how late a step starts compared with the straight 16th-note grid.
 *
 * Steps pair up (1+2, 3+4, ...). With swing S% the first step of a pair keeps
 * its place and the second starts S% of the way through the pair, so it is
 * delayed by (2·S/100 − 1) of a step: 0 at 50%, half a step at 75%.
 */
export function swingDelay(step: number, bpm: number, swing: number): number {
  if (step % 2 === 0) return 0;
  const s = Math.min(MAX_SWING, Math.max(MIN_SWING, swing));
  return (2 * (s / 100) - 1) * stepDuration(bpm);
}

export interface StepEvent {
  /** 0..15 */
  step: number;
  /** Clock time (seconds) the step starts, swing included. */
  time: number;
}

/**
 * Works out which steps fall due on a clock. It knows nothing about audio:
 * call advance() regularly with the current time and it returns every step
 * that starts before `until` (now + lookahead) that it hasn't returned yet.
 *
 * Internally it walks a straight 16th-note grid; swing is added to each
 * step's time on the way out, so tempo changes always work on the grid.
 */
export class StepSequencer {
  private nextStep = 0;
  /** Grid (unswung) time of the next step. */
  private nextTime = 0;
  /** Grid time of the last step returned, or null before the first. */
  private lastTime: number | null = null;
  private running = false;
  /** Steps skipped because the clock jumped past them (see advance). */
  skipped = 0;

  constructor(readonly steps: number = STEPS) {}

  get isRunning(): boolean {
    return this.running;
  }

  start(time: number): void {
    this.nextStep = 0;
    this.nextTime = time;
    this.lastTime = null;
    this.running = true;
  }

  stop(): void {
    this.running = false;
  }

  advance(now: number, until: number, bpm: number, swing: number = DEFAULT_SWING): StepEvent[] {
    if (!this.running) return [];
    const dur = stepDuration(bpm);
    // The next step's start is worked out from the tempo in force now, not
    // the tempo when the previous step was scheduled, so a tempo change
    // takes effect from the very next step.
    if (this.lastTime !== null) this.nextTime = this.lastTime + dur;
    // If the clock jumped past whole steps (a throttled timer, a recorder
    // stepping time), skip to the step that contains `now` rather than
    // returning a burst of stale steps.
    if (this.nextTime + dur <= now) {
      const missed = Math.floor((now - this.nextTime) / dur);
      this.skipped += missed;
      this.nextStep = (this.nextStep + missed) % this.steps;
      this.nextTime += missed * dur;
    }
    const out: StepEvent[] = [];
    while (this.nextTime + swingDelay(this.nextStep, bpm, swing) < until) {
      out.push({ step: this.nextStep, time: this.nextTime + swingDelay(this.nextStep, bpm, swing) });
      this.lastTime = this.nextTime;
      this.nextStep = (this.nextStep + 1) % this.steps;
      this.nextTime += dur;
    }
    return out;
  }
}
