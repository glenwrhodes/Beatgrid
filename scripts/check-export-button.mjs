// Step 8b check: the EXPORT key. Press it and the browser downloads the chain
// as e.g. beatgrid-AABC-120bpm.wav; the red display shows it rendering, then
// how many bars were saved.
import { writeFileSync } from 'node:fs';
import { parseWav } from './audio.mjs';
import { expectEqual, run, shotPath } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}

const click = (page, c) => page.mouse.click(c.x, c.y);
const clickPad = async (page, t, s) => click(page, await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [t, s]));
const clickKey = async (page, slot) => click(page, await page.evaluate((s) => window.beatgrid.patternButtonCenter(s), slot));
const clickChainKey = async (page, id) => click(page, await page.evaluate((id) => window.beatgrid.chainKeyCenter(id), id));
const exportCenter = (page) => page.evaluate(() => window.beatgrid.exportButtonCenter());
const display = (page) => page.evaluate(() => window.beatgrid.getDisplay());

/** A beat in A, claps in B, hats in C, and a chain written with the mouse. */
async function setUp(page, chain) {
  for (const s of [0, 4, 8, 12]) await clickPad(page, 0, s);
  await clickKey(page, 'B');
  for (const s of [4, 12]) await clickPad(page, 2, s);
  await clickKey(page, 'C');
  for (let s = 0; s < 16; s += 2) await clickPad(page, 3, s);
  await clickChainKey(page, 'chain');
  for (const l of chain) await clickKey(page, l);
  await clickChainKey(page, 'chain');
  await clickKey(page, 'A');
}

/** Click EXPORT (or press E) and return the browser download it starts. */
async function exportBy(page, how) {
  const dl = page.waitForEvent('download', { timeout: 20000 });
  if (how === 'mouse') await click(page, await exportCenter(page));
  else await page.keyboard.press('KeyE');
  return dl;
}

