import { describe, expect, it } from 'vitest';
import {
  BUTTONS,
  CHEEK_W,
  DIGIT_PITCH,
  DISPLAY,
  hitKnob,
  KNOB_R,
  KNOBS,
  fitPanel,
  GRID_COLS,
  GRID_ROWS,
  GRID_W,
  GRID_X,
  hitButton,
  hitPatternButton,
  patternButtonRect,
  COPY_BUTTON,
  hitCopyButton,
  EXPORT_BUTTON,
  hitExportButton,
  CHAIN_KEYS,
  CHAIN_WINDOW,
  chainCellRect,
  hitChainKey,
  LABEL_X,
  LABEL_W,
  hitPad,
  padRect,
  PANEL_H,
  PANEL_W,
  STRIP,
  stepX,
} from './layout';

describe('fitPanel', () => {
  it('is limited by width on a tall viewport', () => {
    const f = fitPanel(1000, 2000, 0);
    expect(f.cssWidth).toBe(1000);
    expect(f.scale).toBeCloseTo(1000 / PANEL_W);
  });

  it('is limited by height on a wide viewport', () => {
    const f = fitPanel(4000, 720 + 48, 24);
    expect(f.cssHeight).toBe(PANEL_H);
    expect(f.scale).toBeCloseTo(1);
  });

  it('keeps the 16:9 aspect ratio', () => {
    const f = fitPanel(1920, 1080);
    expect(f.cssWidth / f.cssHeight).toBeCloseTo(PANEL_W / PANEL_H, 2);
  });

  it('never returns a zero or negative size', () => {
    const f = fitPanel(0, 0, 50);
    expect(f.scale).toBeGreaterThan(0);
  });
});

describe('pad grid', () => {
  it('hits every pad at its centre', () => {
    for (let t = 0; t < GRID_ROWS; t++) {
      for (let s = 0; s < GRID_COLS; s++) {
        const r = padRect(t, s);
        expect(hitPad(r.x + r.w / 2, r.y + r.h / 2)).toEqual({ track: t, step: s });
      }
    }
  });

  it('misses the gaps between pads and groups', () => {
    const a = padRect(0, 0);
    expect(hitPad(a.x + a.w + 2, a.y + 10)).toBeNull(); // between steps 1 and 2
    const b = padRect(0, 3);
    expect(hitPad(b.x + b.w + 9, b.y + 10)).toBeNull(); // between groups
    expect(hitPad(a.x + 10, a.y + a.h + 4)).toBeNull(); // between rows
    expect(hitPad(5, 5)).toBeNull();
  });

  it('makes group gaps wider than pad gaps', () => {
    const gapIn = padRect(0, 1).x - (padRect(0, 0).x + padRect(0, 0).w);
    const gapGroup = padRect(0, 4).x - (padRect(0, 3).x + padRect(0, 3).w);
    expect(gapGroup).toBeGreaterThan(gapIn);
  });

  it('finds the transport buttons and keeps them clear of the grid', () => {
    for (const id of ['play', 'stop'] as const) {
      const b = BUTTONS[id];
      expect(hitButton(b.x + b.w / 2, b.y + b.h / 2)).toBe(id);
      expect(hitPad(b.x + b.w / 2, b.y + b.h / 2)).toBeNull();
      expect(b.y + b.h).toBeLessThan(padRect(0, 0).y - 60);
    }
    expect(hitButton(BUTTONS.play.x + BUTTONS.play.w + 4, BUTTONS.play.y + 10)).toBeNull();
  });

  it('finds the tempo knob and keeps it clear of the display, buttons and grid', () => {
    const k = KNOBS.tempo;
    expect(hitKnob(k.cx, k.cy)).toBe('tempo');
    expect(hitKnob(k.cx + KNOB_R + 20, k.cy)).toBeNull();
    expect(k.cx - KNOB_R).toBeGreaterThan(DISPLAY.x + DISPLAY.w + 10);
    expect(hitButton(k.cx, k.cy)).toBeNull();
    expect(hitPad(k.cx, k.cy)).toBeNull();
    expect(k.cy + KNOB_R).toBeLessThan(padRect(0, 0).y - 60);
    expect(DISPLAY.w).toBeGreaterThanOrEqual(3 * DIGIT_PITCH);
  });

  it('puts the swing knob beside the tempo knob with room for both scales', () => {
    const s = KNOBS.swing;
    expect(hitKnob(s.cx, s.cy)).toBe('swing');
    expect(s.cx - KNOBS.tempo.cx).toBeGreaterThan(2 * (KNOB_R + 20));
    expect(hitButton(s.cx, s.cy)).toBeNull();
    expect(s.cx + KNOB_R + 30).toBeLessThan(BUTTONS.play.x);
  });

  it('maps step positions onto the pad columns for the timing strip', () => {
    for (const s of [0, 3, 4, 15]) {
      const r = padRect(0, s);
      expect(stepX(s)).toBeCloseTo(r.x + r.w / 2);
    }
    // Halfway between pads 4 and 5 (across the group gap) is halfway between their centres.
    const a = padRect(0, 3);
    const b = padRect(0, 4);
    expect(stepX(3.5)).toBeCloseTo((a.x + a.w / 2 + b.x + b.w / 2) / 2);
    expect(stepX(1.5)).toBeGreaterThan(stepX(1));
    expect(stepX(-1)).toBe(stepX(0));
  });

  it('puts the timing strip under the grid, clear of the footer', () => {
    const last = padRect(GRID_ROWS - 1, 0);
    expect(STRIP.y).toBeGreaterThan(last.y + last.h + 16);
    expect(STRIP.y + STRIP.h).toBeLessThan(PANEL_H - 40 - 4);
    expect(hitPad(STRIP.x + 10, STRIP.y + 10)).toBeNull();
    // Its right end (half a step past step 16, plus a margin) stays clear of the corner screw.
    const screwLeft = PANEL_W - CHEEK_W - 20 - 8;
    expect(stepX(15.5) + 10).toBeLessThan(screwLeft);
  });

  it('fits on the metal face', () => {
    const last = padRect(GRID_ROWS - 1, GRID_COLS - 1);
    expect(last.x + last.w).toBe(GRID_X + GRID_W);
    expect(last.x + last.w).toBeLessThan(PANEL_W - CHEEK_W - 30);
    expect(last.y + last.h).toBeLessThan(PANEL_H - 60);
  });
});

