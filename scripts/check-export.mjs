// Step 8a check: the WAV export. The chain is rendered offline through the
// same sequencer, voices and master chain as live playback and encoded as a
// 16-bit stereo WAV, fetched through window.beatgrid.exportWav().
//
// Part 1 (capture mode, no AudioContext at all): the file's format, beat 1 on
// sample 0, the ring-out, what each bar sounds like, and swing timing.
// Part 2 (real audio): the chain recorded live and the export compared bar for bar.
// Saves shots/export-chain.wav and shots/export-live.wav.
import { writeFileSync } from 'node:fs';
import { describeBars, parseWav, soundOf } from './audio.mjs';
import { expectEqual, run, shotPath, wav16 } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

const BPM = 160;
const STEP = 60 / BPM / 4;
const BAR = 16 * STEP;
const PATTERNS = {
  A: { track: 0, steps: [0, 4, 8, 12] }, // kick on the beats
  B: { track: 2, steps: [0, 2, 4, 6, 8, 10, 12, 14] }, // clap on the 8ths
  C: { track: 3, steps: [...Array(16).keys()] }, // closed hat on every 16th
};
const fingerprint = (l) => [...Array(16)].map((_, s) => (PATTERNS[l].steps.includes(s) ? 'x' : '.')).join('');
const SOUND = { A: 'kick (dark)', B: 'clap', C: 'hi-hat (bright)' };

const click = (page, c) => page.mouse.click(c.x, c.y);
const clickPad = async (page, t, s) => click(page, await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [t, s]));
const clickKey = async (page, slot) => click(page, await page.evaluate((s) => window.beatgrid.patternButtonCenter(s), slot));
const clickChainKey = async (page, id) => click(page, await page.evaluate((id) => window.beatgrid.chainKeyCenter(id), id));

async function setUp(page) {
  for (const letter of ['A', 'B', 'C']) {
    await clickKey(page, letter);
    for (const s of PATTERNS[letter].steps) await clickPad(page, PATTERNS[letter].track, s);
  }
  await clickChainKey(page, 'chain');
  for (const l of 'AABC') await clickKey(page, l);
  await clickChainKey(page, 'chain');
  await clickKey(page, 'D');
  await page.evaluate((bpm) => window.beatgrid.setTempo(bpm), BPM);
}

async function exportFile(page, opts) {
  const r = await page.evaluate((o) => window.beatgrid.exportWav(o), opts);
  return { ...r, wav: parseWav(Buffer.from(r.base64, 'base64')), raw: Buffer.from(r.base64, 'base64') };
}

/** Sample index of the first sample louder than `level` from `from` on. */
function firstAbove(x, level, from = 0) {
  for (let i = from; i < x.length; i++) if (Math.abs(x[i]) > level) return i;
  return -1;
}

