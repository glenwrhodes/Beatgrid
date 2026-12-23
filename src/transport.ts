import { TRACK_COUNT, type Pattern } from './core/pattern';
import { flashLevels, playheadAt, stepAt, type FiredStep } from './core/playhead';
import { DEFAULT_SWING, StepSequencer } from './core/timing';

/** What the transport needs from a sound engine (real audio or silent capture). */
export interface Engine {
  readonly mode: 'audio' | 'capture' | 'offline';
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
  /** Pattern slot the first bar plays when Play is pressed (default 0). */
  getStartSlot?: () => number;
  /**
   * The pattern chain (slots in play order), read at every bar line. When it
   * isn't empty each bar plays its next cell, looping; when empty, the
   * selected or cued pattern plays.
   */
  getChain?: () => readonly number[];
}

/** A scheduled step as the hook reports it. */
export interface ScheduledStep {
  step: number;
  time: number;
  /** Pattern slot it was played from. */
  slot: number;
  /** Tracks sent to the engine for it. */
  tracks: readonly number[];
  /** Chain cell its bar came from, or null without a chain. */
  chainPos: number | null;
}

export class Transport {
  private seq = new StepSequencer();
  private fired: FiredStep[] = [];
  private state: 'stopped' | 'starting' | 'playing' = 'stopped';
  private readonly lookahead: number;
  private readonly startDelay: number;
  private readonly getSwing: () => number;
  private readonly getStartSlot: () => number;
  private readonly getChain: () => readonly number[];
  /** Chain cell of the bar being scheduled now, or null (no chain, or before the first bar). */
  private chainPos: number | null = null;
  /** Slot of the bar being scheduled now. */
  private barSlot = 0;
  /** Slot waiting for the next bar line, or null. */
  private cue: number | null = null;

  /**
   * `getPattern(slot)` is read for every step, so edits to the playing
   * pattern are heard from the next step.
   */
  constructor(
    readonly engine: Engine,
    private getPattern: (slot: number) => Pattern,
    private getBpm: () => number,
    opts: TransportOptions = {},
  ) {
    this.lookahead = opts.lookahead ?? 0.1;
    this.startDelay = opts.startDelay ?? 0.05;
    this.getSwing = opts.getSwing ?? (() => DEFAULT_SWING);
    this.getStartSlot = opts.getStartSlot ?? (() => 0);
    this.getChain = opts.getChain ?? (() => []);
  }

  /**
   * While playing, ask for `slot` to take over at the next bar line that
   * hasn't been scheduled yet. Asking for the slot already playing cancels
   * a waiting cue. Returns false when not playing (the caller should just
   * select the slot; it is read when the first bar starts).
   */
  cuePattern(slot: number): boolean {
    if (this.state !== 'playing') return false;
    // While a chain plays, the chain decides every bar: nothing to cue.
    if (this.getChain().length > 0) return true;
    this.cue = slot === this.barSlot ? null : slot;
    return true;
  }

  /** Chain cell of the bar under the running light, or null (stopped, or no chain playing). */
  shownChainPos(): number | null {
    if (this.state !== 'playing') return null;
    return stepAt(this.fired, this.engine.displayNow())?.chainPos ?? null;
  }

  /** Slot of the step under the running light, or null when stopped or before the first step. */
  shownSlot(): number | null {
    if (this.state !== 'playing') return null;
    return stepAt(this.fired, this.engine.displayNow())?.slot ?? null;
  }

  /**
   * The slot to show as cued: one waiting for the bar line, or one whose
   * bar is already scheduled but not yet reached by the running light.
   */
  cuedSlot(): number | null {
    if (this.state !== 'playing') return null;
    if (this.cue !== null) return this.cue;
    // A chain's next bar is not a cue: don't blink it in the moment between scheduling and hearing it.
    if (this.getChain().length > 0) return null;
    const shown = this.shownSlot();
    const last = this.fired.at(-1)?.slot ?? null;
    return shown !== null && last !== null && last !== shown ? last : null;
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
  scheduledSteps(): ScheduledStep[] {
    return this.fired
      .slice(-32)
      .map((f) => ({ step: f.step, time: f.time, slot: f.slot ?? 0, tracks: [...f.tracks], chainPos: f.chainPos ?? null }));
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
    this.cue = null;
    this.chainPos = null;
    this.barSlot = this.getStartSlot();
    this.seq.start(this.engine.now() + this.startDelay);
    this.tick();
  }

  stop(): void {
    if (this.state === 'stopped') return;
    this.state = 'stopped';
    this.seq.stop();
    this.engine.cancelAfter(this.engine.now());
    this.fired = [];
    this.cue = null;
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
    for (const ev of this.seq.advance(now, now + this.lookahead, this.getBpm(), this.getSwing())) {
      if (ev.step === 0) this.startBar();
      const pattern = this.getPattern(this.barSlot);
      const tracks: number[] = [];
      for (let t = 0; t < TRACK_COUNT; t++) if (pattern[t][ev.step]) tracks.push(t);
      // A step that is already late still moves the light, but is not sounded.
      if (ev.time >= now - 0.01) for (const t of tracks) this.engine.trigger(t, ev.time);
      else this.late++;
      this.fired.push({ step: ev.step, time: ev.time, tracks, slot: this.barSlot, chainPos: this.chainPos });
    }
    // Keep only the recent past for drawing.
    const keepFrom = now - 1;
    if (this.fired.length > 64) this.fired = this.fired.filter((f) => f.time >= keepFrom);
  }

  /**
   * A bar line: decide which pattern the new bar plays. With a chain, its
   * next cell (the first cell on the first bar), looping at the end; the
   * chain is read now, so edits made while playing count from the next bar.
   * Without one, a cued pattern takes over, or the current one carries on.
   */
  private startBar(): void {
    const chain = this.getChain();
    if (chain.length > 0) {
      this.chainPos = this.chainPos === null ? 0 : (this.chainPos + 1) % chain.length;
      this.barSlot = chain[this.chainPos];
      this.cue = null;
      return;
    }
    this.chainPos = null;
    if (this.cue !== null) {
      this.barSlot = this.cue;
      this.cue = null;
    }
  }

  /** Step under the running light, or -1 when stopped. */
  playhead(): number {
    return this.state === 'playing' ? playheadAt(this.fired, this.engine.displayNow()) : -1;
  }

  flashes(): Float32Array {
    return flashLevels(this.state === 'playing' ? this.fired : [], this.engine.displayNow());
  }
}