describe('pattern buttons', () => {
  it('hits each of A–D at its centre and misses the gaps', () => {
    for (let i = 0; i < 4; i++) {
      const r = patternButtonRect(i);
      expect(hitPatternButton(r.x + r.w / 2, r.y + r.h / 2)).toBe(i);
    }
    const a = patternButtonRect(0);
    expect(hitPatternButton(a.x + a.w + 3, a.y + 10)).toBeNull();
  });

  it('sits between the swing knob and the transport without touching either', () => {
    const swingRight = KNOBS.swing.cx + KNOB_R + 50; // knob, scale and its "75%"
    const d = patternButtonRect(3);
    expect(patternButtonRect(0).x).toBeGreaterThan(swingRight);
    expect(d.x + d.w).toBeLessThan(BUTTONS.play.x - 40);
    for (let i = 0; i < 4; i++) {
      const r = patternButtonRect(i);
      expect(hitButton(r.x + r.w / 2, r.y + r.h / 2)).toBeNull();
      expect(hitKnob(r.x + r.w / 2, r.y + r.h / 2)).toBeNull();
    }
  });
});

describe('copy key', () => {
  it('sits right of D, clear of the transport, and is hit only on itself', () => {
    const d = patternButtonRect(3);
    const c = COPY_BUTTON;
    expect(c.x).toBeGreaterThan(d.x + d.w + 4);
    expect(c.x + c.w).toBeLessThan(BUTTONS.play.x - 40);
    expect(hitCopyButton(c.x + c.w / 2, c.y + c.h / 2)).toBe(true);
    expect(hitPatternButton(c.x + c.w / 2, c.y + c.h / 2)).toBeNull();
    expect(hitCopyButton(d.x + d.w / 2, d.y + d.h / 2)).toBe(false);
  });
});

describe('chain row', () => {
  it('sits between the grid and the timing strip, clear of both and of the footer', () => {
    const last = padRect(GRID_ROWS - 1, 0);
    expect(CHAIN_WINDOW.y).toBeGreaterThan(last.y + last.h + 16); // below the grid's well
    expect(STRIP.y).toBeGreaterThanOrEqual(CHAIN_WINDOW.y + CHAIN_WINDOW.h + 6);
    expect(STRIP.y + STRIP.h).toBeLessThan(PANEL_H - 40 - 4);
  });

  it('puts each of the 16 cells under its step column, inside the window', () => {
    for (let i = 0; i < 16; i++) {
      const c = chainCellRect(i);
      const p = padRect(0, i);
      expect(c.x + c.w / 2).toBe(p.x + p.w / 2);
      expect(c.x).toBeGreaterThanOrEqual(CHAIN_WINDOW.x);
      expect(c.x + c.w).toBeLessThanOrEqual(CHAIN_WINDOW.x + CHAIN_WINDOW.w);
    }
  });

  it('has CHAIN and CLR in the label column, each hit only on itself', () => {
    const { chain, clr } = CHAIN_KEYS;
    expect(chain.x).toBe(LABEL_X);
    expect(clr.x + clr.w).toBe(LABEL_X + LABEL_W);
    expect(clr.x).toBeGreaterThan(chain.x + chain.w);
    expect(hitChainKey(chain.x + chain.w / 2, chain.y + chain.h / 2)).toBe('chain');
    expect(hitChainKey(clr.x + clr.w / 2, clr.y + clr.h / 2)).toBe('clr');
    expect(hitChainKey(chain.x + chain.w + 3, chain.y + 5)).toBeNull();
    expect(hitPad(chain.x + 10, chain.y + 10)).toBeNull();
  });
});

describe('export key', () => {
  it('sits between COPY and PLAY, clear of both, and is hit only on itself', () => {
    const e = EXPORT_BUTTON;
    expect(e.x).toBeGreaterThan(COPY_BUTTON.x + COPY_BUTTON.w + 10);
    expect(e.x + e.w).toBeLessThan(BUTTONS.play.x - 20);
    expect(hitExportButton(e.x + e.w / 2, e.y + e.h / 2)).toBe(true);
    expect(hitCopyButton(e.x + e.w / 2, e.y + e.h / 2)).toBe(false);
    expect(hitButton(e.x + e.w / 2, e.y + e.h / 2)).toBeNull();
    expect(hitExportButton(COPY_BUTTON.x + 5, COPY_BUTTON.y + 5)).toBe(false);
  });
});
