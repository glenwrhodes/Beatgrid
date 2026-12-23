/** Logical size of the front panel. Everything is drawn in these units. */
export const PANEL_W = 1280;
export const PANEL_H = 720;

/** Width of each wooden side cheek, in panel units. */
export const CHEEK_W = 46;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/* ---- Pad grid: 6 tracks × 16 steps, grouped in fours ---- */

export const GRID_ROWS = 6;
export const GRID_COLS = 16;
export const PAD_W = 50;
export const PAD_H = 40;
export const PAD_GAP = 8;
export const GROUP_GAP = 18;
export const ROW_GAP = 8;
export const GRID_X = 240;
export const GRID_Y = 286;
export const GRID_W = GRID_COLS * PAD_W + 12 * PAD_GAP + 3 * GROUP_GAP; // 950
export const GRID_H = GRID_ROWS * PAD_H + (GRID_ROWS - 1) * ROW_GAP; // 280

/** Track label plates sit to the left of each row. */
export const LABEL_X = 92;
export const LABEL_W = 128;

export function padRect(track: number, step: number): Rect {
  const group = Math.floor(step / 4);
  const x = GRID_X + step * PAD_W + (step - group) * PAD_GAP + group * GROUP_GAP;
  const y = GRID_Y + track * (PAD_H + ROW_GAP);
  return { x, y, w: PAD_W, h: PAD_H };
}

export function labelRect(track: number): Rect {
  const p = padRect(track, 0);
  return { x: LABEL_X, y: p.y, w: LABEL_W, h: PAD_H };
}

export interface PadHit {
  track: number;
  step: number;
}

/** Which pad is under a point in panel units, or null for gaps and outside. */
export function hitPad(x: number, y: number): PadHit | null {
  for (let track = 0; track < GRID_ROWS; track++) {
    for (let step = 0; step < GRID_COLS; step++) {
      if (contains(padRect(track, step), x, y)) return { track, step };
    }
  }
  return null;
}

/** Centre of the small running-light LED above each step column. */
export function stepLedCenter(step: number): { x: number; y: number } {
  const r = padRect(0, step);
  return { x: r.x + r.w / 2, y: GRID_Y - 13 };
}

/* ---- Transport buttons, top right ---- */

export type ButtonId = 'play' | 'stop';
export const BUTTON_W = 84;
export const BUTTON_H = 58;

export const BUTTONS: Record<ButtonId, Rect> = {
  play: { x: GRID_X + GRID_W - 2 * BUTTON_W - 12, y: 134, w: BUTTON_W, h: BUTTON_H },
  stop: { x: GRID_X + GRID_W - BUTTON_W, y: 134, w: BUTTON_W, h: BUTTON_H },
};

export function hitButton(x: number, y: number): ButtonId | null {
  for (const id of Object.keys(BUTTONS) as ButtonId[]) {
    if (contains(BUTTONS[id], x, y)) return id;
  }
  return null;
}

/* ---- Pattern buttons A–D, top middle ---- */

export const PATTERN_BUTTON_W = 52;
export const PATTERN_BUTTON_H = 44;
export const PATTERN_BUTTON_GAP = 8;
/** Left edge of A: in the gap between the swing knob and the transport, leaving room on the right. */
export const PATTERN_X = 540;
/** Vertically centred on the transport buttons. */
export const PATTERN_Y = 134 + (BUTTON_H - PATTERN_BUTTON_H) / 2;

export function patternButtonRect(slot: number): Rect {
  return {
    x: PATTERN_X + slot * (PATTERN_BUTTON_W + PATTERN_BUTTON_GAP),
    y: PATTERN_Y,
    w: PATTERN_BUTTON_W,
    h: PATTERN_BUTTON_H,
  };
}

/** Which pattern button (0 = A .. 3 = D) is under a point, or null. */
export function hitPatternButton(x: number, y: number, count = 4): number | null {
  for (let i = 0; i < count; i++) if (contains(patternButtonRect(i), x, y)) return i;
  return null;
}

/** COPY: right of D, a little apart from the letters, the same height. */
export const COPY_BUTTON: Rect = {
  x: PATTERN_X + 4 * (PATTERN_BUTTON_W + PATTERN_BUTTON_GAP) + 10,
  y: PATTERN_Y,
  w: 60,
  h: PATTERN_BUTTON_H,
};

export function hitCopyButton(x: number, y: number): boolean {
  return contains(COPY_BUTTON, x, y);
}

/** EXPORT: between COPY and the transport, the same height as the pattern keys. */
export const EXPORT_BUTTON: Rect = {
  x: COPY_BUTTON.x + COPY_BUTTON.w + 30,
  y: PATTERN_Y,
  w: 72,
  h: PATTERN_BUTTON_H,
};

export function hitExportButton(x: number, y: number): boolean {
  return contains(EXPORT_BUTTON, x, y);
}

/* ---- Tempo display and knobs, top left ---- */

