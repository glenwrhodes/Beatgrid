import { TRACK_COUNT, type Pattern } from './core/pattern';
import { flashLevels, playheadAt, type FiredStep } from './core/playhead';
import { StepSequencer } from './core/timing';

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
}

export class Transport {
  private seq = new StepSequencer();
  private fired: FiredStep[] = [];
  private state: 'stopped' | 'starting' | 'playing' = 'stopped';
  private readonly lookahead: number;
  private readonly startDelay: number;

  constructor(
    readonly engine: Engine,
    private getPattern: () => Pattern,
    private getBpm: () => number,
    opts: TransportOptions = {},
  ) {
    this.lookahead = opts.lookahead ?? 0.1;
    this.startDelay = opts.startDelay ?? 0.05;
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
    const pattern = this.getPattern();
    for (const ev of this.seq.advance(now, now + this.lookahead, this.getBpm())) {
      const tracks: number[] = [];
      for (let t = 0; t < TRACK_COUNT; t++) if (pattern[t][ev.step]) tracks.push(t);
      // A step that is already late still moves the light, but is not sounded.
      if (ev.time >= now - 0.01) for (const t of tracks) this.engine.trigger(t, ev.time);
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
