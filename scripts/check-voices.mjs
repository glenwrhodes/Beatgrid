// Step 4a check: snare and clap voices, measured from offline renders of the
// real voice code, then a kick/snare/clap beat played live.
import { expectEqual, run, shotPath } from './harness.mjs';

function expect(cond, label) {
  if (!cond) throw new Error(label);
  console.log(`ok - ${label}`);
}
const fmt = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v));

await run(async ({ open }) => {
  const page = await open();

  const m = await page.evaluate(async () => {
    const V = await import('/src/audio/voices.ts');
    const sr = 44100;
    const render = async (voice) => {
      const ctx = new OfflineAudioContext(1, sr, sr);
      voice(ctx, ctx.destination, 0.01);
      return (await ctx.startRendering()).getChannelData(0);
    };
    const at = (s) => Math.floor((0.01 + s) * sr); // times relative to the hit
    const peak = (d, a = -0.01, b = 0.99) => d.subarray(at(a), at(b)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const crossingsPerSec = (d, a, b) => {
      const x = d.subarray(at(a), at(b));
      let n = 0;
      for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) n++;
      return n / (x.length / sr);
    };
    // RMS envelope in 1 ms windows; an attack is a jump of 4x or more over
    // the previous window (the clap's long final tail is louder than the
    // first bursts, so a fraction-of-peak threshold can't see them all).
    const onsets = (d, a, b) => {
      const env = [];
      for (let s = at(a); s < at(b); s += 44) {
        const w = d.subarray(s, s + 44);
        env.push(Math.sqrt(w.reduce((m, v) => m + v * v, 0) / w.length));
      }
      const top = Math.max(...env);
      let n = 0;
      let prev = 0;
      for (const e of env) {
        if (e > 0.15 * top && e > 4 * prev) n++;
        prev = e;
      }
      return n;
    };
    // Energy below / above 600 Hz with one-pole filters: the snare has both.
    const bands = (d, a, b) => {
      const x = d.subarray(at(a), at(b));
      let lp = 0;
      let lo = 0;
      let hi = 0;
      const k = 1 - Math.exp((-2 * Math.PI * 600) / sr);
      for (const v of x) {
        lp += k * (v - lp);
        lo += lp * lp;
        hi += (v - lp) * (v - lp);
      }
      return { lo: Math.sqrt(lo / x.length), hi: Math.sqrt(hi / x.length) };
    };

    const sn = await render(V.snare);
    const cp = await render(V.clap);
    const cp2 = await render(V.clap);
    const mix = await (async () => {
      const ctx = new OfflineAudioContext(1, sr, sr);
      for (const v of [V.kick, V.snare, V.clap]) v(ctx, ctx.destination, 0.01);
      return (await ctx.startRendering()).getChannelData(0);
    })();
    return {
      voices: V.TRACK_VOICES.map((v) => (v ? v.name : null)),
      snare: {
        before: peak(sn, -0.01, -0.0002),
        peak: peak(sn),
        bands: bands(sn, 0, 0.06),
        noisy: crossingsPerSec(sn, 0.06, 0.15),
        tail: peak(sn, 0.3),
      },
      clap: {
        before: peak(cp, -0.01, -0.0002),
        peak: peak(cp),
        onsets: onsets(cp, 0, 0.05),
        noisy: crossingsPerSec(cp, 0.04, 0.12),
        tail: peak(cp, 0.3),
        repeatable: cp.every((v, i) => v === cp2[i]),
      },
      mixPeak: peak(mix),
    };
  });
  console.log('snare:', fmt(m.snare));
  console.log('clap: ', fmt(m.clap));

  expectEqual(m.voices, ['kick', 'snare', 'clap', null, null, null], 'kick, snare and clap rows have voices; the rest wait for step 4b');

  expect(m.snare.before === 0, 'snare is silent before its start');
  expect(m.snare.peak > 0.3 && m.snare.peak < 0.95, 'snare level sits under full scale');
  expect(m.snare.bands.lo > 0.03 && m.snare.bands.hi > 0.03, 'snare has a drum-head body and a bright rattle');
  expect(m.snare.noisy > 3000, 'snare tail is noise (wires)');
  expect(m.snare.tail < 0.002, 'snare has died away by 0.3 s');

  expect(m.clap.before === 0, 'clap is silent before its start');
  expect(m.clap.peak > 0.3 && m.clap.peak < 0.95, 'clap level sits under full scale');
  expectEqual(m.clap.onsets, 4, 'clap has four quick hand-claps');
  expect(m.clap.noisy > 1500, 'clap is band-passed noise');
  expect(m.clap.tail < 0.002, 'clap has died away by 0.3 s');
  expect(m.clap.repeatable, 'clap renders the same every time (export will match)');
  console.log(`raw kick+snare+clap peak ${m.mixPeak.toFixed(2)} (master gain and limiter tame it live)`);

  /* ---- Live: a beat with all three ---- */
  const beat = {
    0: [0, 6, 8, 10],
    1: [4, 12],
    2: [12, 15],
  };
  for (const [t, steps] of Object.entries(beat)) {
    for (const s of steps) {
      const p = await page.evaluate(([t, s]) => window.beatgrid.padCenter(t, s), [+t, s]);
      await page.mouse.click(p.x, p.y);
    }
  }
  expectEqual(
    (await page.evaluate(() => window.beatgrid.getPatternStrings())).slice(0, 3),
    ['x.....x.x.x.....', '....x.......x...', '............x..x'],
    'beat programmed by clicking pads',
  );
  const b = await page.evaluate(() => window.beatgrid.buttonCenter('play'));
  await page.mouse.click(b.x, b.y);
  let peak = 0;
  let shot = false;
  const start = Date.now();
  while (Date.now() - start < 4200) {
    const [ph, pk] = await page.evaluate(() => [window.beatgrid.getPlayhead(), window.beatgrid.getOutputPeak()]);
    peak = Math.max(peak, pk);
    if (!shot && ph === 12 && Date.now() - start > 2100) {
      await page.screenshot({ path: shotPath('voices-beat.png') });
      shot = true;
    }
    await page.waitForTimeout(15);
  }
  const stats = await page.evaluate(() => window.beatgrid.getStats());
  await page.keyboard.press('Space');
  console.log('triggers per track:', stats.triggers.join(' '));
  expect(stats.triggers[0] >= 8 && stats.triggers[1] >= 4 && stats.triggers[2] >= 4, 'kick, snare and clap all played over two bars');
  expect(peak > 0.3 && peak <= 1, `live output is loud and unclipped (peak ${peak.toFixed(2)})`);
  expect(shot, 'screenshot taken on step 13 (kick-free, snare + clap)');
});
console.log('voices check passed');
