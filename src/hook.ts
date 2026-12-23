import { PATTERN_NAMES, slotOf, type Bank, type KeyLook } from './core/bank';
import { chainCells, chainToString, type Chain } from './core/chain';
import { patternToStrings, STEPS, TRACKS, type Pattern } from './core/pattern';
import { MAX_BPM, MIN_BPM } from './core/tempo';
import { MAX_SWING, MIN_SWING, swingDelay } from './core/timing';
import type { Transport } from './transport';
import { BUTTONS, CHAIN_KEYS, chainCellRect, COPY_BUTTON, EXPORT_BUTTON, knobBounds, padRect, patternButtonRect, PANEL_W, stepX, type ButtonId, type ChainKeyId, type KnobId, type Rect } from './ui/layout';
import type { DebugView } from './ui/panel';

type Box = { x: number; y: number; width: number; height: number };

/**
 * Test hook on `window.beatgrid` for headless scripts. Positions are in
 * viewport CSS pixels, so they can go straight into `page.mouse.click(x, y)`.
 */
export interface BeatgridHook {
  /** 'capture' with ?capture=1 (page clock, no sound), otherwise 'audio'. */
  mode: 'audio' | 'capture';
  /** True when the page opened with the demo chain (the default; ?demo=0 starts empty). */
  demo: boolean;
  tracks: { id: string; short: string; name: string }[];
  steps: number;
  /** pattern[track][step], a copy. */
  getPattern(): boolean[][];
  /** One string per track: "x" on, "." off. */
  getPatternStrings(): string[];
  padBounds(track: number, step: number): Box;
  padCenter(track: number, step: number): { x: number; y: number };
  buttonBounds(id: ButtonId): Box;
  buttonCenter(id: ButtonId): { x: number; y: number };
  /**
   * Start playing. In audio mode the browser only lets sound start after a
   * click or key press on the page (or with an autoplay flag).
   */
  play(): Promise<void>;
  stop(): void;
  isPlaying(): boolean;
  /** Step under the running light (0..15), or -1 when stopped. */
  getPlayhead(): number;
  /**
   * Times each track has been triggered since load, the audio state, and
   * scheduler health: steps skipped or sent late because the page stalled,
   * and the longest gap between scheduler ticks (seconds).
   */
  getStats(): {
    triggers: number[];
    audio: string;
    skippedSteps: number;
    lateSteps: number;
    maxTickGap: number;
    maxTickGapPage: number;
  };
  /** Loudest output sample in the last ~45 ms (0..1). Always 0 in capture mode. */
  getOutputPeak(): number;
  /**
   * Audio mode only: record the next `seconds` of what goes to the speakers
   * (after the limiter). `startTime` is the audio-clock time of the first
   * sample, on the same clock as getScheduledSteps(). Samples come back as a plain array.
   */
  recordOutput(seconds: number): Promise<{ startTime: number; sampleRate: number; samples: number[]; gaps: number; stale: number }>;
  /** Tempo range: whole BPM from min to max. */
  tempoRange: { min: number; max: number };
  getTempo(): number;
  /** Set the tempo (clamped and rounded); returns the tempo now in use. Takes effect from the next step. */
  setTempo(bpm: number): number;
  /** Swing range in whole percent: 50 is straight, 75 a heavy shuffle. */
  swingRange: { min: number; max: number };
  getSwing(): number;
  /** Set the swing (clamped and rounded); returns the swing now in use. Takes effect from the next step. */
  setSwing(percent: number): number;
  /** Seconds each 16th is delayed at a given swing (default: now) and tempo — the app's own timing rule. */
  swingDelay(step: number, swing?: number, bpm?: number): number;
  /**
   * What the red display shows right now: the tempo, the swing while it is
   * turned, or the export: 'rendering' (a running dash, value null), then
   * 'exported' (value = bars saved) or 'error' for a moment.
   */
  getDisplay(): { shows: 'tempo' | 'swing' | 'rendering' | 'exported' | 'error'; value: number | null; label: string; text: string };
  /**
   * The last ~32 scheduled steps: start time on the audio (or capture) clock,
   * swing included, the pattern letter it was played from, and the tracks sent to the engine.
   */
  getScheduledSteps(): { step: number; time: number; pattern: string; tracks: number[]; chainCell: number | null }[];
  /** Debug view (D key or ?debug=1): timing strip under the grid, waveform beside each row. */
  getDebug(): boolean;
  setDebug(on: boolean): boolean;
  /** True once the waveform pictures have been rendered (they render the first time debug turns on). */
  waveformsReady(): boolean;
  /**
   * The timing strip's ticks, as drawn: per step, how late it lands (ms),
   * and the viewport x of its tick and of its straight-grid line.
   * `source` is 'scheduled' (measured while playing) or 'predicted'.
   */
  getTimingTicks(): { source: string; ticks: { step: number; offsetMs: number; x: number; gridX: number }[] };
  /**
   * Knob position, for dragging it with the mouse. Drag up to increase:
   * tempo 2 px per BPM, swing 4 px per percent (Shift for finer).
   */
  knobBounds(id: KnobId): Box;
  knobCenter(id: KnobId): { x: number; y: number };
  /** Pattern slot names, in button order: ['A', 'B', 'C', 'D']. */
  patternNames: string[];
  /**
   * Slot on the grid, as its letter. `getPattern()` and `getPatternStrings()` read this one.
   * While playing it is the pattern under the running light.
   */
  getSelectedPattern(): string;
  /**
   * Press a pattern key by letter ('A'..'D') or index (0..3). Stopped, the slot
   * goes on the grid at once; playing, it is cued for the next bar line.
   * Returns the letter on the grid now.
   */
  selectPattern(slot: string | number): string;
  /** Letter waiting for (or scheduled for, but not yet reached by) the next bar line, or null. */
  getCuedPattern(): string | null;
  /** How each key A–D looks right now: pushed in (on the grid), cued, LED lit. */
  getPatternKeys(): ({ name: string } & KeyLook)[];
  /** Every slot's pattern as strings, keyed by letter. */
  getBankStrings(): Record<string, string[]>;
  /** Where a pattern button is (by letter or index), for clicking it with the mouse. */
  patternButtonBounds(slot: string | number): Box;
  patternButtonCenter(slot: string | number): { x: number; y: number };
  /**
   * Press COPY (like clicking it or pressing C): arms a copy, or cancels one.
   * While armed, the next pattern key pressed gets a copy of the pattern on
   * the grid and is then selected (cued while playing). Returns whether armed.
   */
  pressCopy(): boolean;
  getCopyArmed(): boolean;
  copyButtonBounds(): Box;
  copyButtonCenter(): { x: number; y: number };
  /** The chain as letters in play order, e.g. "AABC" ('' when empty). */
  getChain(): string;
  /** The 16 cells of the chain window as shown: a letter, '_' for the write cursor, or '' for an empty cell. */
  getChainCells(): string[];
  /** Write mode: while on, pattern keys add to the chain instead of selecting. */
  getChainWrite(): boolean;
  /** Chain cell (0–15) of the bar under the running light, lit in the window; null when no chain is playing. */
  getChainPosition(): number | null;
  /** Press CHAIN (toggles write mode); returns whether write mode is on. */
  pressChain(): boolean;
  /** Press CLR: empties the chain. */
  pressClear(): void;
  /** CHAIN and CLR keys, for clicking them with the mouse. */
  chainKeyBounds(id: ChainKeyId): Box;
  chainKeyCenter(id: ChainKeyId): { x: number; y: number };
  /** Cell `i` (0–15) of the chain window. */
  chainCellBounds(i: number): Box;
  /**
   * Render the chain offline (one pass, through the same voices and master
   * chain as live playback) and encode it as a 16-bit stereo WAV. Uses the
   * current patterns, chain, tempo and swing; without a chain, one bar of the
   * pattern on the grid. Beat 1 is at sample 0 (the limiter's look-ahead,
   * `trimmedFrames`, is cut off); the ring-out after the last bar is kept.
   * Works in capture mode too. `base64` is the whole file.
   */
  exportWav(opts?: { sampleRate?: number }): Promise<{
    base64: string;
    bytes: number;
    sampleRate: number;
    channels: number;
    bars: number;
    barSeconds: number;
    seconds: number;
    trimmedFrames: number;
    hits: number;
    chain: string;
    bpm: number;
    swing: number;
  }>;
  /**
   * Press EXPORT (like clicking it or pressing E): renders the chain and
   * downloads it as e.g. beatgrid-AABC-120bpm.wav. Resolves with what was
   * saved, or null if an export was already rendering or it failed.
   */
  pressExport(): Promise<{ fileName: string; bytes: number; bars: number; renderMs: number } | null>;
  /** 'idle', 'rendering', or how the last export went: 'exported' / 'error'. */
  getExportState(): string;
  getLastExport(): { fileName: string; bytes: number; bars: number; renderMs: number } | null;
  exportButtonBounds(): Box;
  exportButtonCenter(): { x: number; y: number };
}

