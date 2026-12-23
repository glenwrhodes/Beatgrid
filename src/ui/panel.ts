import { PATTERN_COUNT, PATTERN_NAMES, type KeyLook } from '../core/bank';
import { STEPS, TRACKS, type Pattern } from '../core/pattern';
import { KNOB_SWEEP, knobAngle, MAX_BPM, MIN_BPM } from '../core/tempo';
import { MAX_SWING, MIN_SWING } from '../core/timing';
import type { ChainCell } from '../core/chain';
import { displayText, drawDigit, SEGMENT_LETTER, segmentsFor, type DigitStyle } from './sevenSegment';
import {
  BUTTONS,
  CHAIN_KEYS,
  CHAIN_WINDOW,
  chainCellRect,
  type ChainKeyId,
  CHEEK_W,
  COPY_BUTTON,
  EXPORT_BUTTON,
  DIGIT_H,
  DIGIT_PITCH,
  DIGIT_W,
  DISPLAY,
  KNOB_R,
  KNOBS,
  type KnobId,
  GRID_H,
  GRID_W,
  GRID_X,
  GRID_Y,
  labelRect,
  padRect,
  patternButtonRect,
  PANEL_H,
  PANEL_W,
  stepLedCenter,
  stepX,
  STRIP,
  STRIP_LABEL,
  waveRect,
  type ButtonId,
  type PadHit,
  type Rect,
} from './layout';

/** The red display: the tempo, the swing while it is turned, or the export's progress. */
export type DisplayShows = 'tempo' | 'swing' | 'rendering' | 'exported' | 'error';

/** Everything the panel needs to know to draw one frame. */
export interface PanelView {
  pattern: Pattern;
  hover: PadHit | null;
  hoverButton: ButtonId | null;
  /** Button held down by the mouse right now. */
  pressed: ButtonId | null;
  playing: boolean;
  /** Step under the running light, or -1. */
  playhead: number;
  /** Hit flash per pad (track * 16 + step), 0..1. */
  flashes: Float32Array;
  bpm: number;
  /** Swing in percent, 50 (straight) to 75. */
  swing: number;
  /** What the red display is showing right now. */
  displayShows: DisplayShows;
  /** Bars in the last export (shown after it is saved). */
  exportBars: number;
  /** Where the running dash is while rendering (0–2). */
  chase: number;
  /** EXPORT pressed and the file is being rendered. */
  exporting: boolean;
  hoverExport: boolean;
  /** Knob under the pointer or being dragged. */
  activeKnob: KnobId | null;
  /** The debug overlay, or null when it is off. */
  debug: DebugView | null;
  /** How each pattern key A–D looks this frame (pressed in, cued, LED). */
  patternKeys: readonly KeyLook[];
  /** Pattern button under the pointer, or null. */
  hoverPattern: number | null;
  /** Per slot: does it have any steps in it. */
  patternsUsed: readonly boolean[];
  /** COPY pressed: the next letter pressed receives the pattern on the grid. */
  copyArmed: boolean;
  hoverCopy: boolean;
  /** Letter of the pattern on the grid (what COPY would copy). */
  gridLetter: string;
  /** The 16 cells of the chain window. */
  chainCells: readonly ChainCell[];
  /** Chain write mode: letter presses add to the chain. */
  chainWrite: boolean;
  hoverChainKey: ChainKeyId | null;
  /** Chain key held down by the mouse. */
  pressedChainKey: ChainKeyId | null;
  /** Chain cell of the bar being heard (lit), or null when no chain is playing. */
  chainCurrent: number | null;
}

export interface DebugView {
  /** Per step: how late it lands against the straight grid, in seconds. */
  offsets: number[];
  /** 'scheduled' = measured from the scheduler's real step times; 'predicted' = from the swing rule. */
  source: 'scheduled' | 'predicted';
  /** Length of one step at the current tempo, seconds. */
  stepDur: number;
  swing: number;
  /** Where now is in the bar, in steps, or null when stopped. */
  cursor: number | null;
  /** Waveform per track, or null while they are still being rendered. */
  waves: WavePicture[] | null;
}

export interface WavePicture {
  min: Float32Array;
  max: Float32Array;
  /** How long the sound lasts: the picture's width in time. */
  seconds: number;
}

const FACE_X = CHEEK_W;
const FACE_W = PANEL_W - CHEEK_W * 2;
const HEADER_H = 96;
const FOOTER_H = 40;

export const COPYRIGHT = '© 2026 Tiny Moosh Games Inc.';

