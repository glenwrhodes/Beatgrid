/**
 * Synthesised drum voices. Each takes any BaseAudioContext (live or offline),
 * an output node and a start time, and returns the source nodes it started so
 * the caller can cancel them.
 */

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

/** Kick: a sine whose pitch drops fast from ~160 Hz to ~45 Hz, plus a short click. */
export function kick(ctx: BaseAudioContext, out: AudioNode, t: number, velocity = 1): AudioScheduledSourceNode[] {
  const decay = 0.5;

  const body = ctx.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(165, t);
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
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f * 1.25, t);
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

export type Voice = (ctx: BaseAudioContext, out: AudioNode, t: number, velocity?: number) => AudioScheduledSourceNode[];

/** Voice for each track row. Rows without one yet are silent. */
export const TRACK_VOICES: readonly (Voice | null)[] = [kick, snare, clap, null, null, null];
