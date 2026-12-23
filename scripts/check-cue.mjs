// Step 6b check: while playing, a pattern key cues that pattern for the next
// bar line. The cued key blinks in time until then, the grid changes when the
// running light reaches step 1, and the new pattern is heard exactly on the one.
//
// Part 1 (capture mode): the cue, the blink and the grid, with screenshots.
// Part 2 (real audio): records what goes to the speakers across the bar line
// and finds where the new pattern starts. Saves it as shots/cue-recording.wav.
import { writeFileSync } from 'node:fs';
import { expectEqual, run, shotPath } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

// A: kick on the quarters. B: clap on every 8th, including the one.
const A = ['x...x...x...x...', '................', '................', '................', '................', '................'];
const B = ['................', '................', 'x.x.x.x.x.x.x.x.', '................', '................', '................'];

async function click(page, center) {
  await page.mouse.click(center.x, center.y);
}
const clickPad = async (page, t, s) => click(page, await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [t, s]));
const clickKey = async (page, slot) => click(page, await page.evaluate((s) => window.beatgrid.patternButtonCenter(s), slot));
const bg = (page, fn, arg) => page.evaluate(fn, arg);

/** Draw A and B with the mouse, leave A on the grid. */
async function drawAandB(page) {
  for (const s of [0, 4, 8, 12]) await clickPad(page, 0, s);
  await clickKey(page, 'B');
  for (let s = 0; s < 16; s += 2) await clickPad(page, 2, s);
  await clickKey(page, 'A');
}

/** Poll the page until fn(arg) is true. */
async function until(page, fn, arg, label, timeout = 5000) {
  try {
    await page.waitForFunction(fn, arg, { polling: 5, timeout });
  } catch {
    throw new Error(`timed out waiting: ${label}`);
  }
}

const keyB = (page) => bg(page, () => window.beatgrid.getPatternKeys()[1]);

function wav16(samples, sampleRate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return buf;
}

