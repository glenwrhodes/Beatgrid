/**
 * The master chain every sound goes through, live and in the WAV export:
 * a gain, then a fast limiter so stacked hits don't clip. Built by one
 * function so the two can't drift apart.
 */

/** All six voices at once reach ~2.1 raw; this plus the limiter keeps a full step under full scale. */
export const MASTER_GAIN = 0.7;

export interface Master {
  /** Voices connect here. */
  input: GainNode;
  /** End of the chain: connect to the speakers or the render destination. */
  output: AudioNode;
}

export function buildMaster(ctx: BaseAudioContext): Master {
  const input = ctx.createGain();
  input.gain.value = MASTER_GAIN;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.08;
  input.connect(limiter);
  return { input, output: limiter };
}

/**
 * How long the limiter needs to settle. Chrome's DynamicsCompressorNode starts
 * out pulling the gain down and recovers over ~0.1 s: a kick on the very first
 * sample came out at 0.46 instead of 0.69, one after 50 ms at 0.65, and from
 * 0.1 s on it is the same as every later kick. Both live playback and the
 * export make sure the limiter has had this long in silence before beat 1.
 */
export const LIMITER_SETTLE = 0.15;

const delayCache = new Map<number, Promise<number>>();

/**
 * How many samples the master chain delays sound by at `sampleRate`.
 * The limiter (DynamicsCompressorNode) looks ahead, so everything comes out
 * a few ms late (6 ms in Chrome). Measured, not assumed: one quiet click is
 * sent through the real chain offline and the first sample it shows up in is
 * the delay.
 */
export function masterDelayFrames(sampleRate: number): Promise<number> {
  let p = delayCache.get(sampleRate);
  if (!p) {
    p = (async () => {
      const ctx = new OfflineAudioContext(1, Math.round(sampleRate * 0.05), sampleRate);
      const master = buildMaster(ctx);
      master.output.connect(ctx.destination);
      const click = ctx.createBuffer(1, 1, sampleRate);
      click.getChannelData(0)[0] = 0.25; // well under the threshold: the limiter only delays it
      const src = ctx.createBufferSource();
      src.buffer = click;
      src.connect(master.input);
      src.start(0);
      const out = (await ctx.startRendering()).getChannelData(0);
      const at = out.findIndex((v) => Math.abs(v) > 1e-6);
      if (at < 0) throw new Error('master delay: the click never came out');
      return at;
    })();
    delayCache.set(sampleRate, p);
  }
  return p;
}
