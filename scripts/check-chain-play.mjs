// Step 7b check: playback follows the chain. A chain of A A B C plays four
// bars in that order, then starts over, with the current cell lit and the grid
// showing the pattern being heard.
//
// Part 1 (capture mode): the lit cell and the grid, bar by bar, with screenshots.
// Part 2 (real audio): records ~6 bars of output and tells the bars apart by
// ear alone: where hits start in each bar, and how bright they are.
// Saves shots/chain-recording.wav.
import { writeFileSync } from 'node:fs';
import { expectEqual, run, shotPath, wav16 } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

const BPM = 160;
const STEP = 60 / BPM / 4;
const BAR = 16 * STEP;

// A: kick on the beats. B: clap on the 8ths. C: closed hat on every 16th.
const PATTERNS = {
  A: { track: 0, steps: [0, 4, 8, 12] },
  B: { track: 2, steps: [0, 2, 4, 6, 8, 10, 12, 14] },
  C: { track: 3, steps: [...Array(16).keys()] },
};
const strings = (letter) =>
  Array.from({ length: 6 }, (_, t) => (t === PATTERNS[letter].track ? [...Array(16)].map((_, s) => (PATTERNS[letter].steps.includes(s) ? 'x' : '.')).join('') : '................'));
const fingerprint = (letter) => [...Array(16)].map((_, s) => (PATTERNS[letter].steps.includes(s) ? 'x' : '.')).join('');

const click = (page, c) => page.mouse.click(c.x, c.y);
const clickPad = async (page, t, s) => click(page, await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [t, s]));
const clickKey = async (page, slot) => click(page, await page.evaluate((s) => window.beatgrid.patternButtonCenter(s), slot));
const clickChainKey = async (page, id) => click(page, await page.evaluate((id) => window.beatgrid.chainKeyCenter(id), id));

/** Draw A, B and C with the mouse, write the chain A A B C, leave D on the grid. */
async function setUp(page) {
  for (const letter of ['A', 'B', 'C']) {
    await clickKey(page, letter);
    for (const s of PATTERNS[letter].steps) await clickPad(page, PATTERNS[letter].track, s);
  }
  await clickChainKey(page, 'chain');
  for (const l of 'AABC') await clickKey(page, l);
  await clickChainKey(page, 'chain');
  await clickKey(page, 'D'); // Play must start from the chain's first cell, not from D
  await page.evaluate((bpm) => window.beatgrid.setTempo(bpm), BPM);
}

