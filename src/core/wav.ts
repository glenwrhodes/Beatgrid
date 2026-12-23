/**
 * 16-bit PCM WAV encoding. Pure: channels of floats in, file bytes out.
 * Samples are clamped to -1..1 and rounded to the nearest 16-bit step.
 */
export function encodeWav16(channels: readonly Float32Array[], sampleRate: number): Uint8Array<ArrayBuffer> {
  const n = channels.length;
  if (n < 1) throw new RangeError('need at least one channel');
  const frames = channels[0].length;
  if (channels.some((c) => c.length !== frames)) throw new RangeError('channels differ in length');
  const blockAlign = n * 2;
  const dataBytes = frames * blockAlign;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, n, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * blockAlign, true); // bytes per second
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, 16, true); // bits per sample
  ascii(36, 'data');
  v.setUint32(40, dataBytes, true);
  let at = 44;
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < n; c++) {
      v.setInt16(at, toInt16(channels[c][f]), true);
      at += 2;
    }
  }
  return new Uint8Array(buf);
}

/**
 * One sample to 16 bits: -1 → -32767, 1 → 32767. Symmetric: silence is 0,
 * nothing wraps, and halves round away from zero so x and -x give mirror values.
 */
export function toInt16(x: number): number {
  const c = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
  const v = c * 32767;
  return v < 0 ? -Math.round(-v) : Math.round(v);
}
