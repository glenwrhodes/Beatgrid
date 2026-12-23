import { STEPS } from './pattern';

export const DEFAULT_BPM = 120;

/** Length of one 16th-note step in seconds. */
export function stepDuration(bpm: number): number {
  return 60 / bpm / 4;
}

export interface StepEvent {
  /** 0..15 */
  step: number;
  /** Clock time (seconds) the step starts. */
  time: number;
}

/**
 * Works out which steps fall due on a clock. It knows nothing about audio:
 * call advance() regularly with the current time and it returns every step
 * that starts before `until` (now + lookahead) that it hasn't returned yet.
 */
export class StepSequencer {
  private nextStep = 0;
  private nextTime = 0;
  /** Start time of the last step returned, or null before the first. */
  private lastTime: number | null = null;
  private running = false;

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

  advance(now: number, until: number, bpm: number): StepEvent[] {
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
      this.nextStep = (this.nextStep + missed) % this.steps;
      this.nextTime += missed * dur;
    }
    const out: StepEvent[] = [];
    while (this.nextTime < until) {
      out.push({ step: this.nextStep, time: this.nextTime });
      this.lastTime = this.nextTime;
      this.nextStep = (this.nextStep + 1) % this.steps;
      this.nextTime += dur;
    }
    return out;
  }
}
