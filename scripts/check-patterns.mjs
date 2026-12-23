// Step 6a check: patterns A–D. Draw a beat in A with the mouse, switch to B
// (empty), put something in B, go back to A by key and by button: the beat is
// still there and B kept its own steps.
import { expectEqual, run, shotPath } from './harness.mjs';

const EMPTY = Array(6).fill('................');
const BEAT = [
  'x...x...x...x...',
  '....x.......x...',
  '................',
  'x.x.x.x.x.x.x.x.',
  '..............x.',
  '................',
];
const B_ONLY = ['................', '................', '..x...x...x...x.', '................', '................', '................'];

async function clickPad(page, track, step) {
  const { x, y } = await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [track, step]);
  await page.mouse.click(x, y);
}

async function clickSlot(page, slot) {
  const { x, y } = await page.evaluate((s) => window.beatgrid.patternButtonCenter(s), slot);
  await page.mouse.click(x, y);
}

const grid = (page) => page.evaluate(() => window.beatgrid.getPatternStrings());
const selected = (page) => page.evaluate(() => window.beatgrid.getSelectedPattern());

await run(async ({ open }) => {
  const page = await open();
  expectEqual(await page.evaluate(() => window.beatgrid.patternNames), ['A', 'B', 'C', 'D'], 'four slots A–D');
  expectEqual(await selected(page), 'A', 'A is selected at start');

  // A beat in A, drawn with the mouse.
  for (const s of [0, 4, 8, 12]) await clickPad(page, 0, s);
  for (const s of [4, 12]) await clickPad(page, 1, s);
  for (let s = 0; s < 16; s += 2) await clickPad(page, 3, s);
  await clickPad(page, 4, 14);
  expectEqual(await grid(page), BEAT, 'beat drawn in A');
  await page.screenshot({ path: shotPath('patterns-a.png') });

  // Click B: the grid is empty.
  await clickSlot(page, 'B');
  expectEqual(await selected(page), 'B', 'clicking B selects B');
  expectEqual(await grid(page), EMPTY, 'B starts empty');
  await page.screenshot({ path: shotPath('patterns-b-empty.png') });

  // Claps in B, then key 1 back to A.
  for (const s of [2, 6, 10, 14]) await clickPad(page, 2, s);
  expectEqual(await grid(page), B_ONLY, 'claps drawn in B');
  await page.keyboard.press('Digit1');
  expectEqual(await selected(page), 'A', 'key 1 selects A');
  expectEqual(await grid(page), BEAT, 'A still has its beat');
  await page.screenshot({ path: shotPath('patterns-a-again.png') });

  // And by button, to B and back: each slot keeps its own steps.
  await clickSlot(page, 'B');
  expectEqual(await grid(page), B_ONLY, 'B kept its claps');
  await clickSlot(page, 'A');
  expectEqual(await grid(page), BEAT, 'A unchanged after B was edited');
  expectEqual(
    await page.evaluate(() => window.beatgrid.getBankStrings()),
    { A: BEAT, B: B_ONLY, C: EMPTY, D: EMPTY },
    'whole bank: A beat, B claps, C and D empty',
  );

  // Keys 3 and 4 reach C and D; Numpad works too; keys outside 1–4 do nothing.
  await page.keyboard.press('Digit3');
  expectEqual(await selected(page), 'C', 'key 3 selects C');
  await page.keyboard.press('Numpad4');
  expectEqual(await selected(page), 'D', 'numpad 4 selects D');
  await page.keyboard.press('Digit5');
  expectEqual(await selected(page), 'D', 'key 5 does nothing');
  await page.keyboard.press('Digit1');

  // Switching while playing waits for the bar line: see check-cue.mjs (step 6b).
});
console.log('patterns check passed');
