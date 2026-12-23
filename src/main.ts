import { AudioEngine, CaptureEngine } from './audio/engine';
import { exportWav } from './audio/render';
import { renderWaveforms, type Waveform } from './audio/waveforms';
import { cursorPosition, measuredOffsets, predictedOffsets } from './core/debug';
import { copyPattern, emptyBank, keyLooks, PATTERN_COUNT, PATTERN_NAMES, selectPattern, setPatternAt, type Bank } from './core/bank';
import { appendToChain, chainCells, chainToString, removeLast, type Chain } from './core/chain';
import { DEMO, demoBank } from './core/demo';
import { exportFileName } from './core/exportName';
import { countSteps, toggleStep, type Pattern } from './core/pattern';
import { clampKnob, dragKnobValue, SWING_KNOB, TEMPO_KNOB, type KnobSpec } from './core/tempo';
import { DEFAULT_BPM, DEFAULT_SWING, stepDuration } from './core/timing';
import { installHook } from './hook';
import { Transport } from './transport';
import {
  fitPanel,
  hitButton,
  hitChainKey,
  hitCopyButton,
  hitExportButton,
  hitKnob,
  hitPad,
  hitPatternButton,
  PANEL_H,
  PANEL_W,
  type ButtonId,
  type ChainKeyId,
  type KnobId,
  type PadHit,
} from './ui/layout';
import { displayContent, drawDynamic, drawStatic, type DebugView, type DisplayShows } from './ui/panel';

/** Columns in each waveform picture: one per panel unit of its box. */
const WAVE_COLUMNS = 78;

const params = new URLSearchParams(location.search);
const capture = params.get('capture') === '1';
/**
 * A fresh page opens with the demo chain so the panel isn't empty; ?demo=0
 * starts empty. Nothing is saved between visits yet, so every visit is a
 * first visit; once patterns are saved, load the demo only when nothing is.
 */
const withDemo = params.get('demo') !== '0';

const canvas = document.getElementById('panel') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
/** Cached layer for everything that never changes, at device resolution. */
const staticLayer = document.createElement('canvas');

/** Patterns A–D and the one on the grid. */
let bank: Bank = withDemo ? demoBank() : emptyBank();
/**
 * The slot on the grid. Stopped, it is the selected slot. Playing, it is the
 * slot under the running light, so the grid changes when you hear the bar
 * line, not when the scheduler (a little ahead) reaches it.
 */
function gridSlot(): number {
  return transport.playing ? (transport.shownSlot() ?? bank.selected) : bank.selected;
}
/** The pattern on the grid. */
const pattern = (): Pattern => bank.patterns[gridSlot()];
let bpm = withDemo ? DEMO.bpm : DEFAULT_BPM;
let swing = withDemo ? DEMO.swing : DEFAULT_SWING;
let hover: PadHit | null = null;
let hoverButton: ButtonId | null = null;
let pressed: ButtonId | null = null;
let hoverKnob: KnobId | null = null;
let hoverPattern: number | null = null;
let hoverCopy = false;
/** COPY was pressed: the next letter receives the pattern on the grid. */
let copyArmed = false;
/** The pattern chain (slots in play order). When it isn't empty, playback follows it bar by bar. */
let chain: Chain = withDemo ? DEMO.chain : [];
/** CHAIN pressed: letter presses add to the chain instead of selecting. */
let chainWrite = false;
let hoverChainKey: ChainKeyId | null = null;
let pressedChainKey: ChainKeyId | null = null;
let hoverExport = false;
/** The EXPORT key: rendering a file, or showing how the last one went. */
let exportState: 'idle' | 'rendering' | 'exported' | 'error' = 'idle';
/** After an export, the display shows the result until this page-clock time (ms). */
let exportShownUntil = -Infinity;
const EXPORT_SHOW_MS = 1800;
let lastExport: { fileName: string; bytes: number; bars: number; renderMs: number } | null = null;
/** Knob being dragged: where the drag began, in screen pixels, and the value then. */
let drag: { id: KnobId; pointerId: number; startY: number; startValue: number } | null = null;
/** Debug view: timing strip and waveform pictures. D toggles it; ?debug=1 starts with it on. */
let debug = params.get('debug') === '1';
let waves: Waveform[] | null = null;
let wavesLoading = false;

function setDebug(on: boolean): boolean {
  debug = on;
  if (debug && !waves && !wavesLoading) {
    wavesLoading = true;
    void renderWaveforms(WAVE_COLUMNS).then((w) => {
      waves = w;
      render();
    });
  }
  render();
  return debug;
}