await run(async ({ open }) => {
  const page = await open({ query: '?capture=1' });
  await setUp(page, 'AABC');
  expectEqual((await display(page)).shows, 'tempo', 'display shows the tempo before exporting');

  /* ---- Press EXPORT with the mouse and get the file ---- */
  const dl = await exportBy(page, 'mouse');
  const name = dl.suggestedFilename();
  const path = shotPath('export-download.wav');
  await dl.saveAs(path);
  const file = (await import('node:fs')).readFileSync(path);
  console.log(`downloaded ${name}: ${file.length} bytes -> shots/export-download.wav`);
  expectEqual(name, 'beatgrid-AABC-120bpm.wav', 'clicking EXPORT downloads beatgrid-AABC-120bpm.wav');
  const w = parseWav(file);
  expectEqual([w.format, w.channels, w.bits, w.sampleRate], [1, 2, 16, 44100], 'the download is a 16-bit stereo WAV at 44.1 kHz');
  expect(w.frames >= 4 * 2 * 44100, `it holds the 4 bars at 120 BPM (${(w.frames / 44100).toFixed(2)} s)`);
  const viaHook = Buffer.from((await page.evaluate(() => window.beatgrid.exportWav())).base64, 'base64');
  // Chrome's offline renderer is not bit-for-bit repeatable (every voice varies
  // by ~1e-7 between renders, float rounding), so two renders of the same
  // chain can differ by one 16-bit step where a sample sits on a rounding boundary.
  const a = parseWav(viaHook).ch[0];
  let differ = 0;
  let maxStep = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.round(Math.abs(a[i] - w.ch[0][i]) * 32767);
    if (d) differ++;
    maxStep = Math.max(maxStep, d);
  }
  console.log(`download vs a fresh exportWav(): same length (${viaHook.length === file.length}), ${differ} of ${a.length} samples differ, by at most ${maxStep} step(s) of 16 bits`);
  expect(viaHook.length === file.length && file.subarray(0, 44).equals(viaHook.subarray(0, 44)), 'same header and length as exportWav() (the export checked against live playback in 8a)');
  expect(maxStep <= 1 && differ < a.length / 10000, 'and the same audio: at most one 16-bit step apart, in under 0.01% of samples');
  const done = await display(page);
  expectEqual([done.shows, done.value, done.label, done.text.trim()], ['exported', 4, 'SAVED  ·  BARS', '4'], 'display: SAVED · BARS 4');
  expectEqual(await page.evaluate(() => window.beatgrid.getLastExport()?.fileName), name, 'getLastExport() names the file');
  await page.screenshot({ path: shotPath('export-saved.png') });
  await page.waitForFunction(() => window.beatgrid.getDisplay().shows === 'tempo', null, { timeout: 4000 });
  console.log('ok - and back to the tempo after a moment');

  /* ---- The display while rendering: a long chain, 16 bars at 60 BPM (64 s of audio) ---- */
  await page.evaluate(() => window.beatgrid.setTempo(60));
  await clickChainKey(page, 'chain');
  for (let i = 0; i < 12; i++) await page.keyboard.press(`Digit${(i % 4) + 1}`);
  await clickChainKey(page, 'chain');
  const longDl = exportBy(page, 'key');
  await page.waitForFunction(() => window.beatgrid.getExportState() === 'rendering', null, { polling: 5, timeout: 2000 });
  const r1 = await display(page);
  await page.screenshot({ path: shotPath('export-rendering.png') });
  expectEqual([r1.shows, r1.label], ['rendering', 'EXPORT  ·  RENDERING'], 'key E: display shows EXPORT · RENDERING');
  // The dash runs: watch the display's three characters for a while.
  const texts = new Set();
  for (let i = 0; i < 12 && (await page.evaluate(() => window.beatgrid.getExportState())) === 'rendering'; i++) {
    texts.add((await display(page)).text);
    await page.waitForTimeout(60);
  }
  console.log(`  display while rendering: ${[...texts].map((t) => `"${t}"`).join(' ')}`);
  expect(texts.size >= 2 && [...texts].every((t) => /^[ -]{3}$/.test(t) && t.trim() === '-'), 'a single dash running across the digits');
  const again = await page.evaluate(() => window.beatgrid.pressExport());
  expectEqual(again, null, 'pressing EXPORT again while rendering is ignored');
  const longFile = await longDl;
  const last = await page.evaluate(() => window.beatgrid.getLastExport());
  console.log(`  16 bars rendered in ${last.renderMs.toFixed(0)} ms`);
  expectEqual(longFile.suggestedFilename(), 'beatgrid-AABCABCDABCDABCD-60bpm.wav', 'the 16-bar chain downloads as beatgrid-AABCABCDABCDABCD-60bpm.wav');
  expectEqual([last.bars, (await display(page)).value], [16, 16], 'display: SAVED · BARS 16');

  /* ---- No chain, with swing ---- */
  await clickChainKey(page, 'clr');
  await clickKey(page, 'B');
  await page.evaluate(() => {
    window.beatgrid.setTempo(96);
    window.beatgrid.setSwing(62);
  });
  await page.waitForFunction(() => window.beatgrid.getDisplay().shows !== 'rendering');
  const one = await exportBy(page, 'mouse');
  expectEqual(one.suggestedFilename(), 'beatgrid-B-96bpm-swing62.wav', 'no chain: the pattern on the grid, and the swing in the name');

  /* ---- Exporting while the beat plays live ---- */
  const live = await open();
  await setUp(live, 'ABCDABCDABCDABCD');
  await click(live, await live.evaluate(() => window.beatgrid.buttonCenter('play')));
  await live.waitForTimeout(500);
  const before = await live.evaluate(() => window.beatgrid.getStats());
  const liveDl = await exportBy(live, 'mouse');
  await live.waitForTimeout(500);
  const after = await live.evaluate(() => window.beatgrid.getStats());
  const playing = await live.evaluate(() => window.beatgrid.isPlaying());
  await live.keyboard.press('Space');
  console.log(
    `  while playing: ${after.skippedSteps - before.skippedSteps} skipped, ${after.lateSteps - before.lateSteps} late, longest tick gap ${(after.maxTickGapPage * 1000).toFixed(0)} ms (page clock)`,
  );
  expectEqual(liveDl.suggestedFilename(), 'beatgrid-ABCDABCDABCDABCD-120bpm.wav', 'EXPORT works while playing');
  expect(playing && after.skippedSteps === before.skippedSteps && after.lateSteps === before.lateSteps, 'and the beat kept playing: no step skipped or late');
});
console.log('export button check passed');
