import { describe, expect, it } from 'vitest';
import { patternFromStrings } from './core/pattern';
import { stepDuration, swingDelay } from './core/timing';
import { exportBars, exportSeconds, scheduleExport, type ExportSpec } from './exportPlan';
import { Transport, type Engine } from './transport';

const row = (track: number, steps: string) =>
  patternFromStrings(Array.from({ length: 6 }, (_, t) => (t === track ? steps : '.... .... .... ....')));
// A = kick quarters, B = clap 8ths, C = closed hat 16ths, D = tom on 1.
const PATTERNS = [row(0, 'x... x... x... x...'), row(2, 'x.x. x.x. x.x. x.x.'), row(3, 'xxxx xxxx xxxx xxxx'), row(5, 'x... .... .... ....')];
const spec = (over: Partial<ExportSpec> = {}): ExportSpec => ({ patterns: PATTERNS, chain: [0, 0, 1, 2], startSlot: 3, bpm: 120, swing: 50, ...over });

async function hitsOf(s: ExportSpec) {
  const hits: { track: number; time: number }[] = [];
  await scheduleExport(s, (track, time) => hits.push({ track, time }));
  return hits;
}

/** The same spec played by an ordinary Transport on a fake live clock that starts at t = 10. */
async function liveHits(s: ExportSpec, seconds: number) {
  let t = 10;
  const hits: { track: number; time: number }[] = [];
  const engine: Engine = {
    mode: 'capture',
    start: async () => {},
    now: () => t,
    displayNow: () => t,
    trigger: (track, time) => hits.push({ track, time: time - 10 }),
    cancelAfter: () => {},
  };
  const tr = new Transport(engine, (slot) => s.patterns[slot], () => s.bpm, {
    startDelay: 0,
    getSwing: () => s.swing,
    getStartSlot: () => s.startSlot,
    getChain: () => s.chain,
  });
  await tr.play();
  while (t < 10 + seconds) {
    t += 0.025;
    tr.tick();
  }
  return hits.filter((h) => h.time < seconds - 1e-9);
}

describe('export schedule', () => {
  it('is one pass of the chain: A A B C, four bars, step 1 at time 0', async () => {
    const s = spec();
    expect([exportBars(s), exportSeconds(s)]).toEqual([4, 8]);
    const hits = await hitsOf(s);
    expect(hits[0]).toEqual({ track: 0, time: 0 });
    const perBar = [0, 1, 2, 3].map((b) => {
      const inBar = hits.filter((h) => h.time >= b * 2 - 1e-9 && h.time < (b + 1) * 2 - 1e-9);
      return `${[...new Set(inBar.map((h) => h.track))].join()}x${inBar.length}`;
    });
    expect(perBar).toEqual(['0x4', '0x4', '2x8', '3x16']);
    expect(hits.every((h) => h.time < 8)).toBe(true); // nothing from a fifth bar
  });

  it('gives exactly the hits a live Transport plays, at the same times', async () => {
    for (const s of [spec(), spec({ swing: 67, bpm: 137 }), spec({ chain: [3, 1, 1, 0, 2], swing: 75, bpm: 92 })]) {
      const exported = await hitsOf(s);
      const live = await liveHits(s, exportSeconds(s));
      expect(exported.map((h) => h.track)).toEqual(live.map((h) => h.track));
      exported.forEach((h, i) => expect(h.time).toBeCloseTo(live[i].time, 9));
    }
  });

  it('puts swing where the swing rule says', async () => {
    const s = spec({ chain: [2], swing: 70, bpm: 100 });
    const hits = await hitsOf(s);
    const dur = stepDuration(100);
    hits.forEach((h, i) => expect(h.time).toBeCloseTo(i * dur + swingDelay(i, 100, 70), 9));
    expect(hits).toHaveLength(16);
  });

  it('exports one bar of the selected pattern when there is no chain', async () => {
    const s = spec({ chain: [], startSlot: 1 });
    expect(exportBars(s)).toBe(1);
    const hits = await hitsOf(s);
    expect(hits.map((h) => h.track)).toEqual(Array(8).fill(2));
  });
});
