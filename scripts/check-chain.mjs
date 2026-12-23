// Step 7a check: the chain window under the grid. CHAIN turns on write mode,
// letter presses add to the chain (and the window shows it building up), CLR
// empties it. Playback does not follow the chain yet.
import { expectEqual, run, shotPath } from './harness.mjs';

const click = (page, c) => page.mouse.click(c.x, c.y);
const clickKey = async (page, slot) => click(page, await page.evaluate((s) => window.beatgrid.patternButtonCenter(s), slot));
const clickChainKey = async (page, id) => click(page, await page.evaluate((id) => window.beatgrid.chainKeyCenter(id), id));
const chain = (page) => page.evaluate(() => window.beatgrid.getChain());
const cells = (page) => page.evaluate(() => window.beatgrid.getChainCells());
const writing = (page) => page.evaluate(() => window.beatgrid.getChainWrite());
const on = (page) => page.evaluate(() => window.beatgrid.getSelectedPattern());

/** The first n cells as a string, '.' for empty: e.g. "AAB_". */
const shown = async (page, n = 6) => (await cells(page)).slice(0, n).map((c) => c || '.').join('');

await run(async ({ open }) => {
  const page = await open();
  expectEqual([await chain(page), await writing(page)], ['', false], 'chain starts empty, write mode off');
  expectEqual((await cells(page)).every((c) => c === ''), true, 'all 16 cells empty');
  await page.screenshot({ path: shotPath('chain-empty.png') });

  // CHAIN on: a cursor appears in the first cell.
  await clickChainKey(page, 'chain');
  expectEqual(await writing(page), true, 'clicking CHAIN turns on write mode');
  expectEqual(await shown(page), '_.....', 'cursor in the first cell');

  // Letters build up the chain, one cell at a time, shown in the window.
  const steps = [
    ['A', 'A_....'],
    ['A', 'AA_...'],
    ['B', 'AAB_..'],
    ['C', 'AABC_.'],
  ];
  for (const [letter, expected] of steps) {
    await clickKey(page, letter);
    expectEqual(await shown(page), expected, `pressed ${letter}: window shows ${expected.replace(/[._]/g, '') || '(empty)'}`);
    if (letter === 'B') await page.screenshot({ path: shotPath('chain-building.png') });
  }
  expectEqual(await chain(page), 'AABC', 'chain is A A B C');
  expectEqual(await on(page), 'A', 'in write mode letters only add to the chain: A still on the grid');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: shotPath('chain-aabc.png') });

  // Keyboard: Backspace takes the last one off, 1–4 add.
  await page.keyboard.press('Backspace');
  expectEqual(await chain(page), 'AAB', 'Backspace removes the last entry');
  await page.keyboard.press('Digit4');
  expectEqual(await chain(page), 'AABD', 'key 4 adds D');

  // CHAIN off: letters select patterns again, the chain stays.
  await clickChainKey(page, 'chain');
  expectEqual([await writing(page), await shown(page)], [false, 'AABD..'], 'CHAIN again: write mode off, no cursor, chain kept');
  await clickKey(page, 'B');
  expectEqual([await on(page), await chain(page)], ['B', 'AABD'], 'with write mode off, B selects B and the chain is unchanged');
  await page.screenshot({ path: shotPath('chain-written.png') });

  // A full chain: 16 entries, further presses ignored, no cursor.
  await clickChainKey(page, 'chain');
  for (let i = 0; i < 14; i++) await page.keyboard.press(`Digit${(i % 4) + 1}`);
  expectEqual(await chain(page), 'AABDABCDABCDABCD', 'stops at 16 entries');
  expectEqual((await cells(page)).includes('_'), false, 'full chain: no cursor');
  await page.screenshot({ path: shotPath('chain-full.png') });

  // CLR empties it (write mode stays on, cursor back in the first cell).
  await clickChainKey(page, 'clr');
  expectEqual([await chain(page), await shown(page), await writing(page)], ['', '_.....', true], 'CLR empties the chain');
  await page.keyboard.press('Escape');
  expectEqual(await writing(page), false, 'Esc leaves write mode');

  // COPY and CHAIN cancel each other.
  await clickChainKey(page, 'chain');
  await page.keyboard.press('KeyC');
  expectEqual([await writing(page), await page.evaluate(() => window.beatgrid.getCopyArmed())], [false, true], 'COPY turns write mode off');
  await clickChainKey(page, 'chain');
  expectEqual([await writing(page), await page.evaluate(() => window.beatgrid.getCopyArmed())], [true, false], 'CHAIN cancels COPY');
  await page.keyboard.press('Escape');

  // The debug view's timing strip now sits under the chain row.
  for (const l of 'ABCA') {
    await clickChainKey(page, 'chain');
    await clickKey(page, l);
    await clickChainKey(page, 'chain');
  }
  await page.keyboard.press('KeyD');
  await page.waitForFunction(() => window.beatgrid.waveformsReady(), null, { timeout: 5000 });
  await page.screenshot({ path: shotPath('chain-debug.png') });
  await page.keyboard.press('KeyD');

  // Not wired to playback yet: with a chain of B B and A on the grid, A plays.
  const cap = await open({ query: '?capture=1' });
  await clickChainKey(cap, 'chain');
  await clickKey(cap, 'B');
  await clickKey(cap, 'B');
  await clickChainKey(cap, 'chain');
  await cap.keyboard.press('Space');
  await cap.waitForTimeout(400);
  const playedFrom = [...new Set((await cap.evaluate(() => window.beatgrid.getScheduledSteps())).map((s) => s.pattern))];
  await cap.keyboard.press('Space');
  expectEqual(playedFrom, ['A'], 'playback ignores the chain for now (step 7b wires it up)');
});
console.log('chain check passed');
