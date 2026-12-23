/**
 * Seven-segment digits. Segment bits: a=top, b=top right, c=bottom right,
 * d=bottom, e=bottom left, f=top left, g=middle.
 */
export const SEG = { a: 1, b: 2, c: 4, d: 8, e: 16, f: 32, g: 64 } as const;

const DIGITS = [
  0b0111111, // 0: a b c d e f
  0b0000110, // 1: b c
  0b1011011, // 2: a b d e g
  0b1001111, // 3: a b c d g
  0b1100110, // 4: b c f g
  0b1101101, // 5: a c d f g
  0b1111101, // 6: a c d e f g
  0b0000111, // 7: a b c
  0b1111111, // 8: all
  0b1101111, // 9: a b c d f g
];

/** The pattern letters as a seven-segment display draws them: A b C d, plus '_' for a cursor. */
const LETTERS: Record<string, number> = {
  A: SEG.a | SEG.b | SEG.c | SEG.e | SEG.f | SEG.g,
  b: SEG.c | SEG.d | SEG.e | SEG.f | SEG.g,
  C: SEG.a | SEG.d | SEG.e | SEG.f,
  d: SEG.b | SEG.c | SEG.d | SEG.e | SEG.g,
  _: SEG.d,
  // For "Err".
  E: SEG.a | SEG.d | SEG.e | SEG.f | SEG.g,
  r: SEG.e | SEG.g,
};

/** Display form of a pattern letter: B and D are lower case, as on real seven-segment displays. */
export const SEGMENT_LETTER: Record<string, string> = { A: 'A', B: 'b', C: 'C', D: 'd' };

/** Segment mask for one character: a digit, ' ', '-', '_' or a pattern letter (A b C d). */
export function segmentsFor(ch: string): number {
  if (ch === ' ') return 0;
  if (ch === '-') return SEG.g;
  if (ch in LETTERS) return LETTERS[ch];
  const d = DIGITS[Number(ch)];
  if (d === undefined || ch.length !== 1) throw new RangeError(`no segments for "${ch}"`);
  return d;
}

/** A number right-aligned in `width` digits, blank-padded (no leading zeros). */
export function displayText(value: number, width = 3): string {
  const s = String(Math.round(value));
  return s.length >= width ? s.slice(-width) : ' '.repeat(width - s.length) + s;
}

export interface DigitStyle {
  /** Digit cell width and height in panel units. */
  w: number;
  h: number;
  /** Segment thickness. */
  t: number;
  /** How far the digit leans right at the top. */
  slant: number;
  on: string;
  off: string;
  glow: string;
}

/** Draw one digit cell at (x, y) = its top-left corner. */
export function drawDigit(g: CanvasRenderingContext2D, x: number, y: number, mask: number, s: DigitStyle): void {
  const { w, h, t } = s;
  const half = h / 2;
  const gap = 1.2;
  // Each segment as a hexagon between two points along its length.
  const horiz = (cx0: number, cx1: number, cy: number) => [
    [cx0 + gap, cy],
    [cx0 + gap + t / 2, cy - t / 2],
    [cx1 - gap - t / 2, cy - t / 2],
    [cx1 - gap, cy],
    [cx1 - gap - t / 2, cy + t / 2],
    [cx0 + gap + t / 2, cy + t / 2],
  ];
  const vert = (cx: number, cy0: number, cy1: number) => [
    [cx, cy0 + gap],
    [cx + t / 2, cy0 + gap + t / 2],
    [cx + t / 2, cy1 - gap - t / 2],
    [cx, cy1 - gap],
    [cx - t / 2, cy1 - gap - t / 2],
    [cx - t / 2, cy0 + gap + t / 2],
  ];
  const l = t / 2;
  const r = w - t / 2;
  const segs: [number, number[][]][] = [
    [SEG.a, horiz(l, r, t / 2)],
    [SEG.b, vert(r, t / 2, half)],
    [SEG.c, vert(r, half, h - t / 2)],
    [SEG.d, horiz(l, r, h - t / 2)],
    [SEG.e, vert(l, half, h - t / 2)],
    [SEG.f, vert(l, t / 2, half)],
    [SEG.g, horiz(l, r, half)],
  ];
  const shear = (px: number, py: number): [number, number] => [x + px + s.slant * (1 - py / h), y + py];

  for (const lit of [false, true]) {
    g.save();
    if (lit) {
      g.shadowColor = s.glow;
      g.shadowBlur = 10;
    }
    g.fillStyle = lit ? s.on : s.off;
    for (const [bit, pts] of segs) {
      if (((mask & bit) !== 0) !== lit) continue;
      g.beginPath();
      pts.forEach(([px, py], i) => {
        const [sx, sy] = shear(px, py);
        if (i === 0) g.moveTo(sx, sy);
        else g.lineTo(sx, sy);
      });
      g.closePath();
      g.fill();
    }
    g.restore();
  }
}