/** The red seven-segment BPM window. */
export const DISPLAY: Rect = { x: GRID_X - 148, y: 134, w: 156, h: 58 };
export const DIGIT_W = 30;
export const DIGIT_H = 40;
export const DIGIT_PITCH = 42;

export type KnobId = 'tempo' | 'swing';
export const KNOB_R = 27;
export const KNOB_SPACING = 96;

export const KNOBS: Record<KnobId, { cx: number; cy: number }> = {
  tempo: { cx: DISPLAY.x + DISPLAY.w + 70, cy: DISPLAY.y + DISPLAY.h / 2 },
  swing: { cx: DISPLAY.x + DISPLAY.w + 70 + KNOB_SPACING, cy: DISPLAY.y + DISPLAY.h / 2 },
};

/** Which knob is under a point (with a little slack around the edge). */
export function hitKnob(x: number, y: number): KnobId | null {
  for (const id of Object.keys(KNOBS) as KnobId[]) {
    const k = KNOBS[id];
    if (Math.hypot(x - k.cx, y - k.cy) <= KNOB_R + 6) return id;
  }
  return null;
}

export function knobBounds(id: KnobId): Rect {
  const k = KNOBS[id];
  return { x: k.cx - KNOB_R, y: k.cy - KNOB_R, w: KNOB_R * 2, h: KNOB_R * 2 };
}

/* ---- Chain row, under the grid ---- */

/** Top of the chain row: just below the grid's well. */
export const CHAIN_Y = GRID_Y + GRID_H + 24;
export const CHAIN_H = 32;

export type ChainKeyId = 'chain' | 'clr';

/** CHAIN and CLR sit in the track-label column, so the window lines up with the pads. */
export const CHAIN_KEYS: Record<ChainKeyId, Rect> = {
  chain: { x: LABEL_X, y: CHAIN_Y, w: 74, h: CHAIN_H },
  clr: { x: LABEL_X + 82, y: CHAIN_Y, w: LABEL_W - 82, h: CHAIN_H },
};

export function hitChainKey(x: number, y: number): ChainKeyId | null {
  for (const id of Object.keys(CHAIN_KEYS) as ChainKeyId[]) if (contains(CHAIN_KEYS[id], x, y)) return id;
  return null;
}

/** The red window holding the chain, as wide as the pads. */
export const CHAIN_WINDOW: Rect = { x: GRID_X - 6, y: CHAIN_Y, w: GRID_W + 12, h: CHAIN_H };

/** Cell `i` of the chain window: directly under step column `i`, so 16 bars read like 16 steps. */
export function chainCellRect(i: number): Rect {
  const p = padRect(0, i);
  return { x: p.x, y: CHAIN_Y + 3, w: p.w, h: CHAIN_H - 6 };
}

/* ---- Debug view ---- */

/** The timing strip under the chain row, as wide as the pads. */
export const STRIP: Rect = { x: GRID_X, y: CHAIN_Y + CHAIN_H + 8, w: GRID_W, h: 42 };
/** Its label plate, lined up with the track labels. */
export const STRIP_LABEL: Rect = { x: LABEL_X, y: STRIP.y, w: LABEL_W, h: STRIP.h };

/**
 * X for a position measured in steps (2.5 = halfway from step 3 to step 4).
 * Whole numbers land on pad centres, so a straight tick sits under its pad
 * column, and a swung one slides right towards the next pad.
 */
export function stepX(pos: number): number {
  const p = Math.min(GRID_COLS, Math.max(0, pos));
  const k = Math.min(GRID_COLS - 1, Math.floor(p));
  const centre = (s: number) => {
    if (s >= GRID_COLS) {
      const last = padRect(0, GRID_COLS - 1);
      return last.x + last.w / 2 + PAD_W + PAD_GAP; // one pitch past the last pad
    }
    const r = padRect(0, s);
    return r.x + r.w / 2;
  };
  return centre(k) + (p - k) * (centre(k + 1) - centre(k));
}

/** Where the waveform picture goes inside a track's label plate (right of the short code). */
export function waveRect(track: number): Rect {
  const r = labelRect(track);
  return { x: r.x + 44, y: r.y + 5, w: r.w - 50, h: r.h - 10 };
}

export interface Fit {
  /** CSS pixel size of the canvas element. */
  cssWidth: number;
  cssHeight: number;
  /** Panel units → CSS pixels. */
  scale: number;
}

/**
 * Fit the fixed 16:9 panel inside a viewport, keeping its aspect ratio and
 * leaving `margin` CSS pixels on every side.
 */
export function fitPanel(viewportW: number, viewportH: number, margin = 24): Fit {
  const availW = Math.max(1, viewportW - margin * 2);
  const availH = Math.max(1, viewportH - margin * 2);
  const scale = Math.min(availW / PANEL_W, availH / PANEL_H);
  return {
    cssWidth: Math.round(PANEL_W * scale),
    cssHeight: Math.round(PANEL_H * scale),
    scale,
  };
}
