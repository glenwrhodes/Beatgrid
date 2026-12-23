import { describe, expect, it } from 'vitest';
import { encodeWav16, toInt16 } from './wav';

/** Read a WAV back with a separate, minimal parser. */
function parse(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (at: number, n: number) => String.fromCharCode(...bytes.slice(at, at + n));
  const channels = v.getUint16(22, true);
  const dataBytes = v.getUint32(40, true);
  const samples: number[][] = Array.from({ length: channels }, () => []);
  for (let i = 0; i < dataBytes / 2; i++) samples[i % channels].push(v.getInt16(44 + i * 2, true));
  return {
    riff: str(0, 4),
    riffSize: v.getUint32(4, true),
    wave: str(8, 4),
    fmt: str(12, 4),
    format: v.getUint16(20, true),
    channels,
    sampleRate: v.getUint32(24, true),
    byteRate: v.getUint32(28, true),
    blockAlign: v.getUint16(32, true),
    bits: v.getUint16(34, true),
    data: str(36, 4),
    dataBytes,
    samples,
  };
}

describe('WAV encoding', () => {
  it('writes a 16-bit stereo PCM header', () => {
    const w = parse(encodeWav16([new Float32Array(10), new Float32Array(10)], 44100));
    expect(w).toMatchObject({
      riff: 'RIFF',
      riffSize: 36 + 40,
      wave: 'WAVE',
      fmt: 'fmt ',
      format: 1,
      channels: 2,
      sampleRate: 44100,
      byteRate: 44100 * 4,
      blockAlign: 4,
      bits: 16,
      data: 'data',
      dataBytes: 40,
    });
  });

  it('interleaves left and right, frame by frame', () => {
    const l = Float32Array.from([0, 0.5, -0.5]);
    const r = Float32Array.from([1, -1, 0.25]);
    const w = parse(encodeWav16([l, r], 48000));
    expect(w.samples[0]).toEqual([0, 16384, -16384]);
    expect(w.samples[1]).toEqual([32767, -32767, 8192]);
  });

  it('clamps anything past full scale instead of wrapping, and treats NaN as silence', () => {
    expect([toInt16(1.5), toInt16(-3), toInt16(NaN), toInt16(0)]).toEqual([32767, -32767, 0, 0]);
    for (const x of [0.5, 0.25, 1 / 3, 0.123456]) expect(toInt16(-x)).toBe(-toInt16(x));
  });

  it('round-trips within half a 16-bit step', () => {
    const x = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 7) * 0.9);
    const back = parse(encodeWav16([x], 44100)).samples[0].map((s) => s / 32767);
    expect(Math.max(...back.map((b, i) => Math.abs(b - x[i])))).toBeLessThanOrEqual(0.5 / 32767 + 1e-9);
  });

  it('rejects channels of different lengths', () => {
    expect(() => encodeWav16([new Float32Array(3), new Float32Array(4)], 44100)).toThrow(RangeError);
    expect(() => encodeWav16([], 44100)).toThrow(RangeError);
  });
});
