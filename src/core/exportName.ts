import { DEFAULT_SWING } from './timing';

/**
 * File name for an export: the chain's letters (or the grid's pattern when
 * there is no chain) and the tempo, plus the swing when it isn't straight.
 * e.g. "beatgrid-AABC-120bpm.wav", "beatgrid-B-96bpm-swing62.wav".
 */
export function exportFileName(chain: string, gridLetter: string, bpm: number, swing: number): string {
  const what = chain.length > 0 ? chain : gridLetter;
  const swung = Math.round(swing) !== DEFAULT_SWING ? `-swing${Math.round(swing)}` : '';
  return `beatgrid-${what}-${Math.round(bpm)}bpm${swung}.wav`;
}
