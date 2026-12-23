import { AudioEngine, CaptureEngine } from './audio/engine';
import { emptyPattern, toggleStep, type Pattern } from './core/pattern';
import { DEFAULT_BPM } from './core/timing';
import { installHook } from './hook';
import { Transport } from './transport';
import { fitPanel, hitButton, hitPad, PANEL_H, PANEL_W, type ButtonId, type PadHit } from './ui/layout';
import { drawDynamic, drawStatic } from './ui/panel';

const capture = new URLSearchParams(location.search).get('capture') === '1';

const canvas = document.getElementById('panel') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
/** Cached layer for everything that never changes, at device resolution. */
const staticLayer = document.createElement('canvas');

let pattern: Pattern = emptyPattern();
let bpm = DEFAULT_BPM;
let hover: PadHit | null = null;
let hoverButton: ButtonId | null = null;
let pressed: ButtonId | null = null;

const engine = capture ? new CaptureEngine() : new AudioEngine();
const transport = new Transport(
  engine,
  () => pattern,
  () => bpm,
  // In capture mode step 1 lands on the very frame Play is pressed.
  { startDelay: capture ? 0 : 0.05 },
);

/* ---- Drawing ---- */

function panelTransform(g: CanvasRenderingContext2D, c: HTMLCanvasElement): void {
  g.setTransform(c.width / PANEL_W, 0, 0, c.height / PANEL_H, 0, 0);
}

function render(): void {
  transport.tick();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(staticLayer, 0, 0);
  panelTransform(ctx, canvas);
  drawDynamic(ctx, {
    pattern,
    hover,
    hoverButton,
    pressed,
    playing: transport.playing,
    playhead: transport.playhead(),
    flashes: transport.flashes(),
  });
}

function resize(): void {
  const fit = fitPanel(window.innerWidth, window.innerHeight);
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${fit.cssWidth}px`;
  canvas.style.height = `${fit.cssHeight}px`;
  canvas.width = staticLayer.width = Math.round(fit.cssWidth * dpr);
  canvas.height = staticLayer.height = Math.round(fit.cssHeight * dpr);
  const sg = staticLayer.getContext('2d')!;
  panelTransform(sg, staticLayer);
  sg.imageSmoothingQuality = 'high';
  drawStatic(sg);
  render();
}

// Animate while playing (and briefly after, so the last flash fades out).
let animating = false;
let animateUntil = 0;
function frame(): void {
  render();
  if (transport.playing || performance.now() < animateUntil) requestAnimationFrame(frame);
  else animating = false;
}
function animate(): void {
  animateUntil = performance.now() + 300;
  if (!animating) {
    animating = true;
    requestAnimationFrame(frame);
  }
}

// The scheduler also runs on a timer so audio keeps going when frames are slow.
setInterval(() => transport.tick(), 25);

/* ---- Transport ---- */

async function play(): Promise<void> {
  const p = transport.play();
  animate();
  await p;
  animate();
}

function stop(): void {
  transport.stop();
  animate();
}

/* ---- Input ---- */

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
  const btn = hitButton(x, y);
  if (btn) {
    pressed = btn;
    if (btn === 'play') void play();
    else stop();
    render();
    return;
  }
  const hit = hitPad(x, y);
  if (!hit) return;
  pattern = toggleStep(pattern, hit.track, hit.step);
  render();
});

window.addEventListener('pointerup', () => {
  if (pressed) {
    pressed = null;
    render();
  }
});

canvas.addEventListener('pointermove', (e) => {
  const { x, y } = toPanel(e);
  const hit = hitPad(x, y);
  const btn = hitButton(x, y);
  canvas.style.cursor = hit || btn ? 'pointer' : 'default';
  if (!samePad(hit, hover) || btn !== hoverButton) {
    hover = hit;
    hoverButton = btn;
    render();
  }
});

canvas.addEventListener('pointerleave', () => {
  if (hover || hoverButton) {
    hover = null;
    hoverButton = null;
    render();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  e.preventDefault();
  if (transport.playing) stop();
  else void play();
});

window.addEventListener('resize', resize);
installHook(canvas, {
  getPattern: () => pattern,
  transport,
  engine,
  play,
  stop,
});
resize();
