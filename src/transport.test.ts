import { describe, expect, it } from 'vitest';
import { patternFromStrings } from './core/pattern';
import { Transport, type Engine } from './transport';

class FakeEngine implements Engine {
  readonly mode = 'capture' as const;
  t = 10;
  hits: { track: number; time: number }[] = [];
  cancelled: number[] = [];
  async start() {}
  now() {
    return this.t;
  }
  displayNow() {
    return this.t;
  }
  trigger(track: number, time: number) {
    this.hits.push({ track, time });
  }
  cancelAfter(time: number) {
    this.cancelled.push(time);
  }
}

const beat = patternFromStrings([
  'x... x... x... x...',
  '.... x... .... x...',
  '.... .... .... ....',
  '.... .... .... ....',
  '.... .... .... ....',
  '.... .... .... ....',
]);

/** Run the clock forward in small ticks like the real timer does. */
function runFor(engine: FakeEngine, tr: Transport, seconds: number) {
  const end = engine.t + seconds;
  while (engine.t < end - 1e-9) {
    engine.t += 0.02;
    tr.tick();
  }
}

describe('Transport', () => {
  it('triggers every lit pad once per bar, on time', async () => {
    const e = new FakeEngine();
    const tr = new Transport(e, () => beat, () => 120, { startDelay: 0 });
    await tr.play();
    runFor(e, tr, 2 - 0.15); // one bar at 120 BPM is 2 s; stay clear of bar 2
    const kicks = e.hits.filter((h) => h.track === 0).map((h) => +(h.time - 10).toFixed(3));
    const snares = e.hits.filter((h) => h.track === 1).map((h) => +(h.time - 10).toFixed(3));
    expect(kicks).toEqual([0, 0.5, 1, 1.5]);
    expect(snares).toEqual([0.5, 1.5]);
  });

  it('moves the playhead with the clock and flashes lit pads', async () => {
    const e = new FakeEngine();
    const tr = new Transport(e, () => beat, () => 120, { startDelay: 0 });
    expect(tr.playhead()).toBe(-1);
    await tr.play();
    expect(tr.playhead()).toBe(0);
    expect(tr.flashes()[0]).toBeCloseTo(1); // kick, step 1
    runFor(e, tr, 0.52);
    expect(tr.playhead()).toBe(4);
    expect(tr.flashes()[1 * 16 + 4]).toBeGreaterThan(0.8); // snare, step 5
  });

  it('reads pattern changes made while playing', async () => {
    const e = new FakeEngine();
    let p = beat;
    const tr = new Transport(e, () => p, () => 120, { startDelay: 0 });
    await tr.play();
    p = patternFromStrings(Array(6).fill('.... .... .... ....'));
    runFor(e, tr, 1.8);
    expect(e.hits.filter((h) => h.time > 10.2)).toEqual([]);
  });

  it('stops: light off, future sound cancelled, play again restarts at step 1', async () => {
    const e = new FakeEngine();
    const tr = new Transport(e, () => beat, () => 120, { startDelay: 0 });
    await tr.play();
    runFor(e, tr, 0.7);
    tr.stop();
    expect(tr.playing).toBe(false);
    expect(tr.playhead()).toBe(-1);
    expect(e.cancelled).toHaveLength(1);
    await tr.play();
    expect(tr.playhead()).toBe(0);
  });

  it('changes tempo mid-bar without a gap, a doubled hit or a jump', async () => {
    const e = new FakeEngine();
    const every = patternFromStrings(['xxxx xxxx xxxx xxxx', ...Array(5).fill('.... .... .... ....')]);
    let bpm = 120;
    const tr = new Transport(e, () => every, () => bpm, { startDelay: 0 });
    await tr.play();
    runFor(e, tr, 0.61); // into step 5 at 120 BPM
    bpm = 200;
    runFor(e, tr, 0.6);
    bpm = 90;
    runFor(e, tr, 0.8);
    const times = e.hits.map((h) => h.time);
    const gaps = times.slice(1).map((t, i) => +(t - times[i]).toFixed(6));
    const allowed = [0.125, 0.075, 60 / 90 / 4].map((d) => +d.toFixed(6));
    // Every gap is exactly one step at one of the three tempos: never zero
    // (a doubled hit), never a step and a half (a hiccup), never two steps.
    expect(gaps.every((g) => allowed.includes(g))).toBe(true);
    // Each tempo was actually used, in order.
    const firstAt = (g: number) => gaps.indexOf(+g.toFixed(6));
    expect(firstAt(0.125)).toBe(0);
    expect(firstAt(0.075)).toBeGreaterThan(firstAt(0.125));
    expect(firstAt(60 / 90 / 4)).toBeGreaterThan(firstAt(0.075));
  });

  it('swings the off-beat 16ths, and a swing change takes effect while playing', async () => {
    const e = new FakeEngine();
    const hats = patternFromStrings(['.... .... .... ....', '.... .... .... ....', '.... .... .... ....', 'xxxx xxxx xxxx xxxx', '.... .... .... ....', '.... .... .... ....']);
    let swing = 50;
    const tr = new Transport(e, () => hats, () => 120, { startDelay: 0, getSwing: () => swing });
    await tr.play();
    runFor(e, tr, 0.4); // straight
    swing = 75;
    runFor(e, tr, 0.9); // heavy shuffle
    const gaps = e.hits.map((h) => h.time).slice(1).map((t, i) => +(t - e.hits[i].time).toFixed(4));
    const firstSwung = gaps.indexOf(0.1875);
    expect(gaps.slice(0, firstSwung).every((g) => g === 0.125)).toBe(true); // even before
    // After: long-short, long-short… (3:1 at 75%), never a doubled or dropped hit.
    expect(gaps.slice(firstSwung)).toEqual(gaps.slice(firstSwung).map((_, i) => (i % 2 === 0 ? 0.1875 : 0.0625)));
    expect(gaps.slice(firstSwung).length).toBeGreaterThanOrEqual(6);
  });

  it('does not sound steps that are already late', async () => {
    const e = new FakeEngine();
    const tr = new Transport(e, () => beat, () => 120, { startDelay: 0 });
    await tr.play();
    const before = e.hits.length;
    e.t += 0.55; // timer stalled past step 5 (kick + snare)
    tr.tick();
    expect(tr.playhead()).toBe(4); // the light catches up…
    expect(e.hits.length).toBe(before); // …but the late hits stay silent
  });

  describe('pattern cue', () => {
    const empty = patternFromStrings(Array(6).fill('.... .... .... ....'));
    const claps = patternFromStrings([
      '.... .... .... ....',
      '.... .... .... ....',
      'x.x. x.x. x.x. x.x.',
      '.... .... .... ....',
      '.... .... .... ....',
      '.... .... .... ....',
    ]);
    // Slot 0 (A) = kick/snare beat, slot 1 (B) = claps on the 8ths.
    const bank = [beat, claps, empty, empty];
    const at = (e: FakeEngine, track: number) => e.hits.filter((h) => h.track === track).map((h) => +(h.time - 10).toFixed(3));

    it('a cue mid-bar waits for the bar line, then the new pattern starts on step 1', async () => {
      const e = new FakeEngine();
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0 });
      await tr.play();
      runFor(e, tr, 0.9); // into beat 2 of bar 1
      expect(tr.cuePattern(1)).toBe(true);
      expect(tr.cuedSlot()).toBe(1);
      expect(tr.shownSlot()).toBe(0);
      runFor(e, tr, 2.0); // past the bar line at 2 s
      expect(at(e, 0)).toEqual([0, 0.5, 1, 1.5]); // A's kicks: all of bar 1, none after
      expect(at(e, 2)[0]).toBe(2); // first clap exactly on the one of bar 2
      expect(at(e, 2).every((t) => t >= 2)).toBe(true);
      expect(tr.shownSlot()).toBe(1);
      expect(tr.cuedSlot()).toBeNull();
    });

    it('stays cued after the bar is scheduled, until the light reaches it', async () => {
      const e = new FakeEngine();
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0, lookahead: 0.1 });
      await tr.play();
      runFor(e, tr, 0.5);
      tr.cuePattern(1);
      runFor(e, tr, 1.44); // t = 11.94: bar 2 (at 12.0) scheduled, not reached
      expect(tr.scheduledSteps().at(-1)).toMatchObject({ step: 0, slot: 1 });
      expect(tr.shownSlot()).toBe(0);
      expect(tr.cuedSlot()).toBe(1);
      runFor(e, tr, 0.08);
      expect(tr.shownSlot()).toBe(1);
      expect(tr.cuedSlot()).toBeNull();
    });

    it('pressing the playing slot cancels the cue; stopped, nothing is cued', async () => {
      const e = new FakeEngine();
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0 });
      expect(tr.cuePattern(1)).toBe(false);
      await tr.play();
      tr.cuePattern(1);
      tr.cuePattern(0);
      expect(tr.cuedSlot()).toBeNull();
      runFor(e, tr, 2.5);
      expect(at(e, 2)).toEqual([]);
      tr.stop();
      expect(tr.shownSlot()).toBeNull();
    });

    it('starts on the slot it is told to', async () => {
      const e = new FakeEngine();
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0, getStartSlot: () => 1 });
      await tr.play();
      expect(at(e, 2)[0]).toBe(0);
      expect(tr.shownSlot()).toBe(1);
    });
  });

  describe('chain playback', () => {
    const row = (track: number, steps: string) =>
      patternFromStrings(Array.from({ length: 6 }, (_, t) => (t === track ? steps : '.... .... .... ....')));
    // A = kick quarters, B = clap 8ths, C = closed hat 16ths, D = tom on 1.
    const bank = [row(0, 'x... x... x... x...'), row(2, 'x.x. x.x. x.x. x.x.'), row(3, 'xxxx xxxx xxxx xxxx'), row(5, 'x... .... .... ....')];
    /** Which tracks played in each 2-second bar (120 BPM), as one letter per bar. */
    function barsHeard(e: FakeEngine, bars: number): string {
      const name = ['A', '?', 'B', 'C', '?', 'D'];
      return Array.from({ length: bars }, (_, b) => {
        const tracks = new Set(e.hits.filter((h) => h.time - 10 >= b * 2 - 1e-9 && h.time - 10 < (b + 1) * 2 - 1e-9).map((h) => h.track));
        return tracks.size === 1 ? name[[...tracks][0]] : `(${[...tracks].join(',')})`;
      }).join(' ');
    }

    it('plays A A B C, one bar each, then starts over', async () => {
      const e = new FakeEngine();
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0, getChain: () => [0, 0, 1, 2] });
      await tr.play();
      runFor(e, tr, 2 * 6 - 0.2);
      expect(barsHeard(e, 6)).toBe('A A B C A A');
      // Each bar is a whole pattern: 4 kicks, 8 claps, 16 hats.
      const count = (track: number, bar: number) => e.hits.filter((h) => h.track === track && Math.floor(h.time - 10 + 1e-9) >> 1 === bar).length;
      expect([count(0, 0), count(0, 1), count(2, 2), count(3, 3), count(0, 4)]).toEqual([4, 4, 8, 16, 4]);
    });

    it('shows the cell and pattern of the bar being heard', async () => {
      const e = new FakeEngine();
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0, getChain: () => [0, 0, 1, 2] });
      await tr.play();
      const seen: string[] = [];
      runFor(e, tr, 1); // sample in the middle of each bar
      for (let bar = 0; bar < 5; bar++) {
        seen.push(`${tr.shownChainPos()}${'ABCD'[tr.shownSlot()!]}`);
        runFor(e, tr, 2);
      }
      expect(seen).toEqual(['0A', '1A', '2B', '3C', '0A']);
      expect(tr.cuedSlot()).toBeNull();
    });

    it('starts from the first cell whatever pattern is selected', async () => {
      const e = new FakeEngine();
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0, getChain: () => [2, 1], getStartSlot: () => 3 });
      await tr.play();
      runFor(e, tr, 4 - 0.2);
      expect(barsHeard(e, 2)).toBe('C B');
    });

    it('reads chain edits at the next bar line; an emptied chain leaves the last pattern playing', async () => {
      const e = new FakeEngine();
      let chain = [0, 1];
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0, getChain: () => chain });
      await tr.play();
      runFor(e, tr, 1); // mid bar 1 (A)
      chain = [0, 1, 3]; // add D
      runFor(e, tr, 5.8);
      chain = []; // CLR during bar 4 (A)
      runFor(e, tr, 4);
      expect(barsHeard(e, 6)).toBe('A B D A A A');
      expect(tr.shownChainPos()).toBeNull();
    });

    it('ignores pattern keys while the chain plays, and cues again once it is cleared', async () => {
      const e = new FakeEngine();
      let chain = [0];
      const tr = new Transport(e, (s) => bank[s], () => 120, { startDelay: 0, getChain: () => chain });
      await tr.play();
      runFor(e, tr, 0.5);
      expect(tr.cuePattern(1)).toBe(true); // handled (ignored)
      expect(tr.cuedSlot()).toBeNull();
      runFor(e, tr, 2);
      chain = [];
      tr.cuePattern(1);
      expect(tr.cuedSlot()).toBe(1);
      runFor(e, tr, 2);
      expect(barsHeard(e, 3)).toBe('A A B');
    });
  });
});
