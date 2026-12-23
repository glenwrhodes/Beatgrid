// Debug view check: D toggles it, the timing strip's off-beat ticks slide right
// as the swing knob turns (by mouse), measured times while playing, the
// waveform pictures are drawn, and it works in capture mode.
import { expectEqual, run, shotPath } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

async function dragKnob(page, id, dy) {
  const c = await page.evaluate((id) => window.beatgrid.knobCenter(id), id);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 2, c.y + dy, { steps: 8 });
  await page.mouse.up();
}
const ticks = (page) => page.evaluate(() => window.beatgrid.getTimingTicks());
/** How far each tick sits right of its grid line, in screen pixels. */
const shifts = (t) => t.ticks.map((k) => +(k.x - k.gridX).toFixed(1));

/** Count bright orange pixels inside each track's waveform box, read back from the canvas. */
async function wavePixels(page) {
  return page.evaluate(async () => {
    const { waveRect, PANEL_W } = await import('/src/ui/layout.ts');
    const c = document.getElementById('panel');
    const g = c.getContext('2d');
    const k = c.width / PANEL_W;
    return [0, 1, 2, 3, 4, 5].map((t) => {
      const r = waveRect(t);
      const img = g.getImageData(Math.round(r.x * k), Math.round(r.y * k), Math.round(r.w * k), Math.round(r.h * k)).data;
      let n = 0;
      for (let i = 0; i < img.length; i += 4) if (img[i] > 180 && img[i + 1] > 70 && img[i + 1] < 170 && img[i + 2] < 90) n++;
      return n;
    });
  });
}

await run(async ({ open }) => {
  /* ---- 1. Toggle with D; ticks follow the swing knob ---- */
  const page = await open();
  expectEqual(await page.evaluate(() => window.beatgrid.getDebug()), false, 'debug view starts off');
  await page.keyboard.press('d');
  expectEqual(await page.evaluate(() => window.beatgrid.getDebug()), true, 'D turns it on');
  await page.waitForFunction(() => window.beatgrid.waveformsReady(), null, { timeout: 5000 });
  await page.waitForTimeout(50);

  const straight = await ticks(page);
  expectEqual(straight.source, 'predicted', 'stopped: ticks show the swing rule’s prediction');
  expect(shifts(straight).every((s) => Math.abs(s) < 0.01), 'at 50% every tick sits on its grid line');
  await page.screenshot({ path: shotPath('debug-straight.png') });

  const byKnob = [];
  for (const dy of [-40, -40, -20]) {
    await dragKnob(page, 'swing', dy);
    const t = await ticks(page);
    byKnob.push({ swing: await page.evaluate(() => window.beatgrid.getSwing()), odd: shifts(t)[1], even: shifts(t)[2], ms: +t.ticks[1].offsetMs.toFixed(1) });
  }
  console.log('turning the knob:', JSON.stringify(byKnob));
  expectEqual(byKnob.map((b) => b.swing), [60, 70, 75], 'knob turned to 60, 70, 75% with the mouse');
  expect(byKnob[0].odd > 0 && byKnob[1].odd > byKnob[0].odd && byKnob[2].odd > byKnob[1].odd, 'off-beat ticks slide further right as the knob turns up');
  expect(byKnob.every((b) => Math.abs(b.even) < 0.01), 'on-beat ticks stay on the grid');
  expectEqual(byKnob.map((b) => b.ms), [25, 50, 62.5], 'offsets read 25, 50, 62.5 ms at 120 BPM');
  // At 75% the off-beat tick is exactly halfway to the next pad column.
  const t75 = (await ticks(page)).ticks;
  expect(Math.abs(t75[1].x - (t75[1].gridX + t75[2].gridX) / 2) < 0.5, 'at 75% each off-beat tick sits halfway to the next step');
  await page.screenshot({ path: shotPath('debug-swing-75.png') });

  /* ---- 2. Waveforms drawn beside each row ---- */
  const px = await wavePixels(page);
  console.log('orange waveform pixels per row:', px.join(' '));
  expect(px.every((n) => n > 40), 'every row has its waveform drawn');

  /* ---- 3. Playing: ticks come from the scheduler's real times ---- */
  for (let s = 0; s < 16; s++) {
    const p = await page.evaluate((s) => window.beatgrid.padCenter(3, s), s);
    await page.mouse.click(p.x, p.y);
  }
  const pb = await page.evaluate(() => window.beatgrid.buttonCenter('play'));
  await page.mouse.click(pb.x, pb.y);
  await page.waitForTimeout(2300);
  const live = await ticks(page);
  expectEqual(live.source, 'scheduled', 'playing: ticks are measured from scheduled times');
  const odd = live.ticks.filter((k) => k.step % 2 === 1).map((k) => k.offsetMs);
  const even = live.ticks.filter((k) => k.step % 2 === 0).map((k) => k.offsetMs);
  expect(odd.every((v) => Math.abs(v - 62.5) < 0.01) && even.every((v) => Math.abs(v) < 0.01), 'measured: off-beats 62.5 ms late, on-beats on time');
  await page.screenshot({ path: shotPath('debug-playing.png') });
  const health = await page.evaluate(() => window.beatgrid.getStats());
  await page.keyboard.press('Space');
  expect(health.skippedSteps === 0, 'scheduler kept up with the debug view drawing');

  await page.keyboard.press('d');
  expectEqual(await page.evaluate(() => window.beatgrid.getDebug()), false, 'D turns it off again');
  await page.waitForTimeout(400);
  await page.screenshot({ path: shotPath('debug-off.png') });

  /* ---- 4. ?debug=1 and capture mode together ---- */
  const cap = await open({
    query: '?capture=1&debug=1',
    init: () => {
      window.__vt = 2000;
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
  expectEqual(await cap.evaluate(() => window.beatgrid.getDebug()), true, '?debug=1 starts with the debug view on');
  await cap.waitForFunction(() => window.beatgrid.waveformsReady(), null, { timeout: 5000 });
  await dragKnob(cap, 'swing', -64); // 66%
  for (const s of [0, 4, 8, 12]) {
    const p = await cap.evaluate((s) => window.beatgrid.padCenter(0, s), s);
    await cap.mouse.click(p.x, p.y);
  }
  for (let s = 0; s < 16; s++) {
    const p = await cap.evaluate((s) => window.beatgrid.padCenter(3, s), s);
    await cap.mouse.click(p.x, p.y);
  }
  await cap.evaluate(() => window.beatgrid.play());
  // Step the page clock the way a frame-by-frame recorder does: 20 ms frames.
  await cap.evaluate(() => {
    for (let ms = 20; ms <= 2270; ms += 20) {
      window.__vt = 2000 + ms;
      window.beatgrid.getPlayhead();
    }
  });
  await cap.waitForTimeout(150);
  await cap.screenshot({ path: shotPath('debug-capture.png') });
  const capTicks = await ticks(cap);
  expectEqual(capTicks.source, 'scheduled', 'capture mode: ticks measured on the page clock');
  expect(Math.abs(capTicks.ticks[1].offsetMs - 40) < 0.01, 'capture mode at 66%: off-beats 40 ms late');
  expectEqual(await cap.evaluate(() => window.__audioContexts), 0, 'waveform rendering creates no AudioContext in capture mode');
});
console.log('debug check passed');
