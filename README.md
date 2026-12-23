# Beatgrid

A 16-step drum machine with synthesised drums and WAV export, built with TypeScript, an HTML canvas and Vite.

## Run it

```
npm install
npm start
```

Then open http://localhost:5173.

## Other commands

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Type-check and build to `dist/` |
| `npm run shot` | Headless screenshot to `shots/panel.png` using the installed Chrome |
| `npm run check:grid` | Headless check: clicks pads with the mouse and reads the pattern back |
| `npm run check:play` | Headless check: kick sound, Play/Stop, running light, capture mode |
| `npm run check:voices` | Headless check: every voice and the hi-hat choke measured from offline renders, then a live six-row beat |
| `npm run check:tempo` | Headless check: tempo knob by mouse, the display, exact step timing across a tempo change |

Play and stop with the buttons or the space bar. Drag the tempo knob up or down (Shift for fine steps), use the mouse wheel over it for one BPM at a time, or double-click it to go back to 120. The range is 60–200 BPM.

## Capture mode

Open `http://localhost:5173/?capture=1` for frame-by-frame recording. The running light and pad flashes follow the page clock (`performance.now()`) instead of the audio clock, and no sound is made (no AudioContext is created). A recorder that steps `performance.now()` steps the machine with it, and Play needs no user gesture.

## Test hook

The page exposes `window.beatgrid` for headless scripts:

- `mode`: `'audio'`, or `'capture'` with `?capture=1`
- `tracks`, `steps`: the six voices and the step count (16)
- `getPattern()`: `pattern[track][step]` as booleans
- `getPatternStrings()`: one string per track, e.g. `"x...x...x...x..."`
- `padCenter(track, step)`, `padBounds(track, step)`: where a pad is, in viewport CSS pixels, ready for `page.mouse.click(x, y)`
- `buttonCenter('play' | 'stop')`, `buttonBounds(...)`: the same for the transport buttons
- `play()`, `stop()`, `isPlaying()`: the transport. In audio mode the browser only starts sound after a click or key press on the page.
- `getPlayhead()`: step under the running light (0–15), or -1 when stopped
- `getStats()`: trigger count per track and the AudioContext state
- `getOutputPeak()`: loudest output sample in the last ~45 ms
- `getTempo()`, `setTempo(bpm)`, `tempoRange`: the tempo; `setTempo` rounds, clamps to 60–200 and returns the value used
- `knobCenter('tempo')`, `knobBounds('tempo')`: the knob, for dragging it with the mouse (up is faster, 2 px per BPM)

© 2026 Tiny Moosh Games Inc.
