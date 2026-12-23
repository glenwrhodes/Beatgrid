import { describe, expect, it } from 'vitest';
import { exportFileName } from './exportName';

describe('export file name', () => {
  it('names the chain and the tempo', () => {
    expect(exportFileName('AABC', 'A', 120, 50)).toBe('beatgrid-AABC-120bpm.wav');
  });
  it('uses the pattern on the grid when there is no chain', () => {
    expect(exportFileName('', 'B', 96, 50)).toBe('beatgrid-B-96bpm.wav');
  });
  it('adds the swing only when it is not straight', () => {
    expect(exportFileName('ABCD', 'A', 140, 62)).toBe('beatgrid-ABCD-140bpm-swing62.wav');
    expect(exportFileName('A', 'A', 140, 50)).toBe('beatgrid-A-140bpm.wav');
  });
  it('is safe as a file name: letters, digits and dashes only', () => {
    expect(exportFileName('ABCDABCDABCDABCD', 'A', 200, 75)).toMatch(/^[A-Za-z0-9-]+\.wav$/);
  });
});