/** Everything the debug overlay draws, worked out from the live state. */
function debugView(): DebugView {
  const predicted = predictedOffsets(bpm, swing);
  let offsets = predicted;
  let source: DebugView['source'] = 'predicted';
  if (transport.playing) {
    const measured = measuredOffsets(transport.scheduledSteps(), bpm);
    if (measured.some((m) => m !== null)) {
      offsets = measured.map((m, s) => m ?? predicted[s]);
      source = 'scheduled';
    }
  }
  return {
    offsets,
    source,
    stepDur: stepDuration(bpm),
    swing,
    cursor: transport.playing ? cursorPosition(transport.scheduledSteps(), engine.displayNow(), bpm, swing) : null,
    waves,
  };
}

/** After the swing changes, the display shows it until this page-clock time (ms). */
let swingShownUntil = -Infinity;
const SWING_SHOW_MS = 1200;

/** Set the tempo (clamped to 60–200 whole BPM). The scheduler reads it for every new step. */
function setTempo(value: number): number {
  const next = clampKnob(TEMPO_KNOB, value, bpm);
  if (next !== bpm) {
    bpm = next;
    render();
  }
  return bpm;
}

/** Set the swing (clamped to 50–75 whole %). The display shows it for a moment. */
function setSwing(value: number): number {
  const next = clampKnob(SWING_KNOB, value, swing);
  swingShownUntil = performance.now() + SWING_SHOW_MS;
  setTimeout(render, SWING_SHOW_MS + 20); // switch the display back to BPM
  if (next !== swing) swing = next;
  render();
  return swing;
}

/**
 * A pattern key (0 = A). Stopped, it shows that slot on the grid at once.
 * Playing, it cues the slot for the next bar line; the key blinks until then.
 * Returns the slot on the grid.
 */
function pressSlot(slot: number): number {
  if (Number.isInteger(slot) && slot >= 0 && slot < PATTERN_COUNT) {
    if (chainWrite) {
      // Write mode: the letter goes on the end of the chain; nothing else changes.
      chain = appendToChain(chain, slot);
      render();
      return gridSlot();
    }
    if (copyArmed) {
      copyArmed = false;
      // Copying onto the pattern on the grid would change nothing: just cancel.
      if (slot === gridSlot()) {
        render();
        return gridSlot();
      }
      bank = copyPattern(bank, gridSlot(), slot);
    }
    if (!transport.cuePattern(slot)) bank = selectPattern(bank, slot);
    render();
  }
  return gridSlot();
}

/**
 * COPY: arms (or, pressed again, disarms) a copy. The next pattern key
 * pressed gets a copy of the pattern on the grid and is then selected (or
 * cued, while playing), so you can start changing the copy straight away.
 */
function pressCopy(): boolean {
  copyArmed = !copyArmed;
  if (copyArmed) chainWrite = false;
  render();
  return copyArmed;
}

/** CHAIN: turns write mode on or off. While on, letter presses add to the chain. */
function pressChain(): boolean {
  chainWrite = !chainWrite;
  if (chainWrite) copyArmed = false;
  render();
  return chainWrite;
}

/** CLR: empties the chain (write mode stays as it was). */
function pressClear(): void {
  chain = [];
  render();
}

function cancelCopy(): void {
  if (copyArmed) pressCopy();
}

const KNOB_CONTROLS: Record<KnobId, { spec: KnobSpec; get: () => number; set: (v: number) => number }> = {
  tempo: { spec: TEMPO_KNOB, get: () => bpm, set: setTempo },
  swing: { spec: SWING_KNOB, get: () => swing, set: setSwing },
};

const engine = capture ? new CaptureEngine() : new AudioEngine();
const transport = new Transport(
  engine,
  (slot) => bank.patterns[slot],
  () => bpm,
  // In capture mode step 1 lands on the very frame Play is pressed.
  { startDelay: capture ? 0 : 0.05, getSwing: () => swing, getStartSlot: () => bank.selected, getChain: () => chain },
);

/* ---- Drawing ---- */

function panelTransform(g: CanvasRenderingContext2D, c: HTMLCanvasElement): void {
  g.setTransform(c.width / PANEL_W, 0, 0, c.height / PANEL_H, 0, 0);
}

function displayShows(): DisplayShows {
  if (exportState === 'rendering') return 'rendering';
  if (drag?.id === 'swing') return 'swing';
  if ((exportState === 'exported' || exportState === 'error') && performance.now() < exportShownUntil) return exportState;
  return performance.now() < swingShownUntil ? 'swing' : 'tempo';
}

