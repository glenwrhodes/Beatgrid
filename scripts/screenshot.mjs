// Headless screenshot of the panel. Usage: npm run shot [-- name.png]
import { run, shotPath } from './harness.mjs';

const out = shotPath(process.argv[2] ?? 'panel.png');
await run(async ({ open }) => {
  const page = await open({ demo: true }); // as a fresh page opens: with the demo
  await page.waitForTimeout(200);
  await page.screenshot({ path: out });
  const size = await page.$eval('#panel', (c) => `${c.width}x${c.height}`);
  console.log(`screenshot: ${out} (canvas ${size})`);
});
