import { STEPS, TRACKS, type Pattern } from '../core/pattern';
import {
  CHEEK_W,
  GRID_H,
  GRID_W,
  GRID_X,
  GRID_Y,
  labelRect,
  padRect,
  PANEL_H,
  PANEL_W,
  type PadHit,
  type Rect,
} from './layout';

/** Everything the panel needs to know to draw one frame. */
export interface PanelView {
  pattern: Pattern;
  hover: PadHit | null;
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
  const well: Rect = { x: GRID_X - 16, y: GRID_Y - 52, w: GRID_W + 32, h: GRID_H + 68 };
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
    g.roundRect(a.x, GRID_Y - 40, b.x + b.w - a.x, 5, 2);
    g.fill();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let s = 0; s < STEPS; s++) {
    const r = padRect(0, s);
    const beat = s % 4 === 0;
    g.font = `${beat ? 800 : 600} 13px "Helvetica Neue", Arial, sans-serif`;
    g.fillStyle = beat ? '#1f2022' : '#55585c';
    g.fillText(String(s + 1), r.x + r.w / 2, GRID_Y - 19);
  }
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

/** One rubber pad with its LED. */
function pad(g: CanvasRenderingContext2D, r: Rect, on: boolean, hover: boolean): void {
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

  // LED with a dark bezel.
  const cx = r.x + r.w / 2;
  const cy = r.y + 12;
  g.beginPath();
  g.arc(cx, cy, 6, 0, Math.PI * 2);
  g.fillStyle = '#151515';
  g.fill();
  g.beginPath();
  g.arc(cx, cy, 4.2, 0, Math.PI * 2);
  if (on) {
    g.save();
    g.shadowColor = 'rgba(255,60,30,0.95)';
    g.shadowBlur = 14;
    const led = g.createRadialGradient(cx - 1, cy - 1, 0.5, cx, cy, 4.2);
    led.addColorStop(0, '#fff1d6');
    led.addColorStop(0.4, '#ff5a2a');
    led.addColorStop(1, '#d42410');
    g.fillStyle = led;
    g.fill();
    g.restore();
  } else {
    const led = g.createRadialGradient(cx - 1, cy - 1, 0.5, cx, cy, 4.2);
    led.addColorStop(0, '#7a2a20');
    led.addColorStop(1, '#3a0f0b');
    g.fillStyle = led;
    g.fill();
  }
}

function grid(g: CanvasRenderingContext2D, view: PanelView): void {
  gridChrome(g);
  for (let t = 0; t < TRACKS.length; t++) {
    trackLabel(g, t);
    for (let s = 0; s < STEPS; s++) {
      const hover = view.hover !== null && view.hover.track === t && view.hover.step === s;
      pad(g, padRect(t, s), view.pattern[t][s], hover);
    }
  }
}

/** Draw the whole front panel in panel units. */
export function drawPanel(g: CanvasRenderingContext2D, view: PanelView): void {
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
  grid(g, view);

  // Corner screws on the metal face.
  const sx = [FACE_X + 20, FACE_X + FACE_W - 20];
  const sy = [HEADER_H + 22, PANEL_H - FOOTER_H - 22];
  let a = 0.3;
  for (const x of sx) for (const y of sy) screw(g, x, y, (a += 0.9));
}
