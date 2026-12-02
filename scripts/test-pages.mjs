import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createTestHarness } from 'wrangler';

export const kitchenWorker = (dist) => createTestHarness({
  workers: [{ configPath: resolve(dist, 'server/wrangler.json') }],
});

// The offline checks read HTML files or serve them without the Worker to exercise phone-only storage.
export async function renderTestPages(dist, recipes, target = dist) {
  const server = kitchenWorker(dist);
  const paths = ['/', '/favorites/', '/week/', ...recipes.flatMap(({ id }) => [`/recipe/${id}/`, `/cook/${id}/`])];
  try {
    await server.listen();
    await Promise.all(paths.map(async (path) => {
      const response = await server.fetch(path);
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}\n${await response.text()}`);
      const file = resolve(target, `.${path}index.html`);
      const html = await response.text();
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, html);
    }));
  } finally {
    await server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { exampleRecipes } = await import('../src/data/examples.ts');
  await renderTestPages('dist', exampleRecipes);
}
