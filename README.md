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

## Test hook

The page exposes a read-only `window.beatgrid` for headless scripts:

- `tracks`, `steps`: the six voices and the step count (16)
- `getPattern()`: `pattern[track][step]` as booleans
- `getPatternStrings()`: one string per track, e.g. `"x...x...x...x..."`
- `padCenter(track, step)`, `padBounds(track, step)`: where a pad is, in viewport CSS pixels, ready for `page.mouse.click(x, y)`

© 2026 Tiny Moosh Games Inc.
