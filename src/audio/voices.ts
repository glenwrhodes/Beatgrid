/**
 * Synthesised drum voices. Each takes any BaseAudioContext (live or offline),
 * an output node and a start time, and returns the source nodes it started so
 * the caller can cancel them.
 */

import { ChokeGroup } from '../core/choke';

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
const curveCache = new WeakMap<BaseAudioContext, Float32Array<ArrayBuffer>>();

/** One second of white noise, made once per context. Deterministic. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      d[i] = (s / 4294967296) * 2 - 1;
    }
    noiseCache.set(ctx, buf);
  }
  return buf;
}

/** Gentle tanh saturation curve for a bit of punch, topping out at 0.8 for headroom. */
function softClip(ctx: BaseAudioContext): Float32Array<ArrayBuffer> {
  let c = curveCache.get(ctx);
  if (!c) {
    c = new Float32Array(1024);
    const drive = 1.8;
    for (let i = 0; i < c.length; i++) {
      const x = (i / (c.length - 1)) * 2 - 1;
      c[i] = (0.8 * Math.tanh(x * drive)) / Math.tanh(drive);
    }
    curveCache.set(ctx, c);
  }
  return c;
}

/**
 * An oscillator swept from `f0` starting at `t`. Its resting frequency is set
 * to `f0` too: in Chrome, an oscillator whose frequency is set only by an
 * event at its start time runs at the default 440 Hz for the part of the
 * render block before `t`, so the sweep starts at a different phase depending
 * on where in the 128-sample block `t` falls — the same hit sounded different
 * from one step to the next (correlation down to ~0 between two kicks).
 */
function sweptOsc(ctx: BaseAudioContext, type: OscillatorType, f0: number, t: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f0;
  o.frequency.setValueAtTime(f0, t);
  return o;
}

/** Kick: a sine whose pitch drops fast from ~160 Hz to ~45 Hz, plus a short click. */
export function kick(ctx: BaseAudioContext, out: AudioNode, t: number, velocity = 1): AudioScheduledSourceNode[] {
  const decay = 0.5;

  const body = sweptOsc(ctx, 'sine', 165, t);
  body.frequency.exponentialRampToValueAtTime(58, t + 0.06);
  body.frequency.exponentialRampToValueAtTime(45, t + decay);

  const bodyAmp = ctx.createGain();
  bodyAmp.gain.setValueAtTime(0.0001, t);
  bodyAmp.gain.exponentialRampToValueAtTime(velocity, t + 0.003);
  bodyAmp.gain.setValueAtTime(velocity, t + 0.02);
  bodyAmp.gain.exponentialRampToValueAtTime(0.0001, t + decay);

  const shaper = ctx.createWaveShaper();
  shaper.curve = softClip(ctx);

  body.connect(bodyAmp).connect(shaper).connect(out);

  // Click: a few milliseconds of filtered noise for the beater attack.
  const click = ctx.createBufferSource();
  click.buffer = noiseBuffer(ctx);
  const clickFilter = ctx.createBiquadFilter();
  clickFilter.type = 'bandpass';
  clickFilter.frequency.value = 3200;
  clickFilter.Q.value = 0.8;
  const clickAmp = ctx.createGain();
  clickAmp.gain.setValueAtTime(0.35 * velocity, t);
  clickAmp.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  click.connect(clickFilter).connect(clickAmp).connect(out);

  body.start(t);
  body.stop(t + decay + 0.05);
  click.start(t);
  click.stop(t + 0.02);
  return [body, click];
}

