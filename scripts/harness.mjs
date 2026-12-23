// Shared headless harness: starts Vite in-process, opens the page in the
// installed Chrome (headless, via playwright-core), runs a callback, then shuts
// everything down. Page errors fail the run.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 5199;

export function shotPath(name) {
  const p = resolve('shots', name);
  mkdirSync(dirname(p), { recursive: true });
  return p;
}

/**
 * run(fn) where fn({ browser, open }) and
 * open({ viewport, scale, query, init, demo }) returns a loaded page.
 * `init` is a function run in the page before any of its scripts.
 * Pages start empty (?demo=0), as the checks expect, unless `demo: true`
 * asks for the demo chain a fresh page normally opens with.
 */
export async function run(fn) {
  const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
  await server.listen();
  // --disable-gpu: headless Chrome's emulated GPU stalls the page for 0.2–1 s
  // when the canvas is redrawn outside a frame, which freezes the scheduler
  // and skips steps. A real browser with a real GPU doesn't do this, so the
  // checks use plain software drawing. Override with CHROME_ARGS.
  const args = (process.env.CHROME_ARGS ?? '--disable-gpu').split(' ').filter(Boolean);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args });
  const errors = [];
  const open = async ({ viewport = { width: 1328, height: 768 }, scale = 1, query = '', init, demo = false } = {}) => {
    if (!demo) query = query ? `${query}&demo=0` : '?demo=0';
    const page = await browser.newPage({ viewport, deviceScaleFactor: scale });
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    if (init) await page.addInitScript(init);
    await page.goto(`http://localhost:${PORT}/${query}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.beatgrid, null, { timeout: 5000 }).catch(() => {});
    return page;
  };
  let failed = false;
  try {
    await fn({ browser, open });
  } catch (e) {
    failed = true;
    console.error('FAIL:', e.message ?? e);
  } finally {
    await browser.close();
    await server.close();
  }
  if (errors.length) {
    console.error('page errors:\n' + errors.join('\n'));
    failed = true;
  }
  if (failed) process.exit(1);
}

export function expectEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}\n  expected ${e}\n  got      ${a}`);
  console.log(`ok - ${label}`);
}

/** 16-bit mono PCM WAV file from samples in -1..1. */
export function wav16(samples, sampleRate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return buf;
}