/** Small deterministic PRNG so the textures look the same on every load. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let faceTexture: HTMLCanvasElement | null = null;
let woodTexture: HTMLCanvasElement | null = null;

/** Brushed aluminium: a grey gradient with fine horizontal streaks. */
function brushedMetal(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = FACE_W;
  c.height = PANEL_H;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, PANEL_H);
  grad.addColorStop(0, '#c9cbcd');
  grad.addColorStop(0.5, '#b4b7ba');
  grad.addColorStop(1, '#a3a6a9');
  g.fillStyle = grad;
  g.fillRect(0, 0, FACE_W, PANEL_H);
  const r = rng(7);
  for (let i = 0; i < 2600; i++) {
    const y = r() * PANEL_H;
    const x = r() * FACE_W - 200;
    const len = 120 + r() * 600;
    const light = r() > 0.5;
    g.strokeStyle = light ? `rgba(255,255,255,${0.04 + r() * 0.08})` : `rgba(0,0,0,${0.03 + r() * 0.06})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y + 0.5);
    g.lineTo(x + len, y + 0.5);
    g.stroke();
  }
  return c;
}

/** Walnut side cheek: vertical grain with a few darker bands. */
function walnut(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CHEEK_W;
  c.height = PANEL_H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5a3520';
  g.fillRect(0, 0, CHEEK_W, PANEL_H);
  const r = rng(42);
  for (let i = 0; i < 70; i++) {
    const x = r() * CHEEK_W;
    const w = 0.6 + r() * 2.2;
    const wobble = 1 + r() * 3;
    const phase = r() * Math.PI * 2;
    g.strokeStyle = r() > 0.35 ? `rgba(30,14,6,${0.15 + r() * 0.3})` : `rgba(140,90,55,${0.1 + r() * 0.2})`;
    g.lineWidth = w;
    g.beginPath();
    for (let y = 0; y <= PANEL_H; y += 12) {
      const xx = x + Math.sin(y / 90 + phase) * wobble;
      if (y === 0) g.moveTo(xx, y);
      else g.lineTo(xx, y);
    }
    g.stroke();
  }
  // Rounded-edge shading.
  const shade = g.createLinearGradient(0, 0, CHEEK_W, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.45)');
  shade.addColorStop(0.25, 'rgba(255,220,180,0.08)');
  shade.addColorStop(0.75, 'rgba(0,0,0,0.05)');
  shade.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = shade;
  g.fillRect(0, 0, CHEEK_W, PANEL_H);
  return c;
}

function screw(g: CanvasRenderingContext2D, x: number, y: number, angle: number): void {
  const r = 7;
  const grad = g.createRadialGradient(x - 2, y - 2, 1, x, y, r);
  grad.addColorStop(0, '#f2f2f2');
  grad.addColorStop(0.6, '#9a9da0');
  grad.addColorStop(1, '#55585b');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 1;
  g.stroke();
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.strokeStyle = '#3a3c3e';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-r + 2, 0);
  g.lineTo(r - 2, 0);
  g.stroke();
  g.restore();
}

function header(g: CanvasRenderingContext2D): void {
  // Dark anodised strip across the top.
  const grad = g.createLinearGradient(0, 0, 0, HEADER_H);
  grad.addColorStop(0, '#2b2d30');
  grad.addColorStop(1, '#1a1b1d');
  g.fillStyle = grad;
  g.fillRect(FACE_X, 0, FACE_W, HEADER_H);
  // Bevel line under it.
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(FACE_X, HEADER_H, FACE_W, 1);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(FACE_X, HEADER_H + 1, FACE_W, 2);

  // Orange accent stripe.
  g.fillStyle = '#e8641c';
  g.fillRect(FACE_X, HEADER_H - 8, FACE_W, 4);

  // Logo.
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = '800 54px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#f1eee8';
  const logoX = FACE_X + 48;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowOffsetY = 2;
  g.shadowBlur = 2;
  g.fillText('BEATGRID', logoX, 66);
  g.restore();
  const logoW = g.measureText('BEATGRID').width;

  g.font = '600 14px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#e8641c';
  g.fillText('BG-16', logoX + logoW + 18, 44);
  g.fillStyle = '#9fa3a8';
  g.fillText('RHYTHM SYNTHESIZER', logoX + logoW + 18, 64);

  g.textAlign = 'right';
  g.font = '600 13px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#9fa3a8';
  g.fillText('16-STEP  ·  6 VOICES  ·  SWING  ·  PATTERN CHAIN', FACE_X + FACE_W - 48, 56);
}

function footer(g: CanvasRenderingContext2D): void {
  const y = PANEL_H - FOOTER_H;
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(FACE_X, y, FACE_W, 1);
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fillRect(FACE_X, y + 1, FACE_W, 1);

  g.textBaseline = 'middle';
  g.font = '600 12px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#4a4d51';
  g.textAlign = 'left';
  g.fillText('BEATGRID BG-16', FACE_X + 48, y + FOOTER_H / 2 + 1);
  g.textAlign = 'right';
  g.fillText(COPYRIGHT, FACE_X + FACE_W - 48, y + FOOTER_H / 2 + 1);
}

function roundRect(g: CanvasRenderingContext2D, r: Rect, radius: number): void {
  g.beginPath();
  g.roundRect(r.x, r.y, r.w, r.h, radius);
}

const GROUP_COLORS = ['#e8641c', '#e6dfcc', '#e8641c', '#e6dfcc'];

/** Recessed well behind the pads, the colour bands and step numbers. */
function gridChrome(g: CanvasRenderingContext2D): void {
  const well: Rect = { x: GRID_X - 16, y: GRID_Y - 66, w: GRID_W + 32, h: GRID_H + 82 };
  roundRect(g, well, 10);
  g.fillStyle = 'rgba(20,22,24,0.16)';
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(well.x + 8, well.y + well.h, well.w - 16, 1);

  // Colour band over each group of four steps, then the step numbers.
  for (let group = 0; group < 4; group++) {
    const a = padRect(0, group * 4);
    const b = padRect(0, group * 4 + 3);
    g.fillStyle = GROUP_COLORS[group];
    g.beginPath();
    g.roundRect(a.x, GRID_Y - 54, b.x + b.w - a.x, 5, 2);
    g.fill();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let s = 0; s < STEPS; s++) {
    const r = padRect(0, s);
    const beat = s % 4 === 0;
    g.font = `${beat ? 800 : 600} 13px "Helvetica Neue", Arial, sans-serif`;
    g.fillStyle = beat ? '#1f2022' : '#55585c';
    g.fillText(String(s + 1), r.x + r.w / 2, GRID_Y - 34);
  }
}

/** Small round LED with a dark bezel. `level` 0 = off, 1 = fully lit. */
function led(g: CanvasRenderingContext2D, cx: number, cy: number, radius: number, level: number, hue: 'red' | 'green'): void {
  g.beginPath();
  g.arc(cx, cy, radius + 1.8, 0, Math.PI * 2);
  g.fillStyle = '#151515';
  g.fill();
  g.beginPath();
  g.arc(cx, cy, radius, 0, Math.PI * 2);
  const grad = g.createRadialGradient(cx - 1, cy - 1, 0.5, cx, cy, radius);
  if (level <= 0) {
    grad.addColorStop(0, hue === 'red' ? '#7a2a20' : '#2f5a30');
    grad.addColorStop(1, hue === 'red' ? '#3a0f0b' : '#0f2a10');
    g.fillStyle = grad;
    g.fill();
    return;
  }
  g.save();
  g.shadowColor = hue === 'red' ? `rgba(255,60,30,${0.6 + 0.4 * level})` : `rgba(80,255,110,${0.6 + 0.4 * level})`;
  g.shadowBlur = 8 + 10 * level;
  grad.addColorStop(0, '#fff6e6');
  grad.addColorStop(0.4, hue === 'red' ? '#ff5a2a' : '#6dff7c');
  grad.addColorStop(1, hue === 'red' ? '#d42410' : '#1fae35');
  g.fillStyle = grad;
  g.fill();
  g.restore();
}

function trackLabel(g: CanvasRenderingContext2D, track: number): void {
  const r = labelRect(track);
  roundRect(g, r, 5);
  const grad = g.createLinearGradient(0, r.y, 0, r.y + r.h);
  grad.addColorStop(0, '#2c2e31');
  grad.addColorStop(1, '#1b1c1e');
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.stroke();

  const t = TRACKS[track];
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.font = '800 18px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#e8641c';
  g.fillText(t.short, r.x + 12, r.y + r.h / 2 + 1);
  g.font = '700 12px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#e6e2d8';
  g.fillText(t.name, r.x + 50, r.y + r.h / 2 + 1);
}

interface PadLook {
  on: boolean;
  hover: boolean;
  /** Under the running light. */
  current: boolean;
  /** Hit flash, 0..1. */
  flash: number;
}

/** One rubber pad with its LED. */
function pad(g: CanvasRenderingContext2D, r: Rect, look: PadLook): void {
  const { on, hover, current, flash } = look;
  // Drop shadow under the rubber.
  g.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(g, { x: r.x, y: r.y + 3, w: r.w, h: r.h }, 7);
  g.fill();

  // Rubber body.
  const body = g.createLinearGradient(0, r.y, 0, r.y + r.h);
  if (on) {
    body.addColorStop(0, '#6b5a50');
    body.addColorStop(1, '#3d3029');
  } else {
    body.addColorStop(0, '#4b4d51');
    body.addColorStop(1, '#2c2d30');
  }
  roundRect(g, r, 7);
  g.fillStyle = body;
  g.fill();

  // Backlight glow from a lit LED.
  if (on) {
    const glow = g.createRadialGradient(r.x + r.w / 2, r.y + 12, 2, r.x + r.w / 2, r.y + 12, r.w * 0.75);
    glow.addColorStop(0, 'rgba(255,90,40,0.55)');
    glow.addColorStop(1, 'rgba(255,90,40,0)');
    g.save();
    roundRect(g, r, 7);
    g.clip();
    g.fillStyle = glow;
    g.fillRect(r.x, r.y, r.w, r.h);
    g.restore();
  }

  // The column under the running light is a touch brighter.
  if (current) {
    roundRect(g, r, 7);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.fill();
  }

  // Hit flash: the whole pad lights up hot and fades.
  if (flash > 0) {
    roundRect(g, r, 7);
    g.fillStyle = `rgba(255,140,70,${0.55 * flash})`;
    g.fill();
  }

  if (hover) {
    roundRect(g, r, 7);
    g.fillStyle = 'rgba(255,255,255,0.09)';
    g.fill();
  }

  // Soft top highlight and edge.
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.fillRect(r.x + 6, r.y + 1, r.w - 12, 1);
  roundRect(g, r, 7);
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.lineWidth = 1;
  g.stroke();

  led(g, r.x + r.w / 2, r.y + 12, 4.2 + 0.8 * flash, on ? 0.7 + 0.3 * flash : 0, 'red');
}

/* ---- Transport buttons ---- */

function transportLabels(g: CanvasRenderingContext2D): void {
  const play = BUTTONS.play;
  const stop = BUTTONS.stop;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 11px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#3a3d41';
  g.fillText('PLAY', play.x + play.w / 2, play.y + play.h + 16);
  g.fillText('STOP', stop.x + stop.w / 2, stop.y + stop.h + 16);
  g.font = '700 10px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#5c6066';
  g.fillText('TRANSPORT  ·  SPACE', (play.x + stop.x + stop.w) / 2, play.y - 14);
}

/** A cream plastic key with its shadow. Returns where its face is drawn (lower when pressed). */
function keyBody(g: CanvasRenderingContext2D, base: Rect, pressed: boolean, hover: boolean): Rect {
  const sink = pressed ? 2 : 0;
  const r: Rect = { x: base.x, y: base.y + sink, w: base.w, h: base.h };

  g.fillStyle = 'rgba(0,0,0,0.4)';
  roundRect(g, { x: base.x, y: base.y + 4, w: base.w, h: base.h }, 8);
  g.fill();

  const body = g.createLinearGradient(0, r.y, 0, r.y + r.h);
  body.addColorStop(0, pressed ? '#d9d2bf' : '#efe9d9');
  body.addColorStop(1, pressed ? '#b9b19c' : '#cfc7b1');
  roundRect(g, r, 8);
  g.fillStyle = body;
  g.fill();
  if (hover) {
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.fillRect(r.x + 8, r.y + 1, r.w - 16, 1);
  roundRect(g, r, 8);
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 1;
  g.stroke();
  return r;
}

function button(g: CanvasRenderingContext2D, id: ButtonId, pressed: boolean, hover: boolean, lit: boolean): void {
  const r = keyBody(g, BUTTONS[id], pressed, hover);

  // Icon.
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2 + 3;
  g.fillStyle = '#26282b';
  g.beginPath();
  if (id === 'play') {
    g.moveTo(cx - 8, cy - 11);
    g.lineTo(cx + 12, cy);
    g.lineTo(cx - 8, cy + 11);
    g.closePath();
  } else {
    g.rect(cx - 9, cy - 9, 18, 18);
  }
  g.fill();

  if (id === 'play') led(g, r.x + 13, r.y + 12, 3.6, lit ? 1 : 0, 'green');
}

/* ---- Pattern buttons A–D ---- */

/** Caption over the letters. While COPY is armed it says what goes where. */
function patternCaption(g: CanvasRenderingContext2D, copyArmed: boolean, chainWrite: boolean, gridLetter: string): void {
  const a = patternButtonRect(0);
  const d = patternButtonRect(PATTERN_COUNT - 1);
  const x = (a.x + d.x + d.w) / 2;
  if (!copyArmed && !chainWrite) {
    smallLabel(g, 'PATTERN  ·  1–4', x, a.y - 21);
    return;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 11px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#d4520f';
  g.fillText(copyArmed ? `COPY ${gridLetter} TO…  1–4` : 'ADD TO CHAIN…  1–4', x, a.y - 21);
}

/** Static: the COPY key's name underneath, like PLAY and STOP. */
function copyLabel(g: CanvasRenderingContext2D): void {
  const c = COPY_BUTTON;
  smallLabel(g, 'COPY  ·  C', c.x + c.w / 2, c.y + c.h + 15, true);
}

/** Static: the EXPORT key's name underneath. */
function exportLabel(g: CanvasRenderingContext2D): void {
  const e = EXPORT_BUTTON;
  smallLabel(g, 'EXPORT  ·  E', e.x + e.w / 2, e.y + e.h + 15, true);
}

/** EXPORT: an arrow down into a tray. Pushed in with its LED lit while the file renders. */
function exportKey(g: CanvasRenderingContext2D, busy: boolean, hover: boolean): void {
  const r = keyBody(g, EXPORT_BUTTON, busy, hover);
  const cx = r.x + r.w / 2 + 5;
  const cy = r.y + r.h / 2 + 1;
  g.strokeStyle = busy ? '#e8641c' : '#26282b';
  g.fillStyle = g.strokeStyle;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(cx, cy - 10);
  g.lineTo(cx, cy + 2);
  g.stroke();
  g.beginPath();
  g.moveTo(cx - 6, cy - 1);
  g.lineTo(cx, cy + 6);
  g.lineTo(cx + 6, cy - 1);
  g.closePath();
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#26282b';
  g.beginPath();
  g.moveTo(cx - 10, cy + 4);
  g.lineTo(cx - 10, cy + 9);
  g.lineTo(cx + 10, cy + 9);
  g.lineTo(cx + 10, cy + 4);
  g.stroke();
  led(g, r.x + 11, r.y + 11, 3.4, busy ? 1 : 0, 'red');
}

/** COPY: two overlapping sheets. Stays pushed in with its LED lit while armed. */
function copyKey(g: CanvasRenderingContext2D, armed: boolean, hover: boolean): void {
  const r = keyBody(g, COPY_BUTTON, armed, hover);
  const cx = r.x + r.w / 2 + 4;
  const cy = r.y + r.h / 2 + 2;
  g.lineWidth = 2;
  g.strokeStyle = '#26282b';
  g.strokeRect(cx - 9, cy - 9, 12, 14);
  g.fillStyle = armed ? '#e8641c' : '#26282b';
  g.fillRect(cx - 3, cy - 4, 12, 14);
  led(g, r.x + 11, r.y + 11, 3.4, armed ? 1 : 0, 'red');
}

/**
 * One pattern key. The one on the grid stays pushed in with its LED lit; a
 * cued one blinks its LED and letter in time until its bar starts. A small
 * dot under the letter shows a slot that has steps in it.
 */
function patternButton(g: CanvasRenderingContext2D, slot: number, look: KeyLook, hover: boolean, hasSteps: boolean): void {
  const r = keyBody(g, patternButtonRect(slot), look.selected, hover);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 20px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = look.cued && look.led ? '#e8641c' : '#26282b';
  g.fillText(PATTERN_NAMES[slot], r.x + r.w / 2 + 4, r.y + r.h / 2 + 2);
  led(g, r.x + 11, r.y + 11, 3.4, look.led ? 1 : 0, 'red');
  if (hasSteps) {
    g.fillStyle = '#e8641c';
    g.beginPath();
    g.arc(r.x + r.w / 2 + 4, r.y + r.h - 7, 2, 0, Math.PI * 2);
    g.fill();
  }
}

/* ---- Chain row ---- */

const CHAIN_DIGIT: DigitStyle = {
  w: 15,
  h: 22,
  t: 3.6,
  slant: 2,
  on: '#ff3b1f',
  off: 'rgba(255,50,25,0.08)',
  glow: 'rgba(255,50,20,0.9)',
};

/** Static: the chain window's bezel and dark glass, and faint bar numbers' group marks. */
function chainChrome(g: CanvasRenderingContext2D): void {
  const w = CHAIN_WINDOW;
  roundRect(g, { x: w.x - 4, y: w.y - 4, w: w.w + 8, h: w.h + 8 }, 8);
  g.fillStyle = '#26282b';
  g.fill();
  roundRect(g, w, 5);
  const glass = g.createLinearGradient(0, w.y, 0, w.y + w.h);
  glass.addColorStop(0, '#0b0302');
  glass.addColorStop(1, '#1a0705');
  g.fillStyle = glass;
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(w.x - 2, w.y + w.h + 5, w.w + 4, 1);
  // A faint divider between each group of four bars, like the pad groups.
  for (const i of [4, 8, 12]) {
    const a = chainCellRect(i - 1);
    const b = chainCellRect(i);
    const x = Math.round((a.x + a.w + b.x) / 2) + 0.5;
    g.fillStyle = 'rgba(255,80,40,0.14)';
    g.fillRect(x - 0.5, w.y + 6, 1, w.h - 12);
  }
}

/** One cell: a pattern letter, the write cursor, or unlit segments. The playing cell glows. */
function chainCell(g: CanvasRenderingContext2D, i: number, cell: ChainCell, current: boolean): void {
  const r = chainCellRect(i);
  if (current) {
    g.save();
    roundRect(g, { x: r.x + 4, y: r.y, w: r.w - 8, h: r.h }, 4);
    const glow = g.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, 1, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.6);
    glow.addColorStop(0, 'rgba(255,80,30,0.42)');
    glow.addColorStop(1, 'rgba(255,80,30,0.10)');
    g.fillStyle = glow;
    g.fill();
    g.shadowColor = 'rgba(255,70,20,0.9)';
    g.shadowBlur = 6;
    g.fillStyle = '#ff6a2a';
    g.fillRect(r.x + 9, r.y + r.h - 2, r.w - 18, 2);
    g.restore();
  }
  const ch = cell.slot !== null ? SEGMENT_LETTER['ABCD'[cell.slot]] : cell.cursor ? '_' : ' ';
  const x = r.x + (r.w - CHAIN_DIGIT.w) / 2 - CHAIN_DIGIT.slant / 2;
  const y = r.y + (r.h - CHAIN_DIGIT.h) / 2;
  drawDigit(g, x, y, segmentsFor(ch), CHAIN_DIGIT);
}

/** CHAIN (write mode, LED) and CLR: small cream keys with their names on them. */
function chainKey(g: CanvasRenderingContext2D, id: ChainKeyId, down: boolean, hover: boolean): void {
  const r = keyBody(g, CHAIN_KEYS[id], down, hover);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 11px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#26282b';
  const lx = id === 'chain' ? r.x + r.w / 2 + 7 : r.x + r.w / 2;
  g.fillText(id === 'chain' ? 'CHAIN' : 'CLR', lx, r.y + r.h / 2 + 1);
  if (id === 'chain') led(g, r.x + 11, r.y + r.h / 2, 3.4, down ? 1 : 0, 'red');
}

function drawChain(g: CanvasRenderingContext2D, view: PanelView): void {
  for (let i = 0; i < view.chainCells.length; i++) chainCell(g, i, view.chainCells[i], view.chainCurrent === i);
  chainKey(g, 'chain', view.chainWrite, view.hoverChainKey === 'chain');
  chainKey(g, 'clr', view.pressedChainKey === 'clr', view.hoverChainKey === 'clr');
  // Glass reflection over the cells.
  const w = CHAIN_WINDOW;
  g.save();
  roundRect(g, w, 5);
  g.clip();
  const glass = g.createLinearGradient(0, w.y, 0, w.y + w.h);
  glass.addColorStop(0, 'rgba(255,255,255,0.08)');
  glass.addColorStop(0.45, 'rgba(255,255,255,0.02)');
  glass.addColorStop(0.46, 'rgba(255,255,255,0)');
  g.fillStyle = glass;
  g.fillRect(w.x, w.y, w.w, w.h);
  g.restore();
}

/* ---- Tempo display and knob ---- */

const DIGIT_STYLE: DigitStyle = {
  w: DIGIT_W,
  h: DIGIT_H,
  t: 6,
  slant: 4,
  on: '#ff3b1f',
  off: 'rgba(255,50,25,0.09)',
  glow: 'rgba(255,50,20,0.9)',
};

function smallLabel(g: CanvasRenderingContext2D, text: string, x: number, y: number, strong = false): void {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = strong ? '800 11px "Helvetica Neue", Arial, sans-serif' : '700 10px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = strong ? '#3a3d41' : '#5c6066';
  g.fillText(text, x, y);
}

/** Static part: the display's black window, the knob's scale and the labels. */
function tempoChrome(g: CanvasRenderingContext2D): void {
  const d = DISPLAY;
  // Bezel and dark window.
  roundRect(g, { x: d.x - 4, y: d.y - 4, w: d.w + 8, h: d.h + 8 }, 8);
  g.fillStyle = '#26282b';
  g.fill();
  roundRect(g, d, 5);
  const win = g.createLinearGradient(0, d.y, 0, d.y + d.h);
  win.addColorStop(0, '#0b0302');
  win.addColorStop(1, '#1a0705');
  g.fillStyle = win;
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(d.x - 2, d.y + d.h + 5, d.w + 4, 1);

  knobScale(g, 'tempo', String(MIN_BPM), String(MAX_BPM), 'TEMPO');
  knobScale(g, 'swing', `${MIN_SWING}%`, `${MAX_SWING}%`, 'SWING');
}

/** Ticks round a knob's sweep, its end values, and its name underneath. */
function knobScale(g: CanvasRenderingContext2D, id: KnobId, minText: string, maxText: string, name: string): void {
  const k = KNOBS[id];
  const d = DISPLAY;
  g.strokeStyle = '#4a4d51';
  g.lineWidth = 1.5;
  for (let i = 0; i <= 10; i++) {
    const a = -KNOB_SWEEP + (i / 10) * 2 * KNOB_SWEEP;
    const r0 = KNOB_R + 5;
    const r1 = KNOB_R + (i % 5 === 0 ? 11 : 8);
    g.beginPath();
    g.moveTo(k.cx + Math.sin(a) * r0, k.cy - Math.cos(a) * r0);
    g.lineTo(k.cx + Math.sin(a) * r1, k.cy - Math.cos(a) * r1);
    g.stroke();
  }
  g.font = '700 9px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#5c6066';
  g.textBaseline = 'middle';
  const end = KNOB_R + 17;
  g.textAlign = 'right';
  g.fillText(minText, k.cx + Math.sin(-KNOB_SWEEP) * end + 4, k.cy - Math.cos(-KNOB_SWEEP) * end + 4);
  g.textAlign = 'left';
  g.fillText(maxText, k.cx + Math.sin(KNOB_SWEEP) * end - 4, k.cy - Math.cos(KNOB_SWEEP) * end + 4);
  smallLabel(g, name, k.cx, d.y + d.h + 16, true);
}

/** What the display says for each state: the label above it and its three characters. */
export function displayContent(
  view: Pick<PanelView, 'displayShows' | 'swing' | 'bpm' | 'exportBars' | 'chase'>,
): { label: string; text: string } {
  switch (view.displayShows) {
    case 'swing':
      return { label: 'SWING  ·  %', text: displayText(view.swing, 3) };
    case 'rendering':
      // A dash running across the digits.
      return { label: 'EXPORT  ·  RENDERING', text: ['-  ', ' - ', '  -'][view.chase % 3] };
    case 'exported':
      return { label: 'SAVED  ·  BARS', text: displayText(view.exportBars, 3) };
    case 'error':
      return { label: 'EXPORT FAILED', text: 'Err' };
    default:
      return { label: 'TEMPO  ·  BPM', text: displayText(view.bpm, 3) };
  }
}

/** The red display: the tempo, the swing while its knob is turned, or the export's progress. */
function display(g: CanvasRenderingContext2D, view: PanelView): void {
  const d = DISPLAY;
  const { label, text } = displayContent(view);
  // The label above says what is showing (drawn over the metal, so it lives
  // in the dynamic layer).
  smallLabel(g, label, d.x + d.w / 2, d.y - 14);
  const total = 2 * DIGIT_PITCH + DIGIT_W;
  const x0 = d.x + (d.w - total) / 2 - DIGIT_STYLE.slant / 2;
  const y0 = d.y + (d.h - DIGIT_H) / 2;
  for (let i = 0; i < text.length; i++) drawDigit(g, x0 + i * DIGIT_PITCH, y0, segmentsFor(text[i]), DIGIT_STYLE);
  // Glass reflection over the digits.
  g.save();
  roundRect(g, d, 5);
  g.clip();
  const glass = g.createLinearGradient(0, d.y, 0, d.y + d.h);
  glass.addColorStop(0, 'rgba(255,255,255,0.10)');
  glass.addColorStop(0.45, 'rgba(255,255,255,0.03)');
  glass.addColorStop(0.46, 'rgba(255,255,255,0)');
  g.fillStyle = glass;
  g.fillRect(d.x, d.y, d.w, d.h);
  g.restore();
}

/** A rotary knob: knurled skirt, grey cap, orange pointer. `angle` 0 = up. */
function knob(g: CanvasRenderingContext2D, cx: number, cy: number, angle: number, active: boolean): void {
  const R = KNOB_R;
  // Shadow.
  g.beginPath();
  g.arc(cx + 1, cy + 4, R + 1, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fill();
  // Skirt.
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  const skirt = g.createLinearGradient(0, cy - R, 0, cy + R);
  skirt.addColorStop(0, '#3b3d40');
  skirt.addColorStop(1, '#141516');
  g.fillStyle = skirt;
  g.fill();
  // Knurling turns with the knob.
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 1;
  for (let i = 0; i < 30; i++) {
    const a = angle + (i / 30) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.sin(a) * (R - 5), cy - Math.cos(a) * (R - 5));
    g.lineTo(cx + Math.sin(a) * (R - 1), cy - Math.cos(a) * (R - 1));
    g.stroke();
  }
  // Cap.
  const cr = R * 0.7;
  g.beginPath();
  g.arc(cx, cy, cr, 0, Math.PI * 2);
  const cap = g.createRadialGradient(cx - cr * 0.4, cy - cr * 0.5, 1, cx, cy, cr);
  cap.addColorStop(0, active ? '#8a8e93' : '#7a7e83');
  cap.addColorStop(0.6, '#45484c');
  cap.addColorStop(1, '#2b2d30');
  g.fillStyle = cap;
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.stroke();
  // Pointer.
  g.strokeStyle = '#ff7a2e';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx + Math.sin(angle) * cr * 0.25, cy - Math.cos(angle) * cr * 0.25);
  g.lineTo(cx + Math.sin(angle) * (R - 3), cy - Math.cos(angle) * (R - 3));
  g.stroke();
  g.lineCap = 'butt';
}

/** Everything that never changes: drawn once into a cached layer. */
export function drawStatic(g: CanvasRenderingContext2D): void {
  faceTexture ??= brushedMetal();
  woodTexture ??= walnut();

  g.clearRect(0, 0, PANEL_W, PANEL_H);

  // Metal face.
  g.drawImage(faceTexture, FACE_X, 0);

  // Wooden cheeks.
  g.drawImage(woodTexture, 0, 0);
  g.drawImage(woodTexture, PANEL_W - CHEEK_W, 0);

  // Shadow where the cheeks meet the face.
  for (const [x, dir] of [[FACE_X, 1], [FACE_X + FACE_W, -1]] as const) {
    const s = g.createLinearGradient(x, 0, x + 14 * dir, 0);
    s.addColorStop(0, 'rgba(0,0,0,0.45)');
    s.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = s;
    g.fillRect(dir > 0 ? x : x - 14, 0, 14, PANEL_H);
  }

  header(g);
  footer(g);
  gridChrome(g);
  for (let t = 0; t < TRACKS.length; t++) trackLabel(g, t);
  transportLabels(g);
  copyLabel(g);
  exportLabel(g);
  chainChrome(g);
  tempoChrome(g);

  // Corner screws on the metal face.
  const sx = [FACE_X + 20, FACE_X + FACE_W - 20];
  const sy = [HEADER_H + 22, PANEL_H - FOOTER_H - 22];
  let a = 0.3;
  for (const x of sx) for (const y of sy) screw(g, x, y, (a += 0.9));
}

/** Everything that changes: pads, running light, buttons. Drawn every frame. */
export function drawDynamic(g: CanvasRenderingContext2D, view: PanelView): void {
  for (let s = 0; s < STEPS; s++) {
    const c = stepLedCenter(s);
    led(g, c.x, c.y, 3.6, view.playhead === s ? 1 : 0, 'red');
  }
  for (let t = 0; t < TRACKS.length; t++) {
    for (let s = 0; s < STEPS; s++) {
      pad(g, padRect(t, s), {
        on: view.pattern[t][s],
        hover: view.hover !== null && view.hover.track === t && view.hover.step === s,
        current: view.playhead === s,
        flash: view.flashes[t * STEPS + s] ?? 0,
      });
    }
  }
  button(g, 'play', view.playing, view.hoverButton === 'play', view.playing);
  button(g, 'stop', view.pressed === 'stop', view.hoverButton === 'stop', false);
  for (let i = 0; i < PATTERN_COUNT; i++) {
    patternButton(g, i, view.patternKeys[i], view.hoverPattern === i, view.patternsUsed[i] ?? false);
  }
  patternCaption(g, view.copyArmed, view.chainWrite, view.gridLetter);
  drawChain(g, view);
  copyKey(g, view.copyArmed, view.hoverCopy);
  display(g, view);
  exportKey(g, view.exporting, view.hoverExport);
  const tk = KNOBS.tempo;
  knob(g, tk.cx, tk.cy, knobAngle(view.bpm, MIN_BPM, MAX_BPM), view.activeKnob === 'tempo');
  const sk = KNOBS.swing;
  knob(g, sk.cx, sk.cy, knobAngle(view.swing, MIN_SWING, MAX_SWING), view.activeKnob === 'swing');
  if (view.debug) drawDebug(g, view.debug);
}

/* ---- Debug view ---- */

const SCOPE_BG = '#0b0d0d';
const TICK = '#ff7a2e';

function drawDebug(g: CanvasRenderingContext2D, d: DebugView): void {
  // Waveform pictures over the name half of each track label.
  for (let t = 0; t < TRACKS.length; t++) waveform(g, waveRect(t), d.waves?.[t] ?? null);
  timingLabel(g, d);
  timingStrip(g, d);
  // Say so in the footer, so a viewer knows what they are looking at.
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 11px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#e8641c';
  g.fillText('DEBUG VIEW  ·  PRESS D', PANEL_W / 2, PANEL_H - 19);
}

function waveform(g: CanvasRenderingContext2D, r: Rect, w: WavePicture | null): void {
  roundRect(g, r, 3);
  g.fillStyle = SCOPE_BG;
  g.fill();
  const mid = r.y + r.h / 2;
  g.fillStyle = 'rgba(255,255,255,0.08)';
  g.fillRect(r.x + 2, mid, r.w - 4, 1);
  if (!w) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '600 8px "Helvetica Neue", Arial, sans-serif';
    g.fillStyle = '#5c6066';
    g.fillText('rendering…', r.x + r.w / 2, mid);
    return;
  }
  // One vertical line per column from min to max; full scale is the box height.
  const half = r.h / 2 - 2;
  const n = w.min.length;
  g.strokeStyle = 'rgba(255,138,61,0.9)';
  g.lineWidth = 1;
  g.beginPath();
  for (let c = 0; c < n; c++) {
    const x = r.x + 2 + ((c + 0.5) * (r.w - 4)) / n;
    g.moveTo(x, mid - Math.max(0.5, w.max[c] * half));
    g.lineTo(x, mid - Math.min(-0.5, w.min[c] * half));
  }
  g.stroke();
  // Each picture has its own time scale, so say how long it is.
  g.textAlign = 'right';
  g.textBaseline = 'top';
  g.font = '700 7px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = 'rgba(230,226,216,0.75)';
  g.fillText(`${Math.round(w.seconds * 1000)} ms`, r.x + r.w - 3, r.y + 2);
}

function timingLabel(g: CanvasRenderingContext2D, d: DebugView): void {
  const r = STRIP_LABEL;
  roundRect(g, r, 5);
  const grad = g.createLinearGradient(0, r.y, 0, r.y + r.h);
  grad.addColorStop(0, '#2c2e31');
  grad.addColorStop(1, '#1b1c1e');
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.stroke();
  const late = Math.max(...d.offsets) * 1000;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = '800 12px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#e8641c';
  g.fillText('TIMING', r.x + 10, r.y + 10);
  g.font = '700 10px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#e6e2d8';
  g.fillText(`SWING ${d.swing}%  ·  +${late.toFixed(1)} ms`, r.x + 10, r.y + 22);
  g.font = '700 8px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = d.source === 'scheduled' ? '#6dff7c' : '#8a8e93';
  g.fillText(d.source === 'scheduled' ? '● SCHEDULED TIMES' : '○ PREDICTED (STOPPED)', r.x + 10, r.y + 34);
}

/** X on the strip for a step plus its offset. */
function tickX(step: number, offset: number, stepDur: number): number {
  return stepX(step + offset / stepDur);
}

function timingStrip(g: CanvasRenderingContext2D, d: DebugView): void {
  const s = STRIP;
  // From half a step before step 1 to just past the latest a swung step 16
  // can land (half a step late), short of the corner screw.
  const x0 = stepX(0) - (stepX(1) - stepX(0)) / 2;
  const x1 = stepX(STEPS - 0.5) + 10;
  const win: Rect = { x: x0, y: s.y, w: x1 - x0, h: s.h };
  roundRect(g, win, 5);
  g.fillStyle = SCOPE_BG;
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.stroke();

  const top = s.y + 6;
  const bottom = s.y + s.h - 15;
  // The straight grid: one faint line per step, brighter on the beats.
  for (let k = 0; k < STEPS; k++) {
    const x = Math.round(stepX(k)) + 0.5;
    g.fillStyle = k % 4 === 0 ? 'rgba(230,226,216,0.32)' : 'rgba(230,226,216,0.14)';
    g.fillRect(x - 0.5, top, 1, bottom - top);
  }

  // Where each step really lands.
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 9px "Helvetica Neue", Arial, sans-serif';
  for (let k = 0; k < STEPS; k++) {
    const off = d.offsets[k];
    const xg = stepX(k);
    const x = tickX(k, off, d.stepDur);
    const moved = x - xg > 0.5;
    if (moved) {
      // Arrow from the grid line to where the step landed.
      g.strokeStyle = 'rgba(255,122,46,0.55)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(xg, top + 4);
      g.lineTo(x - 3, top + 4);
      g.stroke();
      g.fillStyle = 'rgba(255,122,46,0.55)';
      g.beginPath();
      g.moveTo(x - 3, top + 1);
      g.lineTo(x, top + 4);
      g.lineTo(x - 3, top + 7);
      g.fill();
    }
    g.save();
    g.shadowColor = 'rgba(255,90,30,0.9)';
    g.shadowBlur = 6;
    g.fillStyle = TICK;
    g.fillRect(x - 1.5, top + 9, 3, bottom - top - 9);
    g.restore();
    if (moved) {
      g.fillStyle = '#e6e2d8';
      g.fillText(`+${(off * 1000).toFixed(1)}`, x, s.y + s.h - 7);
    }
  }

  // The moving "now" cursor while playing.
  if (d.cursor !== null) {
    const x = stepX(d.cursor);
    g.fillStyle = 'rgba(109,255,124,0.85)';
    g.fillRect(x - 0.75, s.y + 3, 1.5, s.h - 6);
  }
}
