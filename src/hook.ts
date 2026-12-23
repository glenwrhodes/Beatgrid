import { patternToStrings, STEPS, TRACKS, type Pattern } from './core/pattern';
import { padRect, PANEL_W } from './ui/layout';

/**
 * Read-only test hook on `window.beatgrid` for headless scripts. Positions are
 * in viewport CSS pixels, so they can go straight into `page.mouse.click(x, y)`.
 */
export interface BeatgridHook {
  tracks: { id: string; short: string; name: string }[];
  steps: number;
  /** pattern[track][step], a copy. */
  getPattern(): boolean[][];
  /** One string per track: "x" on, "." off. */
  getPatternStrings(): string[];
  padBounds(track: number, step: number): { x: number; y: number; width: number; height: number };
  padCenter(track: number, step: number): { x: number; y: number };
}

declare global {
  interface Window {
    beatgrid: BeatgridHook;
  }
}

export function installHook(canvas: HTMLCanvasElement, getPattern: () => Pattern): void {
  const padBounds = (track: number, step: number) => {
    const box = canvas.getBoundingClientRect();
    const k = box.width / PANEL_W;
    const r = padRect(track, step);
    return { x: box.left + r.x * k, y: box.top + r.y * k, width: r.w * k, height: r.h * k };
  };
  window.beatgrid = {
    tracks: TRACKS.map((t) => ({ ...t })),
    steps: STEPS,
    getPattern: () => getPattern().map((row) => [...row]),
    getPatternStrings: () => patternToStrings(getPattern()),
    padBounds,
    padCenter(track, step) {
      const b = padBounds(track, step);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    },
  };
}
