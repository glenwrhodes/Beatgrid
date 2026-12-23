import { TRACK_COUNT, type Pattern } from './core/pattern';
import { flashLevels, playheadAt, type FiredStep } from './core/playhead';
import { DEFAULT_SWING, StepSequencer } from './core/timing';

/** What the transport needs from a sound engine (real audio or silent capture). */
export interface Engine {
  readonly mode: 'audio' | 'capture';
  /** Get ready to play (e.g. resume the AudioContext). */
  start(): Promise<void>;
  /** Clock used for scheduling, in seconds. */
  now(): number;
  /** Clock used for drawing: when the sound now leaving the speakers was scheduled. */
  displayNow(): number;
  /** Play `track` at clock time `time`. */
  trigger(track: number, time: number): void;
  /** Silence anything scheduled to start after `time`. */
  cancelAfter(time: number): void;
}

export interface TransportOptions {
  /** How far ahead steps are scheduled, in seconds. */
  lookahead?: number;
  /** Gap between pressing Play and step 1, in seconds. */
  startDelay?: number;
  /** Swing in percent (50 = straight), read for every new step. */
  getSwing?: () => number;
}

export class Transport {
  private seq = new StepSequencer();
  private fired: FiredStep[] = [];
  private state: 'stopped' | 'starting' | 'playing' = 'stopped';
  private readonly lookahead: number;
  private readonly startDelay: number;
  private readonly getSwing: () => number;

  constructor(
    readonly engine: Engine,
    private getPattern: () => Pattern,
    private getBpm: () => number,
    opts: TransportOptions = {},
  ) {
    this.lookahead = opts.lookahead ?? 0.1;
    this.startDelay = opts.startDelay ?? 0.05;
    this.getSwing = opts.getSwing ?? (() => DEFAULT_SWING);
  }

  /** Steps that went out after their time (moved the light but were not sounded). */
  private late = 0;
  /** Longest gap between two scheduler ticks while playing: on the engine clock, and on the page clock. */
  private maxTickGap = 0;
  private maxTickGapPage = 0;
  private lastTick: number | null = null;
  private lastTickPage = 0;

  /**
   * Scheduler health since load: skipped and late steps, and the longest gap
   * between ticks (s) on the engine clock and on the page clock. A big engine
   * gap with a small page gap means the audio clock jumped, not the page.
   */
  health(): { skipped: number; late: number; maxTickGap: number; maxTickGapPage: number } {
    return { skipped: this.seq.skipped, late: this.late, maxTickGap: this.maxTickGap, maxTickGapPage: this.maxTickGapPage };
  }

  /** The most recently scheduled steps and their start times on the engine clock. */
  scheduledSteps(): { step: number; time: number }[] {
    return this.fired.slice(-32).map((f) => ({ step: f.step, time: f.time }));
  }

  get playing(): boolean {
    return this.state !== 'stopped';
  }

  async play(): Promise<void> {
    if (this.state !== 'stopped') return;
    this.state = 'starting';
    await this.engine.start();
    if (this.state !== 'starting') return; // stopped while starting up
    this.state = 'playing';
    this.fired = [];
    this.lastTick = null;
    this.seq.start(this.engine.now() + this.startDelay);
    this.tick();
  }

  stop(): void {
    if (this.state === 'stopped') return;
    this.state = 'stopped';
    this.seq.stop();
    this.engine.cancelAfter(this.engine.now());
    this.fired = [];
  }

  toggle(): void {
    if (this.playing) this.stop();
    else void this.play();
  }

  /** Schedule whatever falls inside the lookahead. Safe to call as often as you like. */
  tick(): void {
    if (this.state !== 'playing') return;
    const now = this.engine.now();
    const pageNow = performance.now() / 1000;
    if (this.lastTick !== null) {
      this.maxTickGap = Math.max(this.maxTickGap, now - this.lastTick);
      this.maxTickGapPage = Math.max(this.maxTickGapPage, pageNow - this.lastTickPage);
    }
    this.lastTick = now;
    this.lastTickPage = pageNow;
    const pattern = this.getPattern();
    for (const ev of this.seq.advance(now, now + this.lookahead, this.getBpm(), this.getSwing())) {
      const tracks: number[] = [];
      for (let t = 0; t < TRACK_COUNT; t++) if (pattern[t][ev.step]) tracks.push(t);
      // A step that is already late still moves the light, but is not sounded.
      if (ev.time >= now - 0.01) for (const t of tracks) this.engine.trigger(t, ev.time);
      else this.late++;
      this.fired.push({ step: ev.step, time: ev.time, tracks });
    }
    // Keep only the recent past for drawing.
    const keepFrom = now - 1;
    if (this.fired.length > 64) this.fired = this.fired.filter((f) => f.time >= keepFrom);
  }

  /** Step under the running light, or -1 when stopped. */
  playhead(): number {
    return this.state === 'playing' ? playheadAt(this.fired, this.engine.displayNow()) : -1;
  }

  flashes(): Float32Array {
    return flashLevels(this.state === 'playing' ? this.fired : [], this.engine.displayNow());
  }
}
