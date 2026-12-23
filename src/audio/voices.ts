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
