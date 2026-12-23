// Step 5b check: the swing knob, exact swung step times, and the live beat
// going from straight to shuffled as the knob turns. Knobs are turned with
// real mouse drags.
import { expectEqual, run, shotPath } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

async function dragKnob(page, id, dy, { shift = false, hold = false } = {}) {
  const c = await page.evaluate((id) => window.beatgrid.knobCenter(id), id);
  await page.mouse.move(c.x, c.y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(c.x + 2, c.y + dy, { steps: 10 });
  if (!hold) await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}
const swing = (page) => page.evaluate(() => window.beatgrid.getSwing());
const display = (page) => page.evaluate(() => {
  const d = window.beatgrid.getDisplay();
  return { shows: d.shows, value: d.value };
});

/** Share of each step pair taken by its first step, from scheduled step times. */
function pairShares(steps) {
  const out = [];
  for (let i = 0; i + 2 < steps.length; i++) {
    const [a, b, c] = steps.slice(i, i + 3);
    if (a.step % 2 === 0 && b.step === a.step + 1 && c.step === (a.step + 2) % 16) out.push((b.time - a.time) / (c.time - a.time));
  }
  return out;
}

await run(async ({ open }) => {
  /* ---- 1. The knob and the display ---- */
  const page = await open();
  expectEqual(await swing(page), 50, 'starts straight (50%)');
  expectEqual(await page.evaluate(() => window.beatgrid.swingRange), { min: 50, max: 75 }, 'range is 50–75%');
  expectEqual(await display(page), { shows: 'tempo', value: 120 }, 'display shows the tempo');

  await dragKnob(page, 'swing', -40, { hold: true });
  expectEqual(await swing(page), 60, 'dragging up 40 px adds 10%');
  expectEqual(await display(page), { shows: 'swing', value: 60 }, 'display shows the swing while turning it');
  await page.screenshot({ path: shotPath('swing-turning.png') });
  await page.mouse.up();
  await dragKnob(page, 'swing', -400);
  expectEqual(await swing(page), 75, 'dragging far up stops at 75%');
  await dragKnob(page, 'swing', 400);
  expectEqual(await swing(page), 50, 'dragging far down stops at 50%');
  await dragKnob(page, 'swing', -24, { shift: true });
  expectEqual(await swing(page), 52, 'Shift-drag is finer (12 px per %)');
  const c = await page.evaluate(() => window.beatgrid.knobCenter('swing'));
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(50);
  expectEqual(await swing(page), 53, 'mouse wheel nudges 1% per notch');
  expectEqual(await page.evaluate(() => window.beatgrid.getTempo()), 120, 'turning swing leaves the tempo alone');
  await page.waitForTimeout(1400);
  expectEqual(await display(page), { shows: 'tempo', value: 120 }, 'display goes back to the tempo after a moment');
  await page.mouse.dblclick(c.x, c.y);
  expectEqual(await swing(page), 50, 'double-click resets to straight');

  /* ---- 2. Exact swung times (capture mode, virtual clock) ---- */
  const cap = await open({
    query: '?capture=1',
    init: () => {
      window.__vt = 1000;
      performance.now = () => window.__vt;
    },
  });
  await dragKnob(cap, 'swing', -100);
  expectEqual(await swing(cap), 75, 'capture page: knob turned to 75%');
  await cap.evaluate(() => window.beatgrid.play());
  const at = (ms) => cap.evaluate((ms) => {
    window.__vt = 1000 + ms;
    return window.beatgrid.getPlayhead();
  }, ms);
  // 120 BPM: steps are 125 ms; at 75% every second one starts 62.5 ms late.
  const probe = [[180, 0], [190, 1], [249, 1], [251, 2], [436, 2], [438, 3], [501, 4], [686, 4], [688, 5]];
  const got = [];
  for (const [ms] of probe) got.push(await at(ms));
  expectEqual(got, probe.map((p) => p[1]), 'at 75% step 2 starts at 187.5 ms, step 4 at 437.5 ms, the beats stay on the grid');

  // Turn it down to 62% mid-bar (the clock only ever moves forward): at 760 ms
  // step 8 (grid 875 ms) is not yet inside the 100 ms lookahead.
  await at(760);
  await dragKnob(cap, 'swing', 52);
  expectEqual(await swing(cap), 62, 'swing turned to 62% while playing');
  const later = [];
  for (const ms of [903, 906, 999, 1001, 1153, 1156]) later.push(await at(ms));
  // Delay at 62% = 0.24 × 125 ms = 30 ms: step 8 at 905, step 9 at 1000, step 10 at 1155.
  expectEqual(later, [6, 7, 7, 8, 8, 9], 'the new swing applies from the next unscheduled step');
  // Screenshot mid-turn on a swung step: display reads SWING 70 while the knob is held.
  await at(1240);
  await dragKnob(cap, 'swing', -32, { hold: true });
  expectEqual(await display(cap), { shows: 'swing', value: 70 }, 'capture page: display shows the swing mid-turn');
  await cap.screenshot({ path: shotPath('swing-capture.png') });
  await cap.mouse.up();

  /* ---- 3. Live: straight, then shuffled, measured from the scheduled audio times ---- */
  for (let s = 0; s < 16; s++) {
    const p = await page.evaluate((s) => window.beatgrid.padCenter(3, s), s);
    await page.mouse.click(p.x, p.y);
  }
  for (const s of [0, 4, 8, 12]) {
    const p = await page.evaluate((s) => window.beatgrid.padCenter(0, s), s);
    await page.mouse.click(p.x, p.y);
  }
  // No screenshots in this section: in headless Chrome a screenshot during
  // live audio holds up the fake audio clock, which then jumps ~0.45 s and
  // makes the scheduler skip steps (it reports them in getStats).
  const pb = await page.evaluate(() => window.beatgrid.buttonCenter('play'));
  await page.mouse.click(pb.x, pb.y);
  await page.waitForTimeout(1500);
  const straight = pairShares(await page.evaluate(() => window.beatgrid.getScheduledSteps()));

  // Turn the swing knob up slowly while it plays.
  const k = await page.evaluate(() => window.beatgrid.knobCenter('swing'));
  await page.mouse.move(k.x, k.y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) {
    await page.mouse.move(k.x, k.y - i * 5);
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  expectEqual(await swing(page), 75, 'knob turned to 75% while playing (live)');
  // Only steps scheduled after the knob was let go count as "shuffled".
  const releasedAt = (await page.evaluate(() => window.beatgrid.getScheduledSteps())).at(-1).time;
  await page.waitForTimeout(1500);
  const sched = await page.evaluate(() => window.beatgrid.getScheduledSteps());
  const health = await page.evaluate(() => window.beatgrid.getStats());
  await page.keyboard.press('Space');
  const shuffled = pairShares(sched.filter((s) => s.time > releasedAt));
  const during = pairShares(sched);

  console.log('pair shares across the turn:', during.map((v) => v.toFixed(2)).join(' '));
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  console.log(`first-of-pair share: straight ${avg(straight).toFixed(3)} (${straight.length} pairs), shuffled ${avg(shuffled).toFixed(3)} (${shuffled.length} pairs)`);
  console.log(
    `scheduler: ${health.skippedSteps} skipped, ${health.lateSteps} late, longest tick gap ${(health.maxTickGap * 1000).toFixed(0)} ms audio clock / ${(health.maxTickGapPage * 1000).toFixed(0)} ms page clock`,
  );
  expect(health.skippedSteps === 0 && health.lateSteps === 0, 'scheduler kept up: no step skipped or late');
  expect(straight.length >= 4 && straight.every((v) => Math.abs(v - 0.5) < 1e-6), 'straight: every pair splits 50:50');
  expect(during.every((v, i) => i === 0 || v >= during[i - 1] - 1e-9), 'while the knob turns up, the shuffle only grows (straight → bouncy)');
  expect(shuffled.length >= 4 && shuffled.every((v) => Math.abs(v - 0.75) < 1e-6), 'shuffled: every pair splits 75:25');
  const seq = sched.map((s) => s.step);
  expect(seq.every((s, i) => i === 0 || s === (seq[i - 1] + 1) % 16), 'no step dropped or doubled while turning');
  expect(sched.every((s, i) => i === 0 || s.time > sched[i - 1].time), 'step times always move forward');
});
console.log('swing check passed');