/** Where the running dash is while an export renders: moves every 110 ms. */
const chase = () => Math.floor(performance.now() / 110) % 3;

/** Exactly what Play would play: the patterns, the chain (or the pattern on the grid), tempo and swing. */
function exportSpec() {
  return { patterns: bank.patterns, chain, startSlot: gridSlot(), bpm, swing };
}

/** Hand the browser a file to save. */
function download(bytes: Uint8Array<ArrayBuffer>, fileName: string): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * EXPORT: render the chain offline (see audio/render.ts) and download it as
 * e.g. beatgrid-AABC-120bpm.wav. The display runs a dash while it renders,
 * then shows the number of bars saved. Pressed again while rendering: ignored.
 */
async function pressExport(): Promise<typeof lastExport> {
  if (exportState === 'rendering') return null;
  const spec = exportSpec();
  const fileName = exportFileName(chainToString(chain), PATTERN_NAMES[spec.startSlot], bpm, swing);
  exportState = 'rendering';
  animate();
  const t0 = performance.now();
  try {
    const { bytes, info } = await exportWav(spec);
    download(bytes, fileName);
    lastExport = { fileName, bytes: bytes.length, bars: info.bars, renderMs: performance.now() - t0 };
    exportState = 'exported';
  } catch (err) {
    console.error('export failed', err);
    lastExport = null;
    exportState = 'error';
  }
  exportShownUntil = performance.now() + EXPORT_SHOW_MS;
  setTimeout(render, EXPORT_SHOW_MS + 20); // back to the tempo
  render();
  return lastExport;
}

function render(): void {
  transport.tick();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(staticLayer, 0, 0);
  panelTransform(ctx, canvas);
  drawDynamic(ctx, {
    pattern: pattern(),
    hover,
    hoverButton,
    pressed,
    playing: transport.playing,
    playhead: transport.playhead(),
    flashes: transport.flashes(),
    bpm,
    swing,
    displayShows: displayShows(),
    exportBars: lastExport?.bars ?? 0,
    chase: chase(),
    exporting: exportState === 'rendering',
    hoverExport,
    activeKnob: drag?.id ?? hoverKnob,
    debug: debug ? debugView() : null,
    patternKeys: keyLooks(gridSlot(), transport.cuedSlot(), transport.playhead()),
    hoverPattern,
    patternsUsed: bank.patterns.map((p) => countSteps(p) > 0),
    copyArmed,
    hoverCopy,
    gridLetter: PATTERN_NAMES[gridSlot()],
    chainCells: chainCells(chain, chainWrite),
    chainWrite,
    hoverChainKey,
    pressedChainKey,
    chainCurrent: transport.shownChainPos(),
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
  // Keep drawing while playing, while an export renders (the running dash), and briefly after.
  if (transport.playing || exportState === 'rendering' || performance.now() < animateUntil) requestAnimationFrame(frame);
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
  // The grid stays on the pattern that was playing.
  bank = selectPattern(bank, gridSlot());
  transport.stop();
  animate();
}

/* ---- Input ---- */

function toPanel(e: MouseEvent): { x: number; y: number } {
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
    drag = { id: knobId, pointerId: e.pointerId, startY: e.clientY, startValue: KNOB_CONTROLS[knobId].get() };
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
  const slot = hitPatternButton(x, y);
  if (slot !== null) {
    pressSlot(slot);
    return;
  }
  if (hitCopyButton(x, y)) {
    pressCopy();
    return;
  }
  if (hitExportButton(x, y)) {
    void pressExport();
    return;
  }
  const chainKey = hitChainKey(x, y);
  if (chainKey) {
    pressedChainKey = chainKey;
    if (chainKey === 'chain') pressChain();
    else pressClear();
    return;
  }
  const hit = hitPad(x, y);
  if (!hit) return;
  bank = setPatternAt(bank, gridSlot(), toggleStep(pattern(), hit.track, hit.step));
  render();
});

function endDrag(e: PointerEvent): void {
  if (drag && e.pointerId === drag.pointerId) {
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (drag.id === 'swing') setSwing(swing); // keep the value on the display a moment longer
    drag = null;
    render();
  }
}

window.addEventListener('pointerup', (e) => {
  endDrag(e);
  if (pressedChainKey) {
    pressedChainKey = null;
    render();
  }
  if (pressed) {
    pressed = null;
    render();
  }
});
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.pointerId) {
    const c = KNOB_CONTROLS[drag.id];
    c.set(dragKnobValue(c.spec, drag.startValue, e.clientY - drag.startY, e.shiftKey));
    return;
  }
  const { x, y } = toPanel(e);
  const hit = hitPad(x, y);
  const btn = hitButton(x, y);
  const knobId = hitKnob(x, y);
  const slot = hitPatternButton(x, y);
  const copy = hitCopyButton(x, y);
  const chainKey = hitChainKey(x, y);
  const exp = hitExportButton(x, y);
  canvas.style.cursor = knobId ? 'ns-resize' : hit || btn || slot !== null || copy || chainKey || exp ? 'pointer' : 'default';
  if (
    !samePad(hit, hover) ||
    btn !== hoverButton ||
    knobId !== hoverKnob ||
    slot !== hoverPattern ||
    copy !== hoverCopy ||
    chainKey !== hoverChainKey ||
    exp !== hoverExport
  ) {
    hoverExport = exp;
    hoverChainKey = chainKey;
    hover = hit;
    hoverButton = btn;
    hoverKnob = knobId;
    hoverPattern = slot;
    hoverCopy = copy;
    render();
  }
});

