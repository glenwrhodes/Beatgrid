/**
 * Choke group bookkeeping: remembers sounds that can be cut off (open hats)
 * and hands back the ones a later hit should silence. Knows nothing about
 * audio; `T` is whatever handle the caller uses to silence a sound.
 */
export class ChokeGroup<T> {
  private ringing: { start: number; end: number; handle: T }[] = [];

  /** Remember a sound that rings from `start` until `end`. */
  add(start: number, end: number, handle: T): void {
    this.ringing.push({ start, end, handle });
  }

  /**
   * A choking hit at `time`: returns the sounds that started strictly before
   * it and are still ringing then, and forgets them. A sound starting at the
   * same moment is not choked, so an open hat on the same step as a closed
   * hat still plays.
   */
  choke(time: number): T[] {
    const hit = this.ringing.filter((r) => r.start < time && r.end > time);
    this.ringing = this.ringing.filter((r) => r.start >= time);
    return hit.map((r) => r.handle);
  }
}
