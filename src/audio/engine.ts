import { TRACK_COUNT } from '../core/pattern';
import type { Engine } from '../transport';
import { recordNode, type Recording } from './recorder';
import { TRACK_VOICES } from './voices';

/** Real sound through Web Audio. The AudioContext is made on first Play. */
export class AudioEngine implements Engine {
  readonly mode = 'audio' as const;
  readonly triggers = new Array<number>(TRACK_COUNT).fill(0);
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  /** End of the master chain: what goes to the speakers. */
  private output: AudioNode | null = null;
  private meterBuf: Float32Array<ArrayBuffer> | null = null;
  private pending: { time: number; nodes: AudioScheduledSourceNode[] }[] = [];

  get contextState(): AudioContextState | 'none' {
    return this.ctx ? this.ctx.state : 'none';
  }

  async start(): Promise<void> {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      // All six voices at once reach ~2.1 raw; this plus the limiter keeps
      // a full step under full scale.
      master.gain.value = 0.7;
      // A fast limiter so stacked hits don't clip.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      master.connect(limiter).connect(ctx.destination);
      limiter.connect(analyser);
      this.ctx = ctx;
      this.master = master;
      this.analyser = analyser;
      this.output = limiter;
      this.meterBuf = new Float32Array(analyser.fftSize);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  displayNow(): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    // Where the audio actually leaving the speakers is, interpolated so the
    // light moves smoothly between audio callbacks.
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.contextTime > 0) {
      return ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    }
    return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
  }

  trigger(track: number, time: number): void {
    this.triggers[track]++;
    const voice = TRACK_VOICES[track];
    if (!voice || !this.ctx || !this.master) return;
    const nodes = voice(this.ctx, this.master, time);
    const now = this.ctx.currentTime;
    this.pending = this.pending.filter((p) => p.time > now);
    this.pending.push({ time, nodes });
  }

  cancelAfter(time: number): void {
    for (const p of this.pending) {
      if (p.time > time) for (const n of p.nodes) n.stop(0);
    }
    this.pending = [];
  }

  /** Record the next `seconds` of what goes to the speakers (tests only). */
  async recordOutput(seconds: number): Promise<Recording> {
    if (!this.ctx || !this.output) throw new Error('no audio yet: press Play first');
    return recordNode(this.ctx, this.output, seconds);
  }

  /** Loudest sample in the last ~45 ms of output (0..1). */
  peak(): number {
    if (!this.analyser || !this.meterBuf) return 0;
    this.analyser.getFloatTimeDomainData(this.meterBuf);
    let m = 0;
    for (const v of this.meterBuf) m = Math.max(m, Math.abs(v));
    return m;
  }
}

/**
 * Capture mode (?capture=1): no AudioContext and no sound. Both clocks are
 * the page clock, so a frame-by-frame recorder that steps performance.now()
 * steps the running light and the pad flashes with it.
 */
export class CaptureEngine implements Engine {
  readonly mode = 'capture' as const;
  readonly triggers = new Array<number>(TRACK_COUNT).fill(0);
  readonly contextState = 'none' as const;
  async start(): Promise<void> {}
  now(): number {
    return performance.now() / 1000;
  }
  displayNow(): number {
    return performance.now() / 1000;
  }
  trigger(track: number): void {
    this.triggers[track]++;
  }
  cancelAfter(): void {}
  peak(): number {
    return 0;
  }
}
