/** The six voices, top row first. */
export const TRACKS = [
  { id: 'kick', short: 'BD', name: 'KICK' },
  { id: 'snare', short: 'SD', name: 'SNARE' },
  { id: 'clap', short: 'CP', name: 'CLAP' },
  { id: 'closedHat', short: 'CH', name: 'CL HAT' },
  { id: 'openHat', short: 'OH', name: 'OP HAT' },
  { id: 'tom', short: 'LT', name: 'TOM' },
] as const;

export type TrackId = (typeof TRACKS)[number]['id'];

export const TRACK_COUNT = TRACKS.length;
export const STEPS = 16;

/** pattern[track][step] — true when that step plays. */
export type Pattern = readonly (readonly boolean[])[];

function check(track: number, step: number): void {
  if (!Number.isInteger(track) || track < 0 || track >= TRACK_COUNT) {
    throw new RangeError(`track out of range: ${track}`);
  }
  if (!Number.isInteger(step) || step < 0 || step >= STEPS) {
    throw new RangeError(`step out of range: ${step}`);
  }
}

export function emptyPattern(): Pattern {
  return Array.from({ length: TRACK_COUNT }, () => Array<boolean>(STEPS).fill(false));
}

export function isStepOn(p: Pattern, track: number, step: number): boolean {
  check(track, step);
  return p[track][step];
}

/** Returns a new pattern with one step set; the original is not changed. */
export function setStep(p: Pattern, track: number, step: number, on: boolean): Pattern {
  check(track, step);
  return p.map((row, t) => (t === track ? row.map((v, s) => (s === step ? on : v)) : row));
}

/** Returns a new pattern with one step flipped. */
export function toggleStep(p: Pattern, track: number, step: number): Pattern {
  return setStep(p, track, step, !isStepOn(p, track, step));
}

export function countSteps(p: Pattern): number {
  return p.reduce((n, row) => n + row.filter(Boolean).length, 0);
}

/** One string per track, `x` for on and `.` for off, e.g. "x...x...x...x...". */
export function patternToStrings(p: Pattern): string[] {
  return p.map((row) => row.map((v) => (v ? 'x' : '.')).join(''));
}

/** Inverse of patternToStrings. Spaces are ignored so groups can be written "x... x... ". */
export function patternFromStrings(rows: readonly string[]): Pattern {
  if (rows.length !== TRACK_COUNT) throw new RangeError(`expected ${TRACK_COUNT} rows, got ${rows.length}`);
  return rows.map((raw, t) => {
    const r = raw.replace(/\s+/g, '');
    if (r.length !== STEPS || /[^x.]/i.test(r)) throw new RangeError(`bad row ${t}: "${raw}"`);
    return [...r].map((c) => c.toLowerCase() === 'x');
  });
}
