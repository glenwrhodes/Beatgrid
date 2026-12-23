// Step 6c check: COPY, then a letter, copies the pattern on the grid into
// that slot. Copy A into C, change C, and A is unchanged.
import { expectEqual, run, shotPath } from './harness.mjs';

const EMPTY = Array(6).fill('................');
const BEAT = [
  'x...x...x...x...',
  '....x.......x...',
  '................',
  'x.x.x.x.x.x.x.x.',
  '................',
  '................',
];
// C after the changes: first kick removed, a clap on 8, a tom on 16.
const C_CHANGED = [
  '....x...x...x...',
  '....x.......x...',
  '.......x........',
  'x.x.x.x.x.x.x.x.',
  '................',
  '...............x',
];

const click = (page, c) => page.mouse.click(c.x, c.y);
const clickPad = async (page, t, s) => click(page, await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [t, s]));
const clickKey = async (page, slot) => click(page, await page.evaluate((s) => window.beatgrid.patternButtonCenter(s), slot));
const clickCopy = async (page) => click(page, await page.evaluate(() => window.beatgrid.copyButtonCenter()));
const bank = (page) => page.evaluate(() => window.beatgrid.getBankStrings());
const grid = (page) => page.evaluate(() => window.beatgrid.getPatternStrings());
const on = (page) => page.evaluate(() => window.beatgrid.getSelectedPattern());
const armed = (page) => page.evaluate(() => window.beatgrid.getCopyArmed());

async function drawBeat(page) {
  for (const s of [0, 4, 8, 12]) await clickPad(page, 0, s);
  for (const s of [4, 12]) await clickPad(page, 1, s);
  for (let s = 0; s < 16; s += 2) await clickPad(page, 3, s);
}

await run(async ({ open }) => {
  const page = await open();
  await drawBeat(page);
  expectEqual(await bank(page), { A: BEAT, B: EMPTY, C: EMPTY, D: EMPTY }, 'a beat in A, B to D empty');

  // COPY, then C: A is copied into C, and C comes up on the grid.
  await clickCopy(page);
  expectEqual(await armed(page), true, 'clicking COPY arms it');
  expectEqual(await on(page), 'A', 'arming changes nothing else: A still on the grid');
  await page.screenshot({ path: shotPath('copy-armed.png') });
  await clickKey(page, 'C');
  expectEqual(await armed(page), false, 'pressing a letter finishes the copy');
  expectEqual(await on(page), 'C', 'C is on the grid after the copy');
  expectEqual(await grid(page), BEAT, 'C holds a copy of A');

  // Change C with the mouse.
  await clickPad(page, 0, 0);
  await clickPad(page, 2, 7);
  await clickPad(page, 5, 15);
  expectEqual(await grid(page), C_CHANGED, 'C changed: first kick off, clap on 8, tom on 16');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: shotPath('copy-c-changed.png') });

  // A is unchanged.
  expectEqual(await bank(page), { A: BEAT, B: EMPTY, C: C_CHANGED, D: EMPTY }, 'A unchanged by the changes to C');
  await clickKey(page, 'A');
  expectEqual(await grid(page), BEAT, 'back on A: the original beat');
  await page.screenshot({ path: shotPath('copy-a-unchanged.png') });

  // Keyboard: C arms, 4 copies into D.
  await page.keyboard.press('KeyC');
  expectEqual(await armed(page), true, 'key C arms COPY');
  await page.keyboard.press('Digit4');
  expectEqual([await on(page), (await bank(page)).D], ['D', BEAT], 'key 4 copies A into D');

  // Cancelling: Esc, COPY again, or the letter already on the grid.
  await page.keyboard.press('Digit2');
  await page.keyboard.press('KeyC');
  await page.keyboard.press('Escape');
  expectEqual(await armed(page), false, 'Esc cancels COPY');
  await clickCopy(page);
  await clickCopy(page);
  expectEqual(await armed(page), false, 'pressing COPY again cancels it');
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyC');
  await page.keyboard.press('Digit1');
  expectEqual([await armed(page), await on(page)], [false, 'A'], 'copying A onto A just cancels');
  expectEqual(await bank(page), { A: BEAT, B: EMPTY, C: C_CHANGED, D: BEAT }, 'none of the cancelled copies changed anything');

  // Copy while playing (capture mode): the copy is made at once, and the
  // target is cued like any letter, coming in at the bar line.
  const cap = await open({ query: '?capture=1' });
  await drawBeat(cap);
  await cap.keyboard.press('Space');
  await cap.waitForFunction(() => { const p = window.beatgrid.getPlayhead(); return p >= 4 && p <= 9; }, null, { polling: 5 });
  await cap.keyboard.press('KeyC');
  await cap.keyboard.press('Digit2');
  expectEqual((await bank(cap)).B, BEAT, 'while playing: COPY then 2 copies A into B at once');
  expectEqual([await on(cap), await cap.evaluate(() => window.beatgrid.getCuedPattern())], ['A', 'B'], 'and B is cued for the bar line, A keeps playing');
  await clickPad(cap, 5, 3); // a tom in A, still on the grid
  await cap.waitForFunction(() => window.beatgrid.getSelectedPattern() === 'B', null, { polling: 5, timeout: 3000 });
  expectEqual(await grid(cap), BEAT, 'B comes in at the bar line with the copied beat, without the tom added to A afterwards');
  await cap.keyboard.press('Space');
});
console.log('copy check passed');
