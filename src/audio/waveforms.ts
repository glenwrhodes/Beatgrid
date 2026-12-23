import { waveformColumns } from '../core/debug';
import { TRACK_VOICES } from './voices';

/** Longest sound looked at; every voice dies well within it. */
const RENDER_SECONDS = 1.2;
/** Below this a voice counts as silent: where its picture ends. */
const SILENT = 0.001;

export interface Waveform {
  min: Float32Array;
  max: Float32Array;
  /** Loudest sample. */
  peak: number;
  /** How long the voice sounds (until it stays below -60 dB), in seconds: the picture's width. */
  seconds: number;
}

/**
 * Render every voice once, offline, with the real voice code, and reduce
 * each to `columns` min/max pairs for drawing. Each picture spans that
 * voice's own length, so short and long voices both fill their box.
 * Uses OfflineAudioContext: nothing plays and no live AudioContext is made.
 */
export async function renderWaveforms(columns: number, sampleRate = 44100): Promise<Waveform[]> {
  const length = Math.round(RENDER_SECONDS * sampleRate);
  return Promise.all(
    TRACK_VOICES.map(async (voice) => {
      const ctx = new OfflineAudioContext(1, length, sampleRate);
      voice(ctx, ctx.destination, 0);
      const data = (await ctx.startRendering()).getChannelData(0);
      let peak = 0;
      let end = 0;
      for (let i = 0; i < data.length; i++) {
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
        if (a > SILENT) end = i;
      }
      const used = Math.max(columns, end + 1);
      const { min, max } = waveformColumns(data.subarray(0, used), columns);
      return { min, max, peak, seconds: used / sampleRate };
    }),
  );
}
