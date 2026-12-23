# Beatgrid

A 16-step drum machine in the browser: six synthesised drum voices, four patterns, a pattern chain, swing, and WAV export of the chain that sounds exactly like what you hear. Built with TypeScript, an HTML canvas, Web Audio and Vite.

## Start it

You need [Node.js](https://nodejs.org/) 22 (what CI uses).

```
npm install
npm start
```

Then open http://localhost:5173. A fresh page opens with a short demo chain loaded: press **Space** (or **PLAY**) to hear it.

To build a static copy instead, `npm run build` writes it to `dist/`, and `npm run preview` serves that at http://localhost:4173.

## Controls

| To | With the mouse | Keyboard |
| --- | --- | --- |
| Play / stop | **PLAY** / **STOP** | **Space** |
| Turn a step on or off | Click its pad | |
| Change the tempo or swing | Drag the knob up or down (hold **Shift** for fine steps), or use the mouse wheel over it; double-click to reset | |
| Show pattern A–D | Click **A**–**D** | **1**–**4** |
| Copy the pattern on the grid | **COPY**, then the letter to copy it to | **C**, then **1**–**4**; **Esc** cancels |
| Write the chain | **CHAIN**, then letters; **CHAIN** again to finish | **1**–**4** add, **Backspace** removes the last, **Esc** finishes |
| Empty the chain | **CLR** | |
| Download the chain as a WAV | **EXPORT** | **E** |
| Show the debug view | | **D** |

Number keys pick patterns, rather than A–D, because C and D are taken by COPY and the debug view.

## Tempo and swing

- **Tempo:** 60–200 BPM; double-click resets it to 120.
- **Swing:** 50% (straight) to 75% (heavy shuffle); double-click resets it to 50%. Every second 16th is pushed later: at S% the first 16th of each pair takes S% of the pair's time. The red display shows the swing while you turn it, then goes back to the tempo.

Both take effect from the next step, so you can turn them while it plays.

## Patterns

Four patterns, **A** to **D**, each with its own steps. Click a pattern key (or press **1**–**4**) to show that pattern on the grid and edit it; the other patterns keep their steps. The selected key stays pushed in with its LED lit, and a small orange dot under a letter means that pattern has steps in it.

While playing, pressing another pattern key **cues** it: the current pattern plays to the end of its bar and the new one comes in on the next step 1. Until then the cued key blinks in time, lit for the first half of each beat. The grid follows what you hear, switching when the running light reaches step 1. Press the playing pattern's key to cancel a cue. A cue made in the last ~0.1 s of a bar, after the next bar has already been scheduled, takes effect a bar later. Stop leaves the grid on the pattern that was playing, and Play starts from it.

**Copy:** press **COPY** (or **C**), then a pattern key: the pattern on the grid is copied into that slot, replacing what was there, and that slot is selected (or cued, while playing) so you can start changing the copy. The copy is separate: changing it leaves the original alone. While COPY is armed its key stays in with the LED lit and the caption over the letters says what will be copied. **Esc**, COPY again, or the letter already on the grid cancels.

## Pattern chain

The red window under the grid holds the **chain**: up to 16 patterns in play order, one cell under each step column, with B and D shown as **b** and **d** the way seven-segment displays draw them. Press **CHAIN** to turn on write mode (its LED lights and the caption over the letters says ADD TO CHAIN): each pattern key (or 1–4) then adds that letter to the end of the chain, and a cursor marks the next free cell. In write mode the letters don't select or cue anything. **Backspace** removes the last entry, **CLR** empties the chain, and **CHAIN** again or **Esc** leaves write mode. COPY and CHAIN cancel each other.

**Playing a chain:** when the chain isn't empty, Play starts at its first cell and each bar plays the next one, looping back to the start after the last. The cell being heard glows, and the grid and the pattern keys show its pattern, changing as the running light reaches step 1. While a chain plays, the chain decides every bar, so pattern keys don't cue anything (in write mode they still add to the chain). Changes to the chain while playing count from the next bar line. CLR while playing leaves the current pattern playing, with cueing back as normal. Stop leaves the grid on the pattern last heard; Play starts the chain from the top again. With an empty chain, playback works as before.

## WAV export

Press **EXPORT** (or **E**) and the browser downloads the chain as a WAV file named after it, e.g. `beatgrid-AABC-120bpm.wav` (without a chain, the pattern on the grid: `beatgrid-B-96bpm.wav`; with swing, `-swing62` is added). While it renders, the red display runs a dash under EXPORT · RENDERING and the EXPORT key stays lit; then it shows SAVED · BARS with the number of bars for a moment, or Err if something went wrong. It renders in the background, so the beat keeps playing if you export while it plays. A short chain takes well under a second; the longest (16 bars at 60 BPM, 64 s of audio) a few seconds.

The file is a 16-bit stereo WAV at 44.1 kHz:

- **What's in it:** one pass of the chain from Play (or one bar of the pattern on the grid when there's no chain), at the current tempo and swing, followed by the ring-out of the last hits until it is silent at 16 bits.
- **Beat 1 is on sample 0,** so the bars line up with a sequencer's grid when you drop the file in.
- **It sounds like what you hear.** It is rendered offline through the same code as live playback: the same master chain (`buildMaster(ctx)` in `src/audio/master.ts`), the same voices, and the real `Transport` with its `StepSequencer`, swing rule and chain logic, driven on a virtual clock (`src/exportPlan.ts`) into an `OfflineAudioContext` (`src/audio/render.ts`). `npm run check:export` records the chain playing live and compares it with the file bar for bar.

