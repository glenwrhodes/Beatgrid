import { describe, expect, it } from 'vitest';
import { ChokeGroup } from './choke';

describe('ChokeGroup', () => {
  it('chokes a sound that is still ringing', () => {
    const g = new ChokeGroup<string>();
    g.add(1, 1.4, 'open');
    expect(g.choke(1.25)).toEqual(['open']);
    expect(g.choke(1.3)).toEqual([]); // already choked
  });

  it('leaves alone a sound that has already finished', () => {
    const g = new ChokeGroup<string>();
    g.add(1, 1.4, 'open');
    expect(g.choke(1.5)).toEqual([]);
  });

  it('does not choke a sound starting at the same moment', () => {
    const g = new ChokeGroup<string>();
    g.add(2, 2.4, 'same-step');
    expect(g.choke(2)).toEqual([]);
    expect(g.choke(2.1)).toEqual(['same-step']); // but a later hit does
  });

  it('chokes every earlier sound still ringing', () => {
    const g = new ChokeGroup<number>();
    g.add(0, 0.4, 1);
    g.add(0.125, 0.525, 2);
    expect(g.choke(0.25)).toEqual([1, 2]);
  });
});
