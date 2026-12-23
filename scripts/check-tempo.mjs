// Step 5a check: the tempo knob, the BPM display, and the beat following the
// tempo without a hiccup. The knob is turned with real mouse drags.
import { expectEqual, run, shotPath } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

/** Drag the tempo knob vertically by `dy` screen pixels (negative = up). */
async function dragKnob(page, dy, { shift = false, steps = 10 } = {}) {
  const c = await page.evaluate(() => window.beatgrid.knobCenter('tempo'));
  await page.mouse.move(c.x, c.y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(c.x + 3, c.y + dy, { steps });
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}
const tempo = (page) => page.evaluate(() => window.beatgrid.getTempo());

await run(async ({ open }) => {
  /* ---- 1. Knob and display, by hand ---- */
  const page = await open();
  expectEqual(await tempo(page), 120, 'starts at 120 BPM');
  expectEqual(await page.evaluate(() => window.beatgrid.tempoRange), { min: 60, max: 200 }, 'range is 60–200');
  await page.screenshot({ path: shotPath('tempo-120.png') });

  await dragKnob(page, -40);
  expectEqual(await tempo(page), 140, 'dragging up 40 px adds 20 BPM');
  await dragKnob(page, -400);
  expectEqual(await tempo(page), 200, 'dragging far up stops at 200');
  await dragKnob(page, 1000);
  expectEqual(await tempo(page), 60, 'dragging far down stops at 60');
  await dragKnob(page, -40);
  await dragKnob(page, -16, { shift: true });
  expectEqual(await tempo(page), 82, 'Shift-drag is finer (16 px = 2 BPM)');

  const c = await page.evaluate(() => window.beatgrid.knobCenter('tempo'));
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(50);
  expectEqual(await tempo(page), 83, 'mouse wheel nudges one BPM per notch');
  await page.screenshot({ path: shotPath('tempo-83.png') });
  await page.mouse.dblclick(c.x, c.y);
  expectEqual(await tempo(page), 120, 'double-click resets to 120');
  expectEqual(await page.evaluate(() => [window.beatgrid.setTempo(97.4), window.beatgrid.setTempo(500)]), [97, 200], 'hook setTempo rounds and clamps');

  /* ---- 2. Exact timing across a tempo change (capture mode, virtual clock) ---- */
  const cap = await open({
    query: '?capture=1',
    init: () => {
      window.__vt = 1000;
      performance.now = () => window.__vt;
    },
  });
  await cap.evaluate(() => window.beatgrid.play());
  const at = (ms) => cap.evaluate((ms) => {
    window.__vt = 1000 + ms;
    return window.beatgrid.getPlayhead();
  }, ms);
  expectEqual(await at(440), 3, 'at 120 BPM: step 4 at 0.44 s');
  // Turn the knob with the mouse to 200 BPM while it plays (the page clock
  // stands still during the drag). Step 5 at 0.5 s is already inside the
  // 100 ms lookahead; step 6 is not, so it comes 75 ms after step 5, and so
  // does every step after it.
  await dragKnob(cap, -160);
  expectEqual(await tempo(cap), 200, 'knob turned to 200 while playing');
  const got = [];
  const want = [];
  for (let k = 0; k <= 14; k++) {
    got.push(await at(500 + 75 * k + 1));
    want.push((4 + k) % 16);
  }
  expectEqual(got, want, 'after the change every step is exactly 75 ms: no gap, no repeat, no skip');
  await cap.screenshot({ path: shotPath('tempo-capture-200.png') });

  /* ---- 3. Live audio: the beat follows the knob ---- */
  for (let s = 0; s < 16; s++) {
    const p = await page.evaluate((s) => window.beatgrid.padCenter(3, s), s);
    await page.mouse.click(p.x, p.y);
  }
  for (const s of [0, 4, 8, 12]) {
    const p = await page.evaluate((s) => window.beatgrid.padCenter(0, s), s);
    await page.mouse.click(p.x, p.y);
  }
  await page.evaluate(() => window.beatgrid.setTempo(100));
  const pb = await page.evaluate(() => window.beatgrid.buttonCenter('play'));
  await page.mouse.click(pb.x, pb.y);
  await page.waitForFunction(() => window.beatgrid.getPlayhead() >= 0);

  // Watch the light, timing each step change on the page clock.
  const watch = async (ms) => {
    const changes = [];
    let last = -2;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const [ph, t] = await page.evaluate(() => [window.beatgrid.getPlayhead(), performance.now()]);
      if (ph !== last) changes.push([ph, t]);
      last = ph;
      await page.waitForTimeout(8);
    }
    return changes;
  };
  // Steps per second between real step changes (the first sample is just
  // when watching began, not a step boundary, so it is left out).
  const rate = (ch) => (ch.length - 2) / ((ch[ch.length - 1][1] - ch[1][1]) / 1000);
  const slow = await watch(1500);
  // Turn the knob up while playing, in small moves like a hand would.
  const k = await page.evaluate(() => window.beatgrid.knobCenter('tempo'));
  await page.mouse.move(k.x, k.y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) {
    await page.mouse.move(k.x, k.y - i * 4);
    await page.waitForTimeout(25);
  }
  await page.mouse.up();
  expectEqual(await tempo(page), 140, 'knob turned to 140 while playing (live)');
  const fast = await watch(1500);
  await page.screenshot({ path: shotPath('tempo-live-140.png') });
  await page.keyboard.press('Space');

  const r1 = rate(slow);
  const r2 = rate(fast);
  console.log(`steps per second: ${r1.toFixed(2)} at 100 BPM (expect 6.67), ${r2.toFixed(2)} at 140 BPM (expect 9.33)`);
  expect(Math.abs(r1 - 100 / 15) < 0.4 && Math.abs(r2 - 140 / 15) < 0.5, 'the light runs at the knob’s tempo');
  const seq = [...slow, ...fast].map((c) => c[0]);
  const ok = seq.every((s, i) => i === 0 || s === (seq[i - 1] + 1) % 16 || s === (seq[i - 1] + 2) % 16 || i === slow.length);
  expect(ok, 'the light moves on step by step through the change');
});
console.log('tempo check passed');