All sound goes through a limiter whose built-in look-ahead delays everything by about 6 ms; it is the same for every sound, so the timing between hits is unchanged. The export measures that delay at its sample rate (a click sent through the real chain) and cuts exactly that much from the start. The limiter also needs ~0.1 s of silence to settle after the audio starts, so the first Play after loading the page waits until it has (about 0.1 s longer than later Plays), and the export renders the same settling time before beat 1.

Chrome's offline renderer isn't bit-for-bit repeatable (samples vary by ~1e-7 between renders), so two exports of the same chain can differ by one 16-bit step in a handful of samples, about −130 dB.

## The demo

A fresh page opens with a four-bar demo, chain **A A B C** at 120 BPM with a light 54% swing: A is the groove, B a variation that ends on an open hat (cut short by the next closed hat), C a fill on snare and tom. D is left empty. It's defined in `src/core/demo.ts`. Nothing is saved between visits yet, so every page load starts with the demo; open the page with `?demo=0` to start with an empty panel.

## Options in the address bar

| Option | What it does |
| --- | --- |
| `?demo=0` | Start with an empty panel instead of the demo |
| `?debug=1` | Start with the debug view on (same as pressing **D**) |
| `?capture=1` | Capture mode, for recording the panel frame by frame (below) |

They can be combined, e.g. `?capture=1&demo=0`.

**Debug view** (**D** or `?debug=1`) shows what is normally invisible:

- **Timing strip** under the chain window: a faint line for each step on the straight grid, under its pad, and an orange tick where the step really lands. With swing, every second tick slides right, with an arrow and its delay in ms. While playing, the ticks are measured from the scheduler's actual step times ("SCHEDULED TIMES") and a green cursor sweeps the bar; when stopped they show what the swing rule predicts.
- **Waveforms:** each row's label shows a picture of that voice, rendered once offline with the real voice code. Each picture spans the voice's own length, printed in its corner.

**Capture mode** (`?capture=1`): the running light and pad flashes follow the page clock (`performance.now()`) instead of the audio clock, and no sound is made (no AudioContext is created). A recorder that steps `performance.now()` steps the machine with it, and Play needs no user gesture. The debug view and the export both work in capture mode, since they render offline.

## Development

