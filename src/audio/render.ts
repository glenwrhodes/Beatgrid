import { encodeWav16 } from '../core/wav';
import { exportBars, exportSeconds, scheduleExport, type ExportSpec } from '../exportPlan';
import { buildMaster, LIMITER_SETTLE, masterDelayFrames } from './master';
import { TRACK_VOICES } from './voices';

/** Longest a sound can ring after the last bar (the open hat is ~0.8 s), with room to spare. */
const MAX_TAIL = 1.5;
/** Silence before beat 1, so the limiter has settled (LIMITER_SETTLE, with margin); cut from the file. */
const LEAD_IN = LIMITER_SETTLE + 0.1;
/** Quieter than this is 0 in a 16-bit file: where the ring-out ends. */
const SILENT = 0.5 / 32767;

export interface Rendered {
  /** Stereo samples; beat 1 of bar 1 is at sample 0. */
  channels: Float32Array[];
  sampleRate: number;
  bars: number;
  /** Where the last bar ends, in samples (the ring-out follows). */
  barFrames: number;
  /** Samples of limiter look-ahead cut from the start so beat 1 lands on sample 0. */
  trimmedFrames: number;
  /** Samples of settling silence rendered before beat 1 and cut off as well. */
  leadInFrames: number;
  hits: number;
}

/**
 * Render the export offline: the chain's hits (scheduled by the real
 * Transport) through the same voices and the same master chain as live
 * playback, in an OfflineAudioContext. No sound plays and no live
 * AudioContext is needed, so this also works in capture mode.
 */
export async function renderExport(spec: ExportSpec, sampleRate = 44100): Promise<Rendered> {
  const delay = await masterDelayFrames(sampleRate);
  const lead = Math.round(LEAD_IN * sampleRate);
  const leadIn = lead / sampleRate;
  const barFrames = Math.round(exportSeconds(spec) * sampleRate);
  const total = lead + delay + barFrames + Math.ceil(MAX_TAIL * sampleRate);
  const ctx = new OfflineAudioContext(2, total, sampleRate);
  const master = buildMaster(ctx);
  master.output.connect(ctx.destination);
  const hits = await scheduleExport(spec, (track, time) => {
    TRACK_VOICES[track](ctx, master.input, leadIn + time);
  });
  const out = await ctx.startRendering();

  // Cut the lead-in and the look-ahead from the front, so beat 1 is sample 0,
  // then the silence from the end (never into the bars).
  const start = lead + delay;
  const raw = [out.getChannelData(0), out.getChannelData(1)];
  let end = barFrames;
  for (const ch of raw) {
    for (let i = ch.length - 1; i >= start + end; i--) {
      if (Math.abs(ch[i]) >= SILENT) {
        end = Math.max(end, i - start + 1);
        break;
      }
    }
  }
  const channels = raw.map((ch) => ch.slice(start, start + end));
  return { channels, sampleRate, bars: exportBars(spec), barFrames, trimmedFrames: delay, leadInFrames: lead, hits };
}

/** Render and encode as a 16-bit stereo WAV file. */
export async function exportWav(spec: ExportSpec, sampleRate = 44100): Promise<{ bytes: Uint8Array<ArrayBuffer>; info: Omit<Rendered, 'channels'> }> {
  const r = await renderExport(spec, sampleRate);
  const { channels, ...info } = r;
  return { bytes: encodeWav16(channels, sampleRate), info };
}
