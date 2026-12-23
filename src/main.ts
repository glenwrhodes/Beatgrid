import { AudioEngine, CaptureEngine } from './audio/engine';
import { emptyPattern, toggleStep, type Pattern } from './core/pattern';
import { clampBpm, dragTempo } from './core/tempo';
import { DEFAULT_BPM } from './core/timing';
import { installHook } from './hook';
import { Transport } from './transport';
import {
  fitPanel,
  hitButton,
  hitKnob,
  hitPad,
  PANEL_H,
  PANEL_W,
  type ButtonId,
  type KnobId,
  type PadHit,
} from './ui/layout';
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
let hoverKnob: KnobId | null = null;
/** Knob being dragged: where the drag began, in screen pixels, and the value then. */
let drag: { id: KnobId; pointerId: number; startY: number; startValue: number } | null = null;

/** Set the tempo (clamped to 60–200 whole BPM). The scheduler reads it for every new step. */
function setTempo(value: number): number {
  const next = clampBpm(value, bpm);
  if (next !== bpm) {
    bpm = next;
    render();
  }
  return bpm;
}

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
    bpm,
    activeKnob: drag?.id ?? hoverKnob,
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
  const knobId = hitKnob(x, y);
  if (knobId) {
    // Drag up/down to turn; the pointer is captured so the drag keeps going off the knob.
    drag = { id: knobId, pointerId: e.pointerId, startY: e.clientY, startValue: bpm };
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    render();
    return;
  }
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

function endDrag(e: PointerEvent): void {
  if (drag && e.pointerId === drag.pointerId) {
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    drag = null;
    render();
  }
}

window.addEventListener('pointerup', (e) => {
  endDrag(e);
  if (pressed) {
    pressed = null;
    render();
  }
});
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.pointerId) {
    setTempo(dragTempo(drag.startValue, e.clientY - drag.startY, e.shiftKey));
    return;
  }
  const { x, y } = toPanel(e);
  const hit = hitPad(x, y);
  const btn = hitButton(x, y);
  const knobId = hitKnob(x, y);
  canvas.style.cursor = knobId ? 'ns-resize' : hit || btn ? 'pointer' : 'default';
  if (!samePad(hit, hover) || btn !== hoverButton || knobId !== hoverKnob) {
    hover = hit;
    hoverButton = btn;
    hoverKnob = knobId;
    render();
  }
});

canvas.addEventListener('pointerleave', () => {
  if (hover || hoverButton || hoverKnob) {
    hover = null;
    hoverButton = null;
    hoverKnob = null;
    render();
  }
});

// Mouse wheel over the knob nudges the tempo one BPM per notch.
canvas.addEventListener(
  'wheel',
  (e) => {
    const box = canvas.getBoundingClientRect();
    const x = ((e.clientX - box.left) * PANEL_W) / box.width;
    const y = ((e.clientY - box.top) * PANEL_H) / box.height;
    if (hitKnob(x, y) !== 'tempo' || e.deltaY === 0) return;
    e.preventDefault();
    setTempo(bpm + (e.deltaY < 0 ? 1 : -1));
  },
  { passive: false },
);

// Double-click the knob to go back to 120 BPM.
canvas.addEventListener('dblclick', (e) => {
  const box = canvas.getBoundingClientRect();
  const x = ((e.clientX - box.left) * PANEL_W) / box.width;
  const y = ((e.clientY - box.top) * PANEL_H) / box.height;
  if (hitKnob(x, y) === 'tempo') setTempo(DEFAULT_BPM);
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
  getTempo: () => bpm,
  setTempo,
});
resize();