canvas.addEventListener('pointerleave', () => {
  if (hover || hoverButton || hoverKnob || hoverPattern !== null || hoverCopy || hoverChainKey || hoverExport) {
    hoverExport = false;
    hoverChainKey = null;
    hover = null;
    hoverButton = null;
    hoverKnob = null;
    hoverPattern = null;
    hoverCopy = false;
    render();
  }
});

// Mouse wheel over a knob nudges it one unit per notch.
canvas.addEventListener(
  'wheel',
  (e) => {
    const { x, y } = toPanel(e);
    const id = hitKnob(x, y);
    if (!id || e.deltaY === 0) return;
    e.preventDefault();
    const c = KNOB_CONTROLS[id];
    c.set(c.get() + (e.deltaY < 0 ? 1 : -1));
  },
  { passive: false },
);

// Double-click a knob to reset it (120 BPM, straight swing).
canvas.addEventListener('dblclick', (e) => {
  const { x, y } = toPanel(e);
  const id = hitKnob(x, y);
  if (id) KNOB_CONTROLS[id].set(KNOB_CONTROLS[id].spec.default);
});

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (transport.playing) stop();
    else void play();
  } else if (e.code === 'KeyD') {
    setDebug(!debug);
  } else if (e.code === 'KeyC') {
    pressCopy();
  } else if (e.code === 'KeyE') {
    void pressExport();
  } else if (e.code === 'Escape') {
    cancelCopy();
    if (chainWrite) pressChain();
  } else if (e.code === 'Backspace' && chainWrite) {
    e.preventDefault();
    chain = removeLast(chain);
    render();
  } else {
    // 1–4 (top row or keypad) pick pattern A–D. Not A–D: D is the debug view.
    const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (m) pressSlot(Number(m[1]) - 1);
  }
});

window.addEventListener('resize', resize);
installHook(canvas, {
  getPattern: pattern,
  demo: withDemo,
  getBank: () => bank,
  selectPattern: pressSlot,
  getGridSlot: gridSlot,
  pressCopy,
  getCopyArmed: () => copyArmed,
  getChain: () => chain,
  getChainWrite: () => chainWrite,
  getChainPosition: () => transport.shownChainPos(),
  // The export reads exactly what Play would: the patterns, the chain (or the
  // pattern on the grid without one), the tempo and the swing.
  exportWav: (sampleRate?: number) => exportWav(exportSpec(), sampleRate),
  pressExport,
  getExportState: () => exportState,
  getLastExport: () => lastExport,
  pressChain,
  pressClear,
  getCuedSlot: () => transport.cuedSlot(),
  getKeyLooks: () => keyLooks(gridSlot(), transport.cuedSlot(), transport.playhead()),
  transport,
  engine,
  play,
  stop,
  getTempo: () => bpm,
  setTempo,
  getSwing: () => swing,
  setSwing,
  getDisplay: () => {
    const shows = displayShows();
    const value = shows === 'swing' ? swing : shows === 'exported' ? (lastExport?.bars ?? 0) : shows === 'tempo' ? bpm : null;
    const { label, text } = displayContent({ displayShows: shows, swing, bpm, exportBars: lastExport?.bars ?? 0, chase: chase() });
    return { shows, value, label, text };
  },
  getDebug: () => debug,
  setDebug,
  debugView,
  waveformsReady: () => waves !== null,
});
resize();
if (debug) setDebug(true);