/** Snare: two detuned drum-head tones that die fast, plus a bright noise rattle. */
export function snare(ctx: BaseAudioContext, out: AudioNode, t: number, velocity = 1): AudioScheduledSourceNode[] {
  const nodes: AudioScheduledSourceNode[] = [];

  // Drum head: two triangles with a quick downward pitch bend.
  const headAmp = ctx.createGain();
  headAmp.gain.setValueAtTime(0.0001, t);
  headAmp.gain.exponentialRampToValueAtTime(0.32 * velocity, t + 0.002);
  headAmp.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
  headAmp.connect(out);
  for (const f of [185, 330]) {
    const o = sweptOsc(ctx, 'triangle', f * 1.25, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    o.connect(headAmp);
    o.start(t);
    o.stop(t + 0.15);
    nodes.push(o);
  }

  // Snare wires: high-passed noise with a longer tail.
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1400;
  const peak = ctx.createBiquadFilter();
  peak.type = 'peaking';
  peak.frequency.value = 4500;
  peak.gain.value = 5;
  const noiseAmp = ctx.createGain();
  noiseAmp.gain.setValueAtTime(0.0001, t);
  noiseAmp.gain.exponentialRampToValueAtTime(0.28 * velocity, t + 0.002);
  noiseAmp.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
  noise.connect(hp).connect(peak).connect(noiseAmp).connect(out);
  noise.start(t, 0.1); // its own slice of the noise buffer
  noise.stop(t + 0.26);
  nodes.push(noise);
  return nodes;
}

/** When the clap's quick hand-claps hit, relative to its start. */
export const CLAP_BURSTS = [0, 0.011, 0.022, 0.033];

/** Clap: band-passed noise in several quick bursts, then a short reverb-like tail. */
export function clap(ctx: BaseAudioContext, out: AudioNode, t: number, velocity = 1): AudioScheduledSourceNode[] {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1250;
  bp.Q.value = 1.1;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 600;
  const amp = ctx.createGain();
  const g = amp.gain;
  // Band-passed noise is quiet, so the clap needs more gain than the others.
  const level = 2.2 * velocity;
  g.setValueAtTime(0, t);
  const last = CLAP_BURSTS[CLAP_BURSTS.length - 1];
  for (const dt of CLAP_BURSTS) {
    g.setValueAtTime(level, t + dt);
    if (dt !== last) g.exponentialRampToValueAtTime(0.03 * level, t + dt + 0.008);
  }
  g.exponentialRampToValueAtTime(0.0001, t + last + 0.2);
  noise.connect(bp).connect(hp).connect(amp).connect(out);
  noise.start(t, 0.5);
  noise.stop(t + last + 0.22);
  return [noise];
}

/* ---- Hi-hats ---- */

/** Inharmonic ratios over a 40 Hz base give the metallic, cymbal-like clang. */
const HAT_RATIOS = [2, 3, 4.16, 5.43, 6.79, 8.21];
const HAT_BASE = 40;
export const CLOSED_HAT_DECAY = 0.07;
/** Time to fall 60 dB. */
export const OPEN_HAT_DECAY = 0.8;
/** How fast a choked open hat is cut, in seconds (short, but not a click). */
const CHOKE_TIME = 0.006;

/** Open hats still ringing, per context, so a closed hat can cut them off. */
const hatChokes = new WeakMap<BaseAudioContext, ChokeGroup<GainNode>>();
function chokeGroup(ctx: BaseAudioContext): ChokeGroup<GainNode> {
  let g = hatChokes.get(ctx);
  if (!g) {
    g = new ChokeGroup<GainNode>();
    hatChokes.set(ctx, g);
  }
  return g;
}

/** Cut off every open hat that started before `t`. */
function chokeOpenHats(ctx: BaseAudioContext, t: number): void {
  for (const gain of chokeGroup(ctx).choke(t)) {
    gain.gain.setValueAtTime(1, t);
    gain.gain.linearRampToValueAtTime(0, t + CHOKE_TIME);
  }
}

/** Shared hat sound: six detuned squares, band-passed high, with a decay envelope. */
function hat(ctx: BaseAudioContext, out: AudioNode, t: number, decay: number, level: number): AudioScheduledSourceNode[] {
  const mix = ctx.createGain();
  mix.gain.value = 1 / HAT_RATIOS.length;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 10000;
  bp.Q.value = 0.9;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7000;
  // Falls 60 dB over `decay`, then a 20 ms fade to true silence. (A fall to
  // -80 dB loses the open hat's ring too early.)
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(level, t + 0.002);
  amp.gain.exponentialRampToValueAtTime(level * 0.001, t + decay);
  amp.gain.linearRampToValueAtTime(0, t + decay + 0.02);
  mix.connect(bp).connect(hp).connect(amp).connect(out);

  const nodes: AudioScheduledSourceNode[] = [];
  for (const r of HAT_RATIOS) {
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = HAT_BASE * r;
    o.connect(mix);
    o.start(t);
    o.stop(t + decay + 0.03);
    nodes.push(o);
  }
  return nodes;
}

/** Closed hat: short and tight. Cuts off any open hat that is still ringing. */
export function closedHat(ctx: BaseAudioContext, out: AudioNode, t: number, velocity = 1): AudioScheduledSourceNode[] {
  chokeOpenHats(ctx, t);
  return hat(ctx, out, t, CLOSED_HAT_DECAY, 3 * velocity);
}

/** Open hat: the same metal, ringing on. A closed hat (or the next open hat) cuts it off. */
export function openHat(ctx: BaseAudioContext, out: AudioNode, t: number, velocity = 1): AudioScheduledSourceNode[] {
  chokeOpenHats(ctx, t);
  const choke = ctx.createGain();
  choke.connect(out);
  chokeGroup(ctx).add(t, t + OPEN_HAT_DECAY + 0.02, choke);
  return hat(ctx, choke, t, OPEN_HAT_DECAY, 2.6 * velocity);
}

/* ---- Tom ---- */

/** Low tom: a sine dropping from ~150 Hz to ~95 Hz, with a soft stick attack. */
export function tom(ctx: BaseAudioContext, out: AudioNode, t: number, velocity = 1): AudioScheduledSourceNode[] {
  const decay = 0.45;
  const body = sweptOsc(ctx, 'sine', 150, t);
  body.frequency.exponentialRampToValueAtTime(100, t + 0.08);
  body.frequency.exponentialRampToValueAtTime(92, t + decay);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(0.75 * velocity, t + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  body.connect(amp).connect(out);

  const stick = ctx.createBufferSource();
  stick.buffer = noiseBuffer(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2500;
  const stickAmp = ctx.createGain();
  stickAmp.gain.setValueAtTime(0.25 * velocity, t);
  stickAmp.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  stick.connect(lp).connect(stickAmp).connect(out);

  body.start(t);
  body.stop(t + decay + 0.05);
  stick.start(t, 0.8);
  stick.stop(t + 0.04);
  return [body, stick];
}

export type Voice = (ctx: BaseAudioContext, out: AudioNode, t: number, velocity?: number) => AudioScheduledSourceNode[];

/** Voice for each track row, top to bottom. */
export const TRACK_VOICES: readonly Voice[] = [kick, snare, clap, closedHat, openHat, tom];
