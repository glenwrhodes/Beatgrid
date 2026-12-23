// Shared sound measurements for the headless checks: read a WAV file, and
// describe each bar of a recording by where hits start and how bright they are.

/** Parse a PCM WAV (16-bit) into float channels. Independent of the app's encoder. */
export function parseWav(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tag = (at) => String.fromCharCode(buf[at], buf[at + 1], buf[at + 2], buf[at + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a RIFF/WAVE file');
  let at = 12;
  let fmt = null;
  let data = null;
  while (at + 8 <= buf.length) {
    const id = tag(at);
    const size = v.getUint32(at + 4, true);
    if (id === 'fmt ') fmt = { format: v.getUint16(at + 8, true), channels: v.getUint16(at + 10, true), sampleRate: v.getUint32(at + 12, true), byteRate: v.getUint32(at + 16, true), blockAlign: v.getUint16(at + 20, true), bits: v.getUint16(at + 22, true) };
    if (id === 'data') data = { at: at + 8, size };
    at += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('missing fmt or data chunk');
  const frames = data.size / fmt.blockAlign;
  const ch = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
  for (let f = 0; f < frames; f++) for (let c = 0; c < fmt.channels; c++) ch[c][f] = v.getInt16(data.at + (f * fmt.channels + c) * 2, true) / 32767;
  return { ...fmt, frames, riffSize: v.getUint32(4, true), dataBytes: data.size, ch };
}

/**
 * For each bar: a 16-character string of where hits start ('x' = energy jumps
 * at that step) and the average brightness of those hits (how much of the
 * sound is high frequency: kick ≈ 0.02, clap ≈ 0.4, hi-hat > 1).
 * `barStart(k)` is the sample index where bar k's step 1 is heard.
 */
export function describeBars(x, sr, barStart, bars, stepSeconds) {
  const ms = (m) => Math.round((m / 1000) * sr);
  const energy = (a, b) => {
    let e = 0;
    for (let i = Math.max(1, a); i < Math.min(x.length, b); i++) e += x[i] * x[i];
    return e / Math.max(1, b - a);
  };
  const brightness = (a, b) => {
    let e = 0;
    let d = 0;
    for (let i = Math.max(1, a); i < Math.min(x.length, b); i++) {
      e += x[i] * x[i];
      d += (x[i] - x[i - 1]) ** 2;
    }
    return e > 0 ? Math.sqrt(d / e) : 0;
  };
  const out = [];
  for (let k = 0; k < bars; k++) {
    let print = '';
    const bright = [];
    for (let s = 0; s < 16; s++) {
      const i = barStart(k) + Math.round(s * stepSeconds * sr);
      const before = energy(i - ms(15), i - ms(1));
      const after = energy(i + ms(1), i + ms(21));
      const hit = after > 1e-4 && after > 8 * before;
      print += hit ? 'x' : '.';
      if (hit) bright.push(brightness(i + ms(1), i + ms(21)));
    }
    out.push({ bar: k + 1, print, bright: bright.reduce((a, v) => a + v, 0) / Math.max(1, bright.length) });
  }
  return out;
}

export const soundOf = (bright) => (bright < 0.1 ? 'kick (dark)' : bright < 0.8 ? 'clap' : 'hi-hat (bright)');
