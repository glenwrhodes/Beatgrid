import { emptyPattern, toggleStep, type Pattern } from './core/pattern';
import { installHook } from './hook';
import { fitPanel, hitPad, PANEL_H, PANEL_W, type PadHit } from './ui/layout';
import { drawPanel } from './ui/panel';

const canvas = document.getElementById('panel') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

let pattern: Pattern = emptyPattern();
let hover: PadHit | null = null;

function render(): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  drawPanel(ctx, { pattern, hover });
}

function resize(): void {
  const fit = fitPanel(window.innerWidth, window.innerHeight);
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${fit.cssWidth}px`;
  canvas.style.height = `${fit.cssHeight}px`;
  canvas.width = Math.round(fit.cssWidth * dpr);
  canvas.height = Math.round(fit.cssHeight * dpr);
  // Draw in panel units; the transform maps them onto device pixels.
  ctx.setTransform(canvas.width / PANEL_W, 0, 0, canvas.height / PANEL_H, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  render();
}

/** Mouse position → panel units. */
function toPanel(e: PointerEvent): { x: number; y: number } {
  const box = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - box.left) * PANEL_W) / box.width,
    y: ((e.clientY - box.top) * PANEL_H) / box.height,
  };
}

function samePad(a: PadHit | null, b: PadHit | null): boolean {
  return a === b || (a !== null && b !== null && a.track === b.track && a.step === b.step);
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const { x, y } = toPanel(e);
  const hit = hitPad(x, y);
  if (!hit) return;
  pattern = toggleStep(pattern, hit.track, hit.step);
  render();
});

canvas.addEventListener('pointermove', (e) => {
  const { x, y } = toPanel(e);
  const hit = hitPad(x, y);
  canvas.style.cursor = hit ? 'pointer' : 'default';
  if (!samePad(hit, hover)) {
    hover = hit;
    render();
  }
});

canvas.addEventListener('pointerleave', () => {
  if (hover) {
    hover = null;
    render();
  }
});

window.addEventListener('resize', resize);
installHook(canvas, () => pattern);
resize();