declare global {
  interface Window {
    beatgrid: BeatgridHook;
  }
}

export interface HookDeps {
  getPattern: () => Pattern;
  demo: boolean;
  getBank: () => Bank;
  /** Press a key by index; returns the slot on the grid. */
  selectPattern: (slot: number) => number;
  getGridSlot: () => number;
  pressCopy: () => boolean;
  getCopyArmed: () => boolean;
  getChain: () => Chain;
  getChainWrite: () => boolean;
  getChainPosition: () => number | null;
  exportWav: (sampleRate?: number) => Promise<{
    bytes: Uint8Array;
    info: { sampleRate: number; bars: number; barFrames: number; trimmedFrames: number; hits: number };
  }>;
  pressExport: () => Promise<{ fileName: string; bytes: number; bars: number; renderMs: number } | null>;
  getExportState: () => string;
  getLastExport: () => { fileName: string; bytes: number; bars: number; renderMs: number } | null;
  pressChain: () => boolean;
  pressClear: () => void;
  getCuedSlot: () => number | null;
  getKeyLooks: () => KeyLook[];
  transport: Transport;
  engine: {
    mode: 'audio' | 'capture';
    triggers: number[];
    contextState: string;
    peak(): number;
    recordOutput?(seconds: number): Promise<{ startTime: number; sampleRate: number; samples: Float32Array; gaps: number; stale: number }>;
  };
  play: () => Promise<void>;
  stop: () => void;
  getTempo: () => number;
  setTempo: (bpm: number) => number;
  getSwing: () => number;
  setSwing: (percent: number) => number;
  getDisplay: () => { shows: 'tempo' | 'swing' | 'rendering' | 'exported' | 'error'; value: number | null; label: string; text: string };
  getDebug: () => boolean;
  setDebug: (on: boolean) => boolean;
  debugView: () => DebugView;
  waveformsReady: () => boolean;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A slot given as a letter or an index; throws for anything that isn't A–D / 0–3. */
function toSlot(slot: string | number): number {
  const i = typeof slot === 'number' ? slot : slotOf(slot);
  if (!Number.isInteger(i) || i < 0 || i >= PATTERN_NAMES.length) throw new RangeError(`no pattern slot ${slot}`);
  return i;
}

export function installHook(canvas: HTMLCanvasElement, deps: HookDeps): void {
  const toViewport = (r: Rect): Box => {
    const box = canvas.getBoundingClientRect();
    const k = box.width / PANEL_W;
    return { x: box.left + r.x * k, y: box.top + r.y * k, width: r.w * k, height: r.h * k };
  };
  const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  const { getPattern, transport, engine } = deps;

  window.beatgrid = {
    mode: engine.mode,
    demo: deps.demo,
    tracks: TRACKS.map((t) => ({ ...t })),
    steps: STEPS,
    getPattern: () => getPattern().map((row) => [...row]),
    getPatternStrings: () => patternToStrings(getPattern()),
    padBounds: (track, step) => toViewport(padRect(track, step)),
    padCenter: (track, step) => center(toViewport(padRect(track, step))),
    buttonBounds: (id) => toViewport(BUTTONS[id]),
    buttonCenter: (id) => center(toViewport(BUTTONS[id])),
    play: deps.play,
    stop: deps.stop,
    isPlaying: () => transport.playing,
    getPlayhead: () => {
      transport.tick();
      return transport.playhead();
    },
    getStats: () => {
      const h = transport.health();
      return {
        triggers: [...engine.triggers],
        audio: engine.contextState,
        skippedSteps: h.skipped,
        lateSteps: h.late,
        maxTickGap: h.maxTickGap,
        maxTickGapPage: h.maxTickGapPage,
      };
    },
    getOutputPeak: () => engine.peak(),
    recordOutput: async (seconds) => {
      if (!engine.recordOutput) throw new Error('recordOutput needs audio mode');
      const r = await engine.recordOutput(seconds);
      return { startTime: r.startTime, sampleRate: r.sampleRate, samples: Array.from(r.samples), gaps: r.gaps, stale: r.stale };
    },
    tempoRange: { min: MIN_BPM, max: MAX_BPM },
    getTempo: deps.getTempo,
    setTempo: deps.setTempo,
    swingRange: { min: MIN_SWING, max: MAX_SWING },
    getSwing: deps.getSwing,
    setSwing: deps.setSwing,
    swingDelay: (step, sw = deps.getSwing(), bpm = deps.getTempo()) => swingDelay(step, bpm, sw),
    getDisplay: deps.getDisplay,
    getScheduledSteps: () =>
      transport.scheduledSteps().map((s) => ({
        step: s.step,
        time: s.time,
        pattern: PATTERN_NAMES[s.slot],
        tracks: [...s.tracks],
        chainCell: s.chainPos,
      })),
    getDebug: deps.getDebug,
    setDebug: deps.setDebug,
    waveformsReady: deps.waveformsReady,
    getTimingTicks: () => {
      const d = deps.debugView();
      const k = canvas.getBoundingClientRect().width / PANEL_W;
      const left = canvas.getBoundingClientRect().left;
      return {
        source: d.source,
        ticks: d.offsets.map((off, step) => ({
          step,
          offsetMs: off * 1000,
          x: left + stepX(step + off / d.stepDur) * k,
          gridX: left + stepX(step) * k,
        })),
      };
    },
    knobBounds: (id) => toViewport(knobBounds(id)),
    knobCenter: (id) => center(toViewport(knobBounds(id))),
    patternNames: [...PATTERN_NAMES],
    getSelectedPattern: () => PATTERN_NAMES[deps.getGridSlot()],
    getCuedPattern: () => {
      const c = deps.getCuedSlot();
      return c === null ? null : PATTERN_NAMES[c];
    },
    getPatternKeys: () => deps.getKeyLooks().map((k, i) => ({ name: PATTERN_NAMES[i], ...k })),
    selectPattern: (slot) => PATTERN_NAMES[deps.selectPattern(toSlot(slot))],
    getBankStrings: () =>
      Object.fromEntries(deps.getBank().patterns.map((p, i) => [PATTERN_NAMES[i], patternToStrings(p)])),
    patternButtonBounds: (slot) => toViewport(patternButtonRect(toSlot(slot))),
    patternButtonCenter: (slot) => center(toViewport(patternButtonRect(toSlot(slot)))),
    pressCopy: deps.pressCopy,
    getCopyArmed: deps.getCopyArmed,
    copyButtonBounds: () => toViewport(COPY_BUTTON),
    copyButtonCenter: () => center(toViewport(COPY_BUTTON)),
    getChain: () => chainToString(deps.getChain()),
    getChainCells: () =>
      chainCells(deps.getChain(), deps.getChainWrite()).map((c) => (c.slot !== null ? PATTERN_NAMES[c.slot] : c.cursor ? '_' : '')),
    getChainWrite: deps.getChainWrite,
    getChainPosition: deps.getChainPosition,
    pressChain: deps.pressChain,
    pressClear: deps.pressClear,
    chainKeyBounds: (id) => toViewport(CHAIN_KEYS[id]),
    chainKeyCenter: (id) => center(toViewport(CHAIN_KEYS[id])),
    chainCellBounds: (i) => toViewport(chainCellRect(i)),
    pressExport: deps.pressExport,
    getExportState: deps.getExportState,
    getLastExport: deps.getLastExport,
    exportButtonBounds: () => toViewport(EXPORT_BUTTON),
    exportButtonCenter: () => center(toViewport(EXPORT_BUTTON)),
    exportWav: async (opts = {}) => {
      const { bytes, info } = await deps.exportWav(opts.sampleRate);
      return {
        base64: toBase64(bytes),
        bytes: bytes.length,
        sampleRate: info.sampleRate,
        channels: 2,
        bars: info.bars,
        barSeconds: info.barFrames / info.sampleRate / info.bars,
        seconds: (bytes.length - 44) / 4 / info.sampleRate,
        trimmedFrames: info.trimmedFrames,
        hits: info.hits,
        chain: chainToString(deps.getChain()),
        bpm: deps.getTempo(),
        swing: deps.getSwing(),
      };
    },
  };
}
