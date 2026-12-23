import type { Bank } from './bank';
import type { Chain } from './chain';
import { emptyPattern, patternFromStrings, type Pattern } from './pattern';

/**
 * The demo a fresh page opens with, so the panel isn't empty: a four-bar
 * phrase, A A B C. A is the groove, B a variation with an open hat (cut by
 * the next closed hat: the choke), C a fill on snare and tom. D is left empty.
 * Rows: kick, snare, clap, closed hat, open hat, tom.
 */
const A = patternFromStrings([
  'x... ..x. x... ....',
  '.... x... .... x...',
  '.... .... .... ....',
  'x.x. x.x. x.x. x.x.',
  '.... .... .... ....',
  '.... .... .... ....',
]);
const B = patternFromStrings([
  'x... ..x. x.x. ....',
  '.... x... .... x...',
  '.... .... .... x...',
  'x.x. x.x. x.x. x...',
  '.... .... .... ..x.',
  '.... .... .... ....',
]);
const C = patternFromStrings([
  'x... ..x. x... ....',
  '.... x... .... .xxx',
  '.... .... .... x...',
  'x.x. x.x. x... ....',
  '.... .... .... ....',
  '.... .... ..x. x...',
]);

export const DEMO: { patterns: readonly Pattern[]; chain: Chain; bpm: number; swing: number } = {
  patterns: [A, B, C, emptyPattern()],
  chain: [0, 0, 1, 2],
  bpm: 120,
  swing: 54,
};

/** The demo's patterns as a bank, with A on the grid. */
export function demoBank(): Bank {
  return { patterns: DEMO.patterns, selected: 0 };
}