| Command | What it does |
| --- | --- |
| `npm start` (or `npm run dev`) | Dev server at http://localhost:5173 |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the built `dist/` |
| `npm run shot` | Headless screenshot of a fresh page to `shots/panel.png` |
| `npm run check:grid` | Clicks pads with the mouse and reads the pattern back |
| `npm run check:play` | Kick sound, Play/Stop, running light, capture mode |
| `npm run check:voices` | Every voice and the hi-hat choke measured from offline renders, then a live six-row beat |
| `npm run check:tempo` | Tempo knob by mouse, the display, exact step timing across a tempo change |
| `npm run check:swing` | Swing knob by mouse, exact swung step times, live straight-to-shuffle measured from the scheduled audio times |
| `npm run check:debug` | D toggles the debug view, off-beat ticks slide right as the swing knob turns, waveforms drawn, capture mode |
| `npm run check:patterns` | A beat in A, B empty, edits in B, back to A by key and button with the beat intact, keys 1–4 |
| `npm run check:cue` | A key pressed while playing cues its pattern, blinks in time, and takes over at the bar line; records the real output and checks the new pattern is heard on the one (saves `shots/cue-recording.wav`) |
| `npm run check:copy` | COPY then a letter; copy A into C, change C, A unchanged; keyboard, cancelling, copying while playing |
| `npm run check:chain` | CHAIN write mode, letters building up A A B C in the chain window, Backspace, 16-entry limit, CLR, debug strip under the chain row |
| `npm run check:chain-play` | A chain of A A B C plays bar by bar with the cell lit and the grid following; records the real output and tells the bars apart by their hits and brightness (saves `shots/chain-recording.wav`) |
| `npm run check:export` | The WAV export's format, beat 1 on sample 0, ring-out, bars A A B C, swing to the sample, the same kick everywhere; then the chain recorded live and the export compared bar for bar (saves `shots/export-chain.wav`, `shots/export-live.wav`) |
| `npm run check:export-button` | Clicking EXPORT downloads `beatgrid-AABC-120bpm.wav` (format, contents), the display while rendering and after, E key, the name without a chain and with swing, exporting while playing |
| `npm run check:demo` | A fresh page opens with the demo A A B C loaded; Space plays the four bars (recorded and compared bar by bar); `?demo=0` starts empty (saves `shots/demo-recording.wav`) |

**CI:** `.github/workflows/ci.yml` runs the type-check, the unit tests and the build on every push (Node 22, Ubuntu). It is a check only: nothing is released or deployed.

