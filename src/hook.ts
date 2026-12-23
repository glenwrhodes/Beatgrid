import { PATTERN_NAMES, slotOf, type Bank } from './core/bank';
import { patternToStrings, STEPS, TRACKS, type Pattern } from './core/pattern';
import { MAX_BPM, MIN_BPM } from './core/tempo';
import { MAX_SWING, MIN_SWING, swingDelay } from './core/timing';
import type { Transport } from './transport';
import { BUTTONS, knobBounds, padRect, patternButtonRect, PANEL_W, stepX, type ButtonId, type KnobId, type Rect } from './ui/layout';
import type { DebugView } from './ui/panel';

type Box = { x: number; y: number; width: number; height: number };

/**
 * Test hook on `window.beatgrid` for headless scripts. Positions are in
 * viewport CSS pixels, so they can go straight into `page.mouse.click(x, y)`.
 */
export interface BeatgridHook {
  /** 'capture' with ?capture=1 (page clock, no sound), otherwise 'audio'. */
  mode: 'audio' | 'capture';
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
  /** What the red display shows right now: the tempo, or the swing while it is being turned. */
  getDisplay(): { shows: 'tempo' | 'swing'; value: number };
  /** The last ~32 scheduled steps and their start times on the audio (or capture) clock, swing included. */
  getScheduledSteps(): { step: number; time: number }[];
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
  /** Slot on the grid, as its letter. `getPattern()` and `getPatternStrings()` read this one. */
  getSelectedPattern(): string;
  /** Put a slot on the grid by letter ('A'..'D') or index (0..3), like pressing its button; returns the letter now shown. */
  selectPattern(slot: string | number): string;
  /** Every slot's pattern as strings, keyed by letter. */
  getBankStrings(): Record<string, string[]>;
  /** Where a pattern button is (by letter or index), for clicking it with the mouse. */
  patternButtonBounds(slot: string | number): Box;
  patternButtonCenter(slot: string | number): { x: number; y: number };
}

declare global {
  interface Window {
    beatgrid: BeatgridHook;
  }
}

export interface HookDeps {
  getPattern: () => Pattern;
  getBank: () => Bank;
  /** Select by index; returns the index now selected. */
  selectPattern: (slot: number) => number;
  transport: Transport;
  engine: { mode: 'audio' | 'capture'; triggers: number[]; contextState: string; peak(): number };
  play: () => Promise<void>;
  stop: () => void;
  getTempo: () => number;
  setTempo: (bpm: number) => number;
  getSwing: () => number;
  setSwing: (percent: number) => number;
  getDisplay: () => { shows: 'tempo' | 'swing'; value: number };
  getDebug: () => boolean;
  setDebug: (on: boolean) => boolean;
  debugView: () => DebugView;
  waveformsReady: () => boolean;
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
    tempoRange: { min: MIN_BPM, max: MAX_BPM },
    getTempo: deps.getTempo,
    setTempo: deps.setTempo,
    swingRange: { min: MIN_SWING, max: MAX_SWING },
    getSwing: deps.getSwing,
    setSwing: deps.setSwing,
    swingDelay: (step, sw = deps.getSwing(), bpm = deps.getTempo()) => swingDelay(step, bpm, sw),
    getDisplay: deps.getDisplay,
    getScheduledSteps: () => transport.scheduledSteps(),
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
    getSelectedPattern: () => PATTERN_NAMES[deps.getBank().selected],
    selectPattern: (slot) => PATTERN_NAMES[deps.selectPattern(toSlot(slot))],
    getBankStrings: () =>
      Object.fromEntries(deps.getBank().patterns.map((p, i) => [PATTERN_NAMES[i], patternToStrings(p)])),
    patternButtonBounds: (slot) => toViewport(patternButtonRect(toSlot(slot))),
    patternButtonCenter: (slot) => center(toViewport(patternButtonRect(toSlot(slot)))),
  };
}