await run(async ({ open }) => {
  /* ---- Part 1: capture mode — lit cell and grid, bar by bar ---- */
  const cap = await open({ query: '?capture=1' });
  await setUp(cap);
  expectEqual(await cap.evaluate(() => window.beatgrid.getChain()), 'AABC', 'chain A A B C written with the mouse');
  expectEqual(await cap.evaluate(() => window.beatgrid.getChainPosition()), null, 'stopped: no cell lit');
  await click(cap, await cap.evaluate(() => window.beatgrid.buttonCenter('play')));
  const seen = [];
  for (let bar = 0; bar < 6; bar++) {
    // The middle of the next bar.
    await cap.waitForFunction(() => window.beatgrid.getPlayhead() === 8, null, { polling: 5, timeout: 4000 });
    const v = await cap.evaluate(() => ({
      cell: window.beatgrid.getChainPosition(),
      on: window.beatgrid.getSelectedPattern(),
      grid: window.beatgrid.getPatternStrings(),
      keys: window.beatgrid.getPatternKeys().filter((k) => k.selected).map((k) => k.name),
      cued: window.beatgrid.getCuedPattern(),
    }));
    seen.push(v);
    if (bar === 2 || bar === 3) await cap.screenshot({ path: shotPath(`chain-play-bar${bar + 1}.png`) });
    await cap.waitForFunction(() => window.beatgrid.getPlayhead() === 0, null, { polling: 5, timeout: 4000 });
  }
  const lastHeard = await cap.evaluate(() => window.beatgrid.getSelectedPattern()); // bar 7 (cell 3) has just begun
  await cap.keyboard.press('Space');
  expectEqual(seen.map((v) => `${v.cell + 1}${v.on}`), ['1A', '2A', '3B', '4C', '1A', '2A'], 'lit cell and pattern per bar: A A B C, then from the top');
  expect(seen.every((v) => JSON.stringify(v.grid) === JSON.stringify(strings(v.on))), 'the grid shows the pattern being heard in every bar');
  expect(seen.every((v) => v.keys.length === 1 && v.keys[0] === v.on && v.cued === null), 'its key is the one pushed in; nothing blinks as cued');
  expectEqual([lastHeard, await cap.evaluate(() => window.beatgrid.getSelectedPattern())], ['B', 'B'], 'after Stop the grid stays on the pattern last heard (bar 7: B)');

  // Pattern keys don't cue while the chain plays.
  await cap.keyboard.press('Space');
  await cap.waitForFunction(() => window.beatgrid.getPlayhead() === 4, null, { polling: 5 });
  await clickKey(cap, 'C');
  expectEqual(await cap.evaluate(() => window.beatgrid.getCuedPattern()), null, 'while the chain plays, a pattern key cues nothing');
  await cap.waitForFunction(() => window.beatgrid.getPlayhead() === 8 && window.beatgrid.getChainPosition() === 1, null, { polling: 5, timeout: 4000 });
  expectEqual(await cap.evaluate(() => window.beatgrid.getSelectedPattern()), 'A', 'the chain carries on (cell 2: A)');
  await cap.keyboard.press('Space');

  /* ---- Part 2: real audio — four bars that sound different, then again ---- */
  // No screenshots here: in headless Chrome they hold up the audio clock.
  const page = await open();
  await setUp(page);
  await click(page, await page.evaluate(() => window.beatgrid.buttonCenter('play')));
  await page.waitForFunction(() => window.beatgrid.getStats().audio === 'running', null, { polling: 5 });
  await page.evaluate(() => {
    window.__rec = window.beatgrid.recordOutput(10);
  });
  // The time of the very first step (cell 1, step 1): every bar line follows from it.
  await page.waitForFunction(() => window.beatgrid.getScheduledSteps().length > 0, null, { polling: 5 });
  const first = (await page.evaluate(() => window.beatgrid.getScheduledSteps()))[0];
  expectEqual([first.step, first.pattern, first.chainCell], [0, 'A', 0], 'Play starts on step 1 of chain cell 1 (A), not on D');
  await page.evaluate(async () => {
    await window.__rec;
  });
  const health = await page.evaluate(() => window.beatgrid.getStats());
  await page.keyboard.press('Space');
  const rec = await page.evaluate(() => window.__rec);
  writeFileSync(shotPath('chain-recording.wav'), wav16(rec.samples, rec.sampleRate));
  console.log(`recorded ${(rec.samples.length / rec.sampleRate).toFixed(1)} s at ${BPM} BPM -> shots/chain-recording.wav`);
  expect(rec.gaps === 0 && health.skippedSteps === 0 && health.lateSteps === 0, 'recording complete, scheduler kept up');

  const sr = rec.sampleRate;
  const x = rec.samples;
  const idx = (t) => Math.round((t - rec.startTime) * sr);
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
  // The output delay (the limiter's look-ahead), measured on the first hit.
  let delay = NaN;
  for (let i = Math.max(0, idx(first.time - 0.01)); i < idx(first.time + 0.04); i++) {
    if (Math.abs(x[i]) > 0.02) {
      delay = (i - idx(first.time)) / sr;
      break;
    }
  }
  expect(delay >= 0 && delay < 0.01, `first hit heard ${(delay * 1000).toFixed(2)} ms after its scheduled time (the limiter's look-ahead)`);

  // Per bar: on which steps a hit starts (energy jumps), and how bright the hits are.
  const ms = (m) => Math.round((m / 1000) * sr);
  const bars = [];
  for (let k = 0; ; k++) {
    const barStart = first.time + k * BAR + delay;
    if (idx(barStart + BAR) >= x.length) break;
    let print = '';
    const bright = [];
    for (let s = 0; s < 16; s++) {
      const i = idx(barStart + s * STEP);
      const before = energy(i - ms(15), i - ms(1));
      const after = energy(i + ms(1), i + ms(21));
      const hit = after > 1e-4 && after > 8 * before;
      print += hit ? 'x' : '.';
      if (hit) bright.push(brightness(i + ms(1), i + ms(21)));
    }
    const b = bright.reduce((a, v) => a + v, 0) / Math.max(1, bright.length);
    bars.push({ bar: k + 1, print, bright: b });
  }
  const sound = (b) => (b < 0.1 ? 'kick (dark)' : b < 0.8 ? 'clap' : 'hi-hat (bright)');
  console.log('what each bar sounds like (from the recording only):');
  for (const b of bars) console.log(`  bar ${b.bar}: hits ${b.print}  brightness ${b.bright.toFixed(2)}  ${sound(b.bright)}`);

  expect(bars.length >= 6, `${bars.length} whole bars in the recording`);
  const expected = bars.map((_, k) => 'AABC'[k % 4]);
  expectEqual(bars.map((b) => b.print), expected.map(fingerprint), 'hits per bar follow A A B C A A: quarters, quarters, 8ths, 16ths, then from the top');
  const kinds = bars.map((b) => sound(b.bright));
  expectEqual(kinds, expected.map((l) => ({ A: 'kick (dark)', B: 'clap', C: 'hi-hat (bright)' })[l]), 'and the sound of each bar: kick, kick, clap, hi-hat, kick, kick');
  expect(bars[2].print !== bars[0].print && bars[3].print !== bars[2].print && bars[3].print !== bars[0].print, 'A, B and C bars all sound different');
  expect(bars[4].print === bars[0].print && Math.abs(bars[4].bright - bars[0].bright) < 0.02, 'bar 5 sounds like bar 1: the chain started over');
});
console.log('chain play check passed');
