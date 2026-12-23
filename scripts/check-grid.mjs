// Step 2 check: click pads with the real mouse, the way a person would, and
// read the pattern back through window.beatgrid.
import { expectEqual, run, shotPath } from './harness.mjs';

const EMPTY = Array(6).fill('................');

async function click(page, track, step) {
  const { x, y } = await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [track, step]);
  await page.mouse.click(x, y);
}

await run(async ({ open }) => {
  // Normal desktop size.
  const page = await open();
  expectEqual(await page.evaluate(() => window.beatgrid.steps), 16, 'hook reports 16 steps');
  expectEqual(
    await page.evaluate(() => window.beatgrid.tracks.map((t) => t.short)),
    ['BD', 'SD', 'CP', 'CH', 'OH', 'LT'],
    'hook lists the six voices',
  );
  expectEqual(await page.evaluate(() => window.beatgrid.getPatternStrings()), EMPTY, 'grid starts empty');
  await page.screenshot({ path: shotPath('grid-empty.png') });

  // A basic beat: kick on the quarters, snare on 5 and 13, hats on the 8ths.
  for (const s of [0, 4, 8, 12]) await click(page, 0, s);
  for (const s of [4, 12]) await click(page, 1, s);
  for (let s = 0; s < 16; s += 2) await click(page, 3, s);
  await click(page, 4, 14);
  await click(page, 5, 15);
  await click(page, 2, 7); // on…
  await click(page, 2, 7); // …and off again
  const expected = [
    'x...x...x...x...',
    '....x.......x...',
    '................',
    'x.x.x.x.x.x.x.x.',
    '..............x.',
    '...............x',
  ];
  expectEqual(await page.evaluate(() => window.beatgrid.getPatternStrings()), expected, 'clicks set the pattern');

  // Clicking the gap between two groups changes nothing.
  const gap = await page.evaluate(() => {
    const a = window.beatgrid.padBounds(0, 3);
    const b = window.beatgrid.padBounds(0, 4);
    return { x: (a.x + a.width + b.x) / 2, y: a.y + a.height / 2 };
  });
  await page.mouse.click(gap.x, gap.y);
  expectEqual(await page.evaluate(() => window.beatgrid.getPatternStrings()), expected, 'clicking a gap does nothing');

  // Hover over an unlit pad for the screenshot.
  const h = await page.evaluate(() => window.beatgrid.padCenter(2, 10));
  await page.mouse.move(h.x, h.y);
  await page.screenshot({ path: shotPath('grid-beat.png') });

  // A small window on a high-DPI screen: positions must still line up.
  const small = await open({ viewport: { width: 800, height: 500 }, scale: 2 });
  await click(small, 5, 0);
  await click(small, 0, 15);
  expectEqual(
    await small.evaluate(() => window.beatgrid.getPatternStrings()),
    ['...............x', '................', '................', '................', '................', 'x...............'],
    'clicks line up in a small high-DPI window',
  );
  await small.screenshot({ path: shotPath('grid-small-hidpi.png') });
});
console.log('grid check passed');
