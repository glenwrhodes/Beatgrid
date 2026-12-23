// Step 3 check: the kick synth, Play/Stop, the running light, and capture mode.
import { expectEqual, run, shotPath } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

const click = async (page, x, y) => page.mouse.click(x, y);
const clickPad = async (page, t, s) => {
  const p = await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [t, s]);
  await click(page, p.x, p.y);
};
const clickButton = async (page, id) => {
  const p = await page.evaluate((id) => window.beatgrid.buttonCenter(id), id);
  await click(page, p.x, p.y);
};

await run(async ({ open }) => {
  /* ---- 1. The kick, rendered offline with the real voice code ---- */
  const page = await open();
  const k = await page.evaluate(async () => {
    const { kick } = await import('/src/audio/voices.ts');
    const sr = 44100;
    const ctx = new OfflineAudioContext(1, sr, sr);
    kick(ctx, ctx.destination, 0.01);
    const d = (await ctx.startRendering()).getChannelData(0);
    const slice = (a, b) => d.subarray(Math.floor(a * sr), Math.floor(b * sr));
    const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    // Pitch from zero crossings.
    const hz = (x) => {
      let n = 0;
      for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) n++;
      return n / 2 / (x.length / sr);
    };
    return {
      peak: peak(d),
      silentBefore: peak(slice(0, 0.009)),
      early: hz(slice(0.012, 0.04)),
      late: hz(slice(0.15, 0.4)),
      tail: peak(slice(0.56, 0.9)),
    };
  });
  console.log('kick:', JSON.stringify(k, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
  expect(k.silentBefore === 0, 'kick is silent before its start time');
  expect(k.peak > 0.5 && k.peak <= 1, 'kick is loud and does not clip');
  expect(k.early > 80 && k.late > 35 && k.late < 65, 'kick pitch drops from a thump to a low boom');
  expect(k.tail < 0.001, 'kick has died away by 0.56 s');

  /* ---- 2. Real playback: click pads, press Play, watch the light ---- */
  for (const s of [0, 4, 8, 12]) await clickPad(page, 0, s);
  await clickPad(page, 3, 2); // a hat: flashes, but stays silent until step 4
  await clickButton(page, 'play');
  await page.waitForFunction(() => window.beatgrid.getPlayhead() >= 0, null, { timeout: 3000 });
  expectEqual((await page.evaluate(() => window.beatgrid.getStats())).audio, 'running', 'audio context runs after the Play click');

  const seen = [];
  let peak = 0;
  for (let i = 0; i < 120; i++) {
    const r = await page.evaluate(() => [window.beatgrid.getPlayhead(), window.beatgrid.getOutputPeak()]);
    if (seen[seen.length - 1] !== r[0]) seen.push(r[0]);
    peak = Math.max(peak, r[1]);
    await page.waitForTimeout(20);
  }
  await page.screenshot({ path: shotPath('play-running.png') });
  console.log('light visited:', seen.join(' '));
  const ordered = seen.every((s, i) => i === 0 || s === (seen[i - 1] + 1) % 16 || s === (seen[i - 1] + 2) % 16);
  expect(seen.length >= 12 && ordered, 'running light moves step by step across the grid');
  expect(peak > 0.2, `sound reaches the output (peak ${peak.toFixed(2)})`);
  const stats = await page.evaluate(() => window.beatgrid.getStats());
  expect(stats.triggers[0] >= 4, `kick fired on its pads (${stats.triggers[0]} kicks)`);

  await page.keyboard.press('Space');
  expectEqual(await page.evaluate(() => [window.beatgrid.isPlaying(), window.beatgrid.getPlayhead()]), [false, -1], 'space bar stops; light goes off');
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.beatgrid.isPlaying()), 'space bar starts again');
  await clickButton(page, 'stop');
  expect(!(await page.evaluate(() => window.beatgrid.isPlaying())), 'Stop button stops');
  await page.waitForTimeout(400);
  await page.screenshot({ path: shotPath('play-stopped.png') });

  /* ---- 3. Capture mode with a recorder-style virtual clock ---- */
  const cap = await open({
    query: '?capture=1',
    init: () => {
      window.__vt = 5000; // ms
      performance.now = () => window.__vt;
      window.__audioContexts = 0;
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor(...a) {
          super(...a);
          window.__audioContexts++;
        }
      };
    },
  });
  expectEqual(await cap.evaluate(() => window.beatgrid.mode), 'capture', 'capture=1 selects capture mode');
  for (const s of [0, 4, 8, 12]) await clickPad(cap, 0, s);
  await cap.evaluate(() => window.beatgrid.play()); // no user gesture needed
  const at = async (ms) => cap.evaluate((ms) => {
    window.__vt = 5000 + ms;
    return window.beatgrid.getPlayhead();
  }, ms);
  const steps = [];
  for (const ms of [0, 60, 125, 250, 499, 500, 1990, 2000, 2130]) steps.push(await at(ms));
  expectEqual(steps, [0, 0, 1, 2, 3, 4, 15, 0, 1], 'light follows the page clock exactly (120 BPM)');
  await at(2130);
  await cap.waitForTimeout(300);
  expectEqual(await cap.evaluate(() => window.beatgrid.getPlayhead()), 1, 'frozen page clock freezes the light');
  // A frame 20 ms after a kick, for the flash screenshot.
  await at(2000 + 500 + 20);
  await cap.waitForTimeout(100);
  await cap.screenshot({ path: shotPath('capture-flash.png') });
  const capStats = await cap.evaluate(() => [window.__audioContexts, window.beatgrid.getStats().audio]);
  expectEqual(capStats, [0, 'none'], 'capture mode never creates an AudioContext');
});
console.log('play check passed');