await run(async ({ open }) => {
  /* ---- Part 1: capture mode — the file itself ---- */
  const cap = await open({ query: '?capture=1' });
  await setUp(cap);
  const t0 = Date.now();
  const ex = await exportFile(cap);
  const renderMs = Date.now() - t0;
  writeFileSync(shotPath('export-chain.wav'), ex.raw);
  const w = ex.wav;
  console.log(`export: ${ex.bytes} bytes, ${w.frames} frames (${ex.seconds.toFixed(3)} s) in ${renderMs} ms, ${ex.hits} hits, ${ex.trimmedFrames} samples of limiter look-ahead trimmed -> shots/export-chain.wav`);
  expectEqual(await cap.evaluate(() => window.beatgrid.getStats().audio), 'none', 'capture mode: exported without any live AudioContext');
  expectEqual(
    { format: w.format, channels: w.channels, bits: w.bits, sampleRate: w.sampleRate, blockAlign: w.blockAlign, byteRate: w.byteRate },
    { format: 1, channels: 2, bits: 16, sampleRate: 44100, blockAlign: 4, byteRate: 44100 * 4 },
    'a 16-bit stereo PCM WAV at 44.1 kHz',
  );
  expectEqual([w.riffSize, w.dataBytes], [ex.bytes - 8, w.frames * 4], 'RIFF and data sizes match the file');
  expect(w.ch[0].every((v, i) => v === w.ch[1][i]), 'left and right are the same (the voices are mono)');
  expectEqual([ex.chain, ex.bars, ex.bpm, ex.hits], ['AABC', 4, BPM, 4 + 4 + 8 + 16], 'one pass of the chain: 4 bars, 32 hits');

  const x = w.ch[0];
  const sr = w.sampleRate;
  const barFrames = Math.round(4 * BAR * sr);
  expect(Math.abs(ex.barSeconds - BAR) < 1e-6, `bars are ${ex.barSeconds.toFixed(4)} s long, as at ${BPM} BPM`);
  const onset = firstAbove(x, 0.001);
  console.log(`first sound at sample ${onset} (${((onset / sr) * 1000).toFixed(3)} ms)`);
  expect(onset >= 0 && onset <= 2, 'beat 1 starts on sample 0 (the limiter look-ahead is trimmed)');
  const tail = w.frames - barFrames;
  let tailPeak = 0;
  for (let i = barFrames; i < w.frames; i++) tailPeak = Math.max(tailPeak, Math.abs(x[i]));
  console.log(`after the last bar: ${tail} samples; last sample ${x[w.frames - 1]}`);
  expect(tail === 0 && Math.abs(x[w.frames - 1]) <= 1 / 32767, 'exactly 4 bars: bar 4\'s closed hats have died away before it ends, so there is nothing to ring out');
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  expect(peak < 1, `no clipping (peak ${peak.toFixed(3)})`);

  const bars = describeBars(x, sr, (k) => Math.round(k * BAR * sr), 4, STEP);
  console.log('what each bar of the file sounds like:');
  for (const b of bars) console.log(`  bar ${b.bar}: hits ${b.print}  brightness ${b.bright.toFixed(2)}  ${soundOf(b.bright)}`);
  expectEqual(bars.map((b) => b.print), [...'AABC'].map(fingerprint), 'hits per bar: A A B C');
  expectEqual(bars.map((b) => soundOf(b.bright)), [...'AABC'].map((l) => SOUND[l]), 'sound per bar: kick, kick, clap, hi-hat');

  // Every kick in the file is the same sound, wherever it falls in the audio
  // engine's 128-sample render blocks (at 44.1 kHz / 160 BPM the steps start
  // at all sorts of positions inside a block).
  const kickAt = [0, 4, 8, 12, 16, 20, 24, 28].map((s) => Math.round(s * STEP * sr));
  const KN = Math.round(0.3 * sr);
  const kcorr = (a, b) => {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < KN; i++) {
      ab += x[a + i] * x[b + i];
      aa += x[a + i] ** 2;
      bb += x[b + i] ** 2;
    }
    return ab / Math.sqrt(aa * bb);
  };
  // Kick 1 included: the export lets the limiter settle before beat 1.
  const kc = kickAt.slice(1).map((k) => kcorr(kickAt[0], k));
  const kpeak = kickAt.map((k) => x.subarray(k, k + KN).reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  console.log(`kicks 2–8 vs kick 1: ${kc.map((c) => c.toFixed(4)).join(' ')} (block offsets ${kickAt.slice(1).map((k) => k % 128).join(' ')}); peaks ${kpeak.map((p) => p.toFixed(3)).join(' ')}`);
  expect(kc.every((c) => c > 0.999), 'every kick is the same sound wherever it lands in a render block');
  expect(Math.max(...kpeak) - Math.min(...kpeak) < 0.005, 'and the same level, the first one included (the limiter has settled before beat 1)');

  // Ring-out: a bar ending on an open hat (0.8 s) keeps ringing past the bar, to silence.
  await clickKey(cap, 'D');
  await clickPad(cap, 0, 0);
  await clickPad(cap, 4, 15);
  await cap.evaluate(() => window.beatgrid.pressClear());
  await clickKey(cap, 'D');
  const ro = await exportFile(cap);
  const rx = ro.wav.ch[0];
  const roBar = Math.round(BAR * sr);
  let roPeak = 0;
  for (let i = roBar; i < rx.length; i++) roPeak = Math.max(roPeak, Math.abs(rx[i]));
  const roMs = ((rx.length - roBar) / sr) * 1000;
  console.log(`open hat on step 16: rings ${roMs.toFixed(0)} ms past the bar (loudest ${roPeak.toFixed(3)}), last samples ${[...rx.slice(-3)].map((v) => Math.round(v * 32767)).join(' ')}`);
  expect(ro.bars === 1 && roMs > 500 && roMs < 1000 && roPeak > 0.01, 'the open hat rings out past the last bar (~0.7 s), not cut off');
  expect([...rx.slice(-20)].every((v) => Math.abs(v) <= 1 / 32767), 'and the file ends where it has died away to the last 16-bit step above silence');

  // Swing: one bar of 16th hats at 70% swing; every hit where the swing rule says.
  await cap.evaluate(() => window.beatgrid.pressClear());
  await clickKey(cap, 'C');
  await cap.evaluate(() => {
    window.beatgrid.setTempo(100);
    window.beatgrid.setSwing(70);
  });
  const sw = await exportFile(cap);
  const delays = await cap.evaluate(() => [...Array(16).keys()].map((s) => window.beatgrid.swingDelay(s, 70, 100)));
  const swStep = 60 / 100 / 4;
  const sx = sw.wav.ch[0];
  // Where each hat is: the lag that best lines it up with the first hat
  // (cross-correlation, so it doesn't depend on how fast a hit fades in).
  const expectedAt = delays.map((d, s) => (s * swStep + d) * sr);
  const L = Math.round(0.03 * sr);
  const template = sx.subarray(0, L);
  const found = expectedAt.map((e) => {
    let best = -Infinity;
    let at = 0;
    for (let lag = Math.round(e) - 40; lag <= Math.round(e) + 40; lag++) {
      if (lag < 0) continue;
      let c = 0;
      for (let i = 0; i < L; i++) c += template[i] * sx[lag + i];
      if (c > best) {
        best = c;
        at = lag;
      }
    }
    return at;
  });
  const errs = found.map((f, s) => +(f - expectedAt[s]).toFixed(2));
  console.log(`swing 70%: each hat vs the swing rule, in samples: ${errs.join(' ')}`);
  console.log(`  (odd steps land ${(delays[1] * 1000).toFixed(1)} ms late by the rule; in the file: ${(((found[1] - found[0]) / sr - swStep) * 1000).toFixed(1)} ms)`);
  expect(sw.bars === 1 && sw.chain === '', 'no chain: one bar of the pattern on the grid');
  expect(errs.every((e) => Math.abs(e) <= 1), 'every hat lands within 1 sample of where the swing rule puts it');

  /* ---- Part 2: real audio — live and exported, bar for bar ---- */
  const page = await open();
  await setUp(page);
  await click(page, await page.evaluate(() => window.beatgrid.buttonCenter('play')));
  await page.waitForFunction(() => window.beatgrid.getStats().audio === 'running', null, { polling: 5 });
  await page.evaluate(() => {
    window.__rec = window.beatgrid.recordOutput(7);
  });
  await page.waitForFunction(() => window.beatgrid.getScheduledSteps().length > 0, null, { polling: 5 });
  const first = (await page.evaluate(() => window.beatgrid.getScheduledSteps()))[0];
  await page.evaluate(async () => {
    await window.__rec;
  });
  const health = await page.evaluate(() => window.beatgrid.getStats());
  await page.keyboard.press('Space');
  const rec = await page.evaluate(() => window.__rec);
  expect(rec.gaps === 0 && health.skippedSteps === 0 && health.lateSteps === 0, 'live recording complete, scheduler kept up');
  // The export at the live sample rate, so the two can be compared sample for sample.
  const lx = await exportFile(page, { sampleRate: rec.sampleRate });
  const lsr = rec.sampleRate;
  const live = Float32Array.from(rec.samples);
  const file = lx.wav.ch[0];
  writeFileSync(shotPath('export-live.wav'), wav16(rec.samples, lsr));

  // Live sound comes out `trimmedFrames` after its scheduled time; the file starts there.
  const liveStart = Math.round((first.time - rec.startTime) * lsr) + lx.trimmedFrames;
  const liveOnset = firstAbove(live, 0.001, liveStart - 200) - Math.round((first.time - rec.startTime) * lsr);
  console.log(`live: first hit ${liveOnset} samples after its scheduled time; export trimmed ${lx.trimmedFrames} samples of look-ahead`);
  expect(Math.abs(liveOnset - lx.trimmedFrames) <= 2, 'the look-ahead the export trims is the delay heard live');

  const barN = Math.round(BAR * lsr);
  const seg = (arr, from) => arr.subarray(from, from + barN);
  const corr = (a, b) => {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < a.length; i++) {
      ab += a[i] * b[i];
      aa += a[i] * a[i];
      bb += b[i] * b[i];
    }
    return ab / Math.sqrt(aa * bb);
  };
  const rmsDb = (a) => 10 * Math.log10(a.reduce((s, v) => s + v * v, 0) / a.length);
  const envelope = (a) => {
    const n = Math.round(0.005 * lsr);
    return Float32Array.from({ length: Math.floor(a.length / n) }, (_, k) => Math.sqrt(a.subarray(k * n, (k + 1) * n).reduce((s, v) => s + v * v, 0) / n));
  };
  /** Energy below ~150 Hz and above ~5 kHz, with simple one-pole filters. */
  const bands = (a) => {
    const lpK = 1 - Math.exp((-2 * Math.PI * 150) / lsr);
    const hpK = Math.exp((-2 * Math.PI * 5000) / lsr);
    let lp = 0;
    let hpY = 0;
    let prev = 0;
    let lo = 0;
    let hi = 0;
    for (const v of a) {
      lp += lpK * (v - lp);
      hpY = hpK * (hpY + v - prev);
      prev = v;
      lo += lp * lp;
      hi += hpY * hpY;
    }
    return { lo: 10 * Math.log10(lo / a.length + 1e-20), hi: 10 * Math.log10(hi / a.length + 1e-20) };
  };
  console.log('live vs exported, bar for bar (48 kHz):');
  console.log('  bar  pattern  waveform corr  envelope corr  level live / file   low band diff  high band diff');
  const rows = [];
  for (let k = 0; k < 4; k++) {
    const a = seg(live, liveStart + k * barN);
    const b = seg(file, k * barN);
    const ba = bands(a);
    const bb = bands(b);
    const r = {
      pattern: 'AABC'[k],
      wave: corr(a, b),
      env: corr(envelope(a), envelope(b)),
      levelLive: rmsDb(a),
      levelFile: rmsDb(b),
      lo: ba.lo - bb.lo,
      hi: ba.hi - bb.hi,
    };
    rows.push(r);
    console.log(
      `  ${k + 1}    ${r.pattern}        ${r.wave.toFixed(5)}        ${r.env.toFixed(5)}        ${r.levelLive.toFixed(2)} / ${r.levelFile.toFixed(2)} dB     ${r.lo.toFixed(3)} dB       ${r.hi.toFixed(3)} dB`,
    );
  }
  const liveBars = describeBars(live, lsr, (k) => liveStart + k * barN, 4, STEP);
  const fileBars = describeBars(file, lsr, (k) => k * barN, 4, STEP);
  expectEqual(fileBars.map((b) => b.print), liveBars.map((b) => b.print), 'same hits in every bar, live and exported');
  expect(rows.every((r) => r.env > 0.999), 'loudness envelope matches in every bar (correlation > 0.999)');
  expect(rows.every((r) => Math.abs(r.levelLive - r.levelFile) < 0.1 && Math.abs(r.lo) < 0.1 && Math.abs(r.hi) < 0.1), 'level, lows and highs match in every bar (within 0.1 dB)');
  expect(rows.every((r) => r.wave > 0.999), 'the waveforms themselves match in every bar (correlation > 0.999)');
});
console.log('export check passed');
