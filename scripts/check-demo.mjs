// Last step of part 2: a fresh page opens with the demo chain loaded and
// ready to play. Press Space and the four bars play: A A B C.
import { writeFileSync } from 'node:fs';
import { expectEqual, run, shotPath, wav16 } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

const EMPTY = Array(6).fill('................');

await run(async ({ open }) => {
  /* ---- A fresh page, as a visitor opens it ---- */
  const page = await open({ demo: true });
  const s = await page.evaluate(() => ({
    demo: window.beatgrid.demo,
    chain: window.beatgrid.getChain(),
    cells: window.beatgrid.getChainCells().slice(0, 5),
    on: window.beatgrid.getSelectedPattern(),
    bank: window.beatgrid.getBankStrings(),
    bpm: window.beatgrid.getTempo(),
    swing: window.beatgrid.getSwing(),
    playing: window.beatgrid.isPlaying(),
    write: window.beatgrid.getChainWrite(),
  }));
  console.log('demo patterns:');
  for (const l of 'ABC') console.log(`  ${l}: ${s.bank[l].join(' ')}`);
  expectEqual([s.demo, s.chain, s.cells.join('')], [true, 'AABC', 'AABC'], 'a fresh page opens with the demo chain A A B C in the window');
  expectEqual([s.on, s.bpm, s.swing], ['A', 120, 54], 'A on the grid, 120 BPM, a light 54% swing');
  expect(['A', 'B', 'C'].every((l) => JSON.stringify(s.bank[l]) !== JSON.stringify(EMPTY)) && JSON.stringify(s.bank.D) === JSON.stringify(EMPTY), 'A, B and C hold beats; D is left empty');
  expect(new Set(['A', 'B', 'C'].map((l) => s.bank[l].join())).size === 3, 'A, B and C are three different beats');
  expect(!s.playing && !s.write, 'stopped and not in write mode: ready to play');
  await page.screenshot({ path: shotPath('demo-fresh.png') });

  /* ---- Ready to play: press Space and listen ---- */
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.beatgrid.getStats().audio === 'running', null, { polling: 5 });
  await page.evaluate(() => {
    window.__rec = window.beatgrid.recordOutput(8.6);
  });
  await page.waitForFunction(() => window.beatgrid.getScheduledSteps().length > 0, null, { polling: 5 });
  const first = (await page.evaluate(() => window.beatgrid.getScheduledSteps()))[0];
  // Which chain cell is lit, sampled in the middle of each bar.
  const cells = [];
  for (let bar = 0; bar < 4; bar++) {
    await page.waitForFunction(() => window.beatgrid.getPlayhead() === 8, null, { polling: 5, timeout: 4000 });
    cells.push(await page.evaluate(() => `${window.beatgrid.getChainPosition() + 1}${window.beatgrid.getSelectedPattern()}`));
    await page.waitForFunction(() => window.beatgrid.getPlayhead() === 0, null, { polling: 5, timeout: 4000 });
  }
  await page.evaluate(async () => {
    await window.__rec;
  });
  const health = await page.evaluate(() => window.beatgrid.getStats());
  await page.keyboard.press('Space');
  const rec = await page.evaluate(() => window.__rec);
  writeFileSync(shotPath('demo-recording.wav'), wav16(rec.samples, rec.sampleRate));
  expectEqual([first.step, first.pattern, first.chainCell], [0, 'A', 0], 'Space starts the demo from step 1 of cell 1');
  expectEqual(cells, ['1A', '2A', '3B', '4C'], 'it plays the chain bar by bar: cells 1–4 light with A A B C on the grid');
  expect(health.skippedSteps === 0 && health.lateSteps === 0 && rec.gaps === 0, 'scheduler kept up, recording complete');

  // What was heard, bar by bar (from the recording -> shots/demo-recording.wav).
  const sr = rec.sampleRate;
  const x = Float32Array.from(rec.samples);
  const bar = Math.round(2 * sr); // 16 steps at 120 BPM
  // Heard the limiter's look-ahead after it was scheduled; the export measures it at this sample rate.
  const lookAhead = (await page.evaluate((r) => window.beatgrid.exportWav({ sampleRate: r }), sr)).trimmedFrames;
  const start = Math.round((first.time - rec.startTime) * sr) + lookAhead;
  const seg = (k) => x.subarray(start + k * bar, start + (k + 1) * bar);
  const corr = (a, b) => {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) {
      ab += a[i] * b[i];
      aa += a[i] * a[i];
      bb += b[i] * b[i];
    }
    return ab / Math.sqrt(aa * bb);
  };
  const db = (a) => 10 * Math.log10(a.reduce((t, v) => t + v * v, 0) / a.length);
  const levels = [0, 1, 2, 3].map((k) => db(seg(k)));
  const c12 = corr(seg(0), seg(1));
  const c13 = corr(seg(0), seg(2));
  const c34 = corr(seg(2), seg(3));
  console.log(`bar levels ${levels.map((l) => l.toFixed(1)).join(' / ')} dB; bar 1 vs 2 ${c12.toFixed(4)}, 1 vs 3 ${c13.toFixed(4)}, 3 vs 4 ${c34.toFixed(4)}`);
  expect(levels.every((l) => l > -30), 'all four bars are heard');
  expect(c12 > 0.999, 'bars 1 and 2 sound the same (both A)');
  expect(c13 < 0.95 && c34 < 0.95, 'bar 3 (B) and bar 4 (C) sound different from A and from each other');

  /* ---- Exporting the demo, and the empty escape hatch ---- */
  const cap = await open({ demo: true, query: '?capture=1' });
  const saved = await cap.evaluate(() => window.beatgrid.pressExport());
  expectEqual([saved.fileName, saved.bars], ['beatgrid-AABC-120bpm-swing54.wav', 4], 'EXPORT on the demo saves beatgrid-AABC-120bpm-swing54.wav, 4 bars');
  const empty = await open({ query: '?demo=0' });
  expectEqual(
    await empty.evaluate(() => [window.beatgrid.demo, window.beatgrid.getChain(), window.beatgrid.getPatternStrings(), window.beatgrid.getTempo(), window.beatgrid.getSwing()]),
    [false, '', EMPTY, 120, 50],
    '?demo=0 opens an empty panel at 120 BPM, straight',
  );
});
console.log('demo check passed');
