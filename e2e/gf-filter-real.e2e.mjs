// Headless-Chrome check of the "Gluten-free per source" filter chip on the REAL build (the three real recipes, no KK_DATA).
// It builds into a temp folder first, so it works whatever ./dist holds (npm test leaves the fixture build there), and
// it only reads: no deploy, no upload. Chrome quits about 30 s after launch, so the build is done before Chrome starts.
// Run: timeout 120 node e2e/gf-filter-real.e2e.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startHarness } from './harness.mjs';
import { gfFlow, leftOutCheck } from './gf-filter-flow.mjs';
import { buildInto, renderTestPages } from '../scripts/test-pages.mjs';
import { realNotes } from '../src/data/recipes.ts';

const out = mkdtempSync(join(tmpdir(), 'kk-gf-real-'));
buildInto(out);
await renderTestPages(out, realNotes);
const h = await startHarness({ dist: out });
try {
  await gfFlow(h, {
    total: 3,
    flagged: ['Fried Chicken', 'High Protein Brownies'], left: 'Slow Cooker Roast',
    time: '30', timeNames: ['High Protein Brownies'],
    meal: 'dinner', mealNames: ['Fried Chicken'],
    search: 'chicken', searchNames: ['Fried Chicken'],
    zeroSearch: 'pork', zero: ['time', '15'],
  });
  // The real build only: the flag-less roast never appears under the chip, and the Roast page has no label.
  await leftOutCheck(h, { id: 'slow-cooker-roast', name: 'real build: the roast', total: 3 });
} catch (e) {
  h.results.push({ name: 'script ran to the end', ok: false, detail: String(e?.message ?? e) });
}
rmSync(out, { recursive: true, force: true });
await h.finish();