**The headless checks** (`check:*`) start Vite themselves and drive the installed Chrome headless through `playwright-core` (set `CHROME_PATH` if it isn't at the usual place), using the real mouse and keyboard and, in audio mode, recording the real output. They aren't run in CI. Pages they open start empty (`?demo=0`) unless a check asks for the demo. Chrome runs with `--disable-gpu`: headless Chrome's emulated GPU stalls the page for up to a second when the canvas redraws outside a frame, which would make the scheduler skip steps. Set `CHROME_ARGS` to override.

### Test hook

The page exposes `window.beatgrid` for headless scripts. Positions are in viewport CSS pixels, ready for `page.mouse.click(x, y)`.

- `mode`: `'audio'`, or `'capture'` with `?capture=1`; `demo`: whether the page opened with the demo chain
- `tracks`, `steps`: the six voices and the step count (16)
- `getPattern()`: `pattern[track][step]` as booleans, for the pattern on the grid
- `getPatternStrings()`: one string per track, e.g. `"x...x...x...x..."`
- `padCenter(track, step)`, `padBounds(track, step)`: where a pad is, in viewport CSS pixels, ready for `page.mouse.click(x, y)`
- `buttonCenter('play' | 'stop')`, `buttonBounds(...)`: the same for the transport buttons
- `play()`, `stop()`, `isPlaying()`: the transport. In audio mode the browser only starts sound after a click or key press on the page.
- `getPlayhead()`: step under the running light (0–15), or -1 when stopped
- `getStats()`: trigger count per track and the AudioContext state
- `getOutputPeak()`: loudest output sample in the last ~45 ms
- `pressExport()`: like clicking EXPORT; downloads the file and resolves with `{ fileName, bytes, bars, renderMs }` (or `null` if one was already rendering); `getExportState()`, `getLastExport()`, `exportButtonCenter()`, `exportButtonBounds()`
- `exportWav({ sampleRate? })`: renders and encodes the export (see above) and returns `{ base64, bytes, sampleRate, channels, bars, barSeconds, seconds, trimmedFrames, hits, chain, bpm, swing }`, where `base64` is the whole WAV file
- `recordOutput(seconds)`: audio mode only; records what goes to the speakers, sample by sample. `startTime` is the audio-clock time of the first sample, on the same clock as `getScheduledSteps()`, and `gaps` counts missing blocks (should be 0)
- `getTempo()`, `setTempo(bpm)`, `tempoRange`: the tempo; `setTempo` rounds, clamps to 60–200 and returns the value used
- `getSwing()`, `setSwing(percent)`, `swingRange`: the swing; `setSwing` rounds, clamps to 50–75 and returns the value used
- `swingDelay(step, swing?, bpm?)`: how late a step starts, in seconds, by the app's own swing rule
- `getDisplay()`: what the red display shows, `{ shows, value, label, text }`: `shows` is `'tempo'`, `'swing'`, `'rendering'`, `'exported'` (value = bars saved) or `'error'`; `label` is the caption over it and `text` its three characters
- `getScheduledSteps()`: the last ~32 scheduled steps with their start times on the audio (or capture) clock, swing included, the pattern letter each was played from, the tracks sent to the engine, and the chain cell its bar came from (`chainCell`, or `null`)
- `knobCenter(id)`, `knobBounds(id)` for `'tempo'` and `'swing'`: the knobs, for dragging with the mouse (up increases; tempo 2 px per BPM, swing 4 px per %)
- `getDebug()`, `setDebug(on)`, `waveformsReady()`: the debug view
- `getTimingTicks()`: the timing strip as drawn — per step its offset in ms and the viewport x of its tick and grid line, plus `source` (`'scheduled'` or `'predicted'`)
- `patternNames`: `['A', 'B', 'C', 'D']`
- `getSelectedPattern()`: the pattern on the grid, by letter (while playing, the one under the running light)
- `selectPattern(slot)`: press a pattern key by letter or index 0–3; stopped it shows at once, playing it is cued for the next bar line. Returns the letter on the grid
- `getCuedPattern()`: the letter waiting for the bar line, or `null`
- `getPatternKeys()`: per key `{ name, selected, cued, led }`, as drawn this frame
- `getChain()`: the chain as letters, e.g. `"AABC"`; `getChainCells()`: the 16 cells as shown (a letter, `'_'` for the cursor, `''` empty)
- `getChainPosition()`: the chain cell (0–15) being heard, lit in the window; `null` when no chain is playing
- `getChainWrite()`, `pressChain()`, `pressClear()`: write mode, CHAIN and CLR; `chainKeyCenter('chain' | 'clr')`, `chainKeyBounds(...)`, `chainCellBounds(i)` for the mouse
- `pressCopy()`, `getCopyArmed()`: the COPY key (arms, or cancels); `copyButtonCenter()`, `copyButtonBounds()` for clicking it
- `getBankStrings()`: every pattern as strings, keyed by letter
- `patternButtonCenter(slot)`, `patternButtonBounds(slot)`: where a pattern key is, for clicking it with the mouse
- `getStats()` also reports scheduler health: `skippedSteps`, `lateSteps`, and the longest gap between scheduler ticks on the audio clock (`maxTickGap`) and the page clock (`maxTickGapPage`)

© 2026 Tiny Moosh Games Inc.