await run(async ({ open }) => {
  /* ---- Part 1: capture mode — the cue, the blink, the grid ---- */
  const cap = await open({ query: '?capture=1' });
  await drawAandB(cap);
  expectEqual(await bg(cap, () => window.beatgrid.getBankStrings()), { A, B, C: Array(6).fill('................'), D: Array(6).fill('................') }, 'A = kicks, B = claps, drawn with the mouse');

  await click(cap, await bg(cap, () => window.beatgrid.buttonCenter('play')));
  await until(cap, () => { const p = window.beatgrid.getPlayhead(); return p >= 4 && p <= 7; }, null, 'playhead in beat 2');
  await cap.keyboard.press('Digit2');
  expectEqual(await bg(cap, () => window.beatgrid.getCuedPattern()), 'B', 'key 2 while playing cues B');
  expectEqual(await bg(cap, () => window.beatgrid.getSelectedPattern()), 'A', 'A still on the grid (and playing)');
  expectEqual(await bg(cap, () => window.beatgrid.getPatternStrings()), A, 'grid still shows A');

  // The blink: lit on the first half of each beat, dark on the second.
  await until(cap, () => window.beatgrid.getPlayhead() % 4 < 2, null, 'first half of a beat');
  expectEqual(await keyB(cap), { name: 'B', selected: false, cued: true, led: true }, 'cued B: LED on (first half of the beat)');
  await cap.screenshot({ path: shotPath('cue-blink-on.png') });
  await until(cap, () => window.beatgrid.getPlayhead() % 4 >= 2, null, 'second half of a beat');
  expectEqual(await keyB(cap), { name: 'B', selected: false, cued: true, led: false }, 'cued B: LED off (second half of the beat)');
  await cap.screenshot({ path: shotPath('cue-blink-off.png') });
  expect((await bg(cap, () => window.beatgrid.getPlayhead())) > 0, 'still in the same bar: nothing switched mid-bar');

  // The bar line: the grid changes as the running light reaches step 1.
  await until(cap, () => window.beatgrid.getSelectedPattern() === 'B', null, 'B on the grid', 3000);
  const ph = await bg(cap, () => window.beatgrid.getPlayhead());
  expect(ph === 0, `grid switched to B exactly as the light reached step 1 (light on step ${ph + 1})`);
  expectEqual(await bg(cap, () => window.beatgrid.getPatternStrings()), B, 'grid shows B');
  expectEqual(await keyB(cap), { name: 'B', selected: true, cued: false, led: true }, 'B key now pushed in, LED steady');
  expectEqual(await bg(cap, () => window.beatgrid.getCuedPattern()), null, 'nothing cued any more');
  await cap.waitForTimeout(150);
  await cap.screenshot({ path: shotPath('cue-b-playing.png') });

  // Changing your mind: cue A, then press B (playing) to cancel.
  await until(cap, () => { const p = window.beatgrid.getPlayhead(); return p >= 4 && p <= 9; }, null, 'mid-bar');
  await cap.keyboard.press('Digit1');
  expectEqual(await bg(cap, () => window.beatgrid.getCuedPattern()), 'A', 'key 1 cues A');
  await cap.keyboard.press('Digit2');
  expectEqual(await bg(cap, () => window.beatgrid.getCuedPattern()), null, 'pressing the playing B cancels the cue');
  await until(cap, () => window.beatgrid.getPlayhead() === 1, null, 'next bar');
  expectEqual(await bg(cap, () => window.beatgrid.getSelectedPattern()), 'B', 'B carries on into the next bar');

  // Stop: the grid stays on B, and Play starts from B.
  await cap.keyboard.press('Space');
  expectEqual(await bg(cap, () => window.beatgrid.getSelectedPattern()), 'B', 'after Stop the grid stays on B');
  await cap.keyboard.press('Space');
  await cap.waitForTimeout(50);
  expectEqual(await bg(cap, () => window.beatgrid.getScheduledSteps()[0].pattern), 'B', 'Play again starts on B');
  await cap.keyboard.press('Space');

  /* ---- Part 2: real audio — hear B come in on the one ---- */
  // No screenshots here: in headless Chrome they hold up the audio clock.
  const page = await open();
  await drawAandB(page);
  await click(page, await bg(page, () => window.beatgrid.buttonCenter('play')));
  await until(page, () => window.beatgrid.getStats().audio === 'running', null, 'audio running');
  // Record from now until well past the second bar line.
  await page.evaluate(() => {
    window.__rec = window.beatgrid.recordOutput(5.6);
  });
  // Press B in the middle of bar 2.
  await until(
    page,
    () => {
      const s = window.beatgrid.getScheduledSteps();
      const p = window.beatgrid.getPlayhead();
      return s.length > 20 && p >= 4 && p <= 8;
    },
    null,
    'mid bar 2',
  );
  await clickKey(page, 'B');
  expectEqual(await bg(page, () => window.beatgrid.getCuedPattern()), 'B', 'clicking B while playing cues it');
  // Wait for the recording to finish, read the schedule, stop, and only then
  // copy the samples out: copying ~220k numbers out of the page blocks it
  // long enough to make a step late if the beat were still playing.
  await page.evaluate(async () => {
    await window.__rec;
  });
  const sched = await bg(page, () => window.beatgrid.getScheduledSteps());
  const health = await bg(page, () => window.beatgrid.getStats());
  await page.keyboard.press('Space');
  const rec = await page.evaluate(() => window.__rec);

  writeFileSync(shotPath('cue-recording.wav'), wav16(rec.samples, rec.sampleRate));
  console.log(`recorded ${(rec.samples.length / rec.sampleRate).toFixed(2)} s at ${rec.sampleRate} Hz from audio time ${rec.startTime.toFixed(3)} s -> shots/cue-recording.wav`);
  if (rec.stale) console.log(`  (Chrome reported a stale frame number for ${rec.stale} block(s); the recorder counts frames itself, so placement is unaffected)`);
  expect(rec.gaps === 0, 'recording has no gaps: every audio block is in it, on its own frame');
  console.log(`scheduler: ${health.skippedSteps} skipped, ${health.lateSteps} late, longest tick gap ${(health.maxTickGap * 1000).toFixed(0)} ms audio clock / ${(health.maxTickGapPage * 1000).toFixed(0)} ms page clock`);
  expect(health.skippedSteps === 0 && health.lateSteps === 0, 'scheduler kept up: nothing skipped or late');

  // What was scheduled: B starts on step 1, exactly one bar after the bar before.
  const firstB = sched.findIndex((s) => s.pattern === 'B');
  expect(firstB > 0, 'B was scheduled after A');
  const T = sched[firstB].time;
  const prevOne = sched.slice(0, firstB).filter((s) => s.step === 0).at(-1);
  expect(sched[firstB].step === 0, 'the first B step is step 1');
  expect(sched.slice(0, firstB).every((s) => s.pattern === 'A') && sched.slice(firstB).every((s) => s.pattern === 'B'), 'all A before the bar line, all B after');
  expect(prevOne && Math.abs(T - prevOne.time - 2.0) < 1e-9, 'bar line lands exactly 2.000 s (16 steps at 120 BPM) after the previous one');
  expect(sched.every((s) => s.tracks.every((t) => t === (s.pattern === 'A' ? 0 : 2))), 'A steps sounded kicks only, B steps claps only');

  // What was heard. Per 8th note: loudness, and brightness (how much of the
  // sound is high frequency: a clap is bright, the kick is dark).
  const sr = rec.sampleRate;
  const x = rec.samples;
  const idx = (t) => Math.round((t - rec.startTime) * sr);
  const measure = (t) => {
    const i0 = idx(t);
    const n = Math.round(0.025 * sr);
    let e = 0;
    let d = 0;
    for (let i = i0; i < i0 + n; i++) {
      e += x[i] * x[i];
      d += (x[i] - x[i - 1]) ** 2;
    }
    const rms = Math.sqrt(e / n);
    return { rms, bright: rms > 1e-6 ? Math.sqrt(d / n) / rms : 0 };
  };
  const heard = sched
    .filter((s) => s.step % 2 === 0 && idx(s.time) > 1 && idx(s.time + 0.03) < x.length)
    .map((s) => ({ ...s, ...measure(s.time) }));
  console.log('8th notes around the bar line (time from the bar line, pattern, step, loudness, brightness):');
  for (const h of heard.filter((h) => Math.abs(h.time - T) < 0.8)) {
    const sound = h.rms < 0.02 ? 'quiet' : h.bright > 0.08 ? 'CLAP' : 'kick';
    console.log(`  ${((h.time - T) * 1000).toFixed(0).padStart(5)} ms  ${h.pattern}  step ${String(h.step + 1).padStart(2)}  rms ${h.rms.toFixed(3)}  bright ${h.bright.toFixed(3)}  ${sound}`);
  }
  const before = heard.filter((h) => h.time < T);
  const after = heard.filter((h) => h.time >= T);
  expect(before.length >= 6 && after.length >= 6, `measured ${before.length} 8ths before and ${after.length} after the bar line`);
  expect(before.filter((h) => h.step % 4 === 0).every((h) => h.rms > 0.05 && h.bright < 0.05), 'before the bar line: kicks on the beats, dark');
  expect(before.filter((h) => h.step % 4 === 2).every((h) => h.bright < 0.08 || h.rms < 0.02), 'before the bar line: no clap on the off-beats');
  expect(after.every((h) => h.rms > 0.05 && h.bright > 0.08), 'from the bar line: a clap on every 8th');

  // Exactly where sounds start in the recording, compared with when they were
  // scheduled. The master limiter (Chrome's DynamicsCompressorNode) has a fixed
  // ~6 ms look-ahead, so everything is heard that much after its scheduled time:
  // the first clap must come with the same delay as A's kicks, i.e. on the one.
  const onsetAfter = (t) => {
    for (let i = idx(t - 0.04); i < idx(t + 0.04); i++) if (Math.abs(x[i]) > 0.02) return (i - idx(t)) / sr;
    return NaN;
  };
  const lastKick = before.filter((h) => h.step === 12).at(-1);
  const kickDelay = onsetAfter(lastKick.time);
  const clapDelay = onsetAfter(T);
  let pre = 0;
  for (let i = idx(T - 0.04); i < idx(T - 0.002); i++) pre = Math.max(pre, Math.abs(x[i]));
  console.log(`heard after its scheduled time: A's kick on step 13 ${(kickDelay * 1000).toFixed(2)} ms, B's first clap ${(clapDelay * 1000).toFixed(2)} ms (the limiter's look-ahead)`);
  console.log(`loudest sample in the 40 ms before the bar line: ${pre.toFixed(4)}`);
  expect(pre < 0.02, 'silence just before the bar line (A did not spill over)');
  expect(kickDelay >= 0 && kickDelay < 0.01, 'output delay is small and steady (under 10 ms)');
  expect(Math.abs(clapDelay - kickDelay) < 0.001, 'B comes in on the one: first clap lands with the same delay as the kicks, within 1 ms');
});
console.log('cue check passed');
