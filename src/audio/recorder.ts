/**
 * Records what a node outputs, sample for sample, with the audio-clock time
 * of the first sample, so a test can check *when* something was heard.
 * Used only by the test hook; nothing is made until a recording is asked for.
 */

const WORKLET = `
class BeatgridRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = true;
    this.frame = -1;
    this.port.onmessage = () => { this.on = false; };
  }
  process(inputs) {
    // Count frames ourselves from the first block: Chrome now and then
    // reports a stale currentFrame (the previous block's) for one block.
    // currentFrame is sent too, so the main thread can check the count.
    if (this.frame < 0) this.frame = currentFrame;
    // When everything upstream has gone quiet Chrome passes no channels at
    // all: that block is silence, sent as data null.
    const ch = inputs[0] && inputs[0][0];
    this.port.postMessage({ frame: this.frame, reported: currentFrame, data: ch ? ch.slice(0) : null });
    this.frame += ch ? ch.length : 128;
    return this.on;
  }
}
registerProcessor('beatgrid-recorder', BeatgridRecorder);
`;

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();

export interface Recording {
  /** Audio-clock time (s) of samples[0]. */
  startTime: number;
  sampleRate: number;
  samples: Float32Array;
  /** Blocks the audio clock skipped past (should be 0). Silent blocks are filled with zeros, not counted. */
  gaps: number;
  /** Blocks where Chrome reported a stale frame number (harmless: frames are counted, not trusted). */
  stale: number;
}

export async function recordNode(ctx: AudioContext, node: AudioNode, seconds: number): Promise<Recording> {
  let ready = loaded.get(ctx);
  if (!ready) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    ready = ctx.audioWorklet.addModule(url);
    loaded.set(ctx, ready);
  }
  await ready;
  const rec = new AudioWorkletNode(ctx, 'beatgrid-recorder', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
  // Through a muted gain to the speakers, so the node is always pulled.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.connect(rec).connect(mute).connect(ctx.destination);

  const want = Math.round(seconds * ctx.sampleRate);
  const samples = new Float32Array(want);
  let first = -1;
  let gaps = 0;
  let stale = 0;
  await new Promise<void>((resolve) => {
    rec.port.onmessage = (e: MessageEvent<{ frame: number; reported: number; data: Float32Array | null }>) => {
      const { frame, reported, data } = e.data;
      if (first < 0) first = frame;
      // Clock ahead of our count: a block really went missing. Behind: Chrome's stale-frame quirk.
      if (reported > frame) gaps++;
      else if (reported < frame) stale++;
      const at = frame - first;
      if (data && at < want) samples.set(data.subarray(0, want - at), at);
      if (at + 128 >= want) resolve();
    };
  });
  rec.port.postMessage('stop');
  node.disconnect(rec);
  rec.disconnect();
  mute.disconnect();
  return { startTime: first / ctx.sampleRate, sampleRate: ctx.sampleRate, samples, gaps, stale };
}
