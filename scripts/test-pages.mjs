import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createTestServer } from '@cloudflare/test-server';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, '.cloudflare/output');

export const kitchenWorker = (dist) => createTestServer({
  workers: [{ projectDir: resolve(dist) }],
});

export function collectBuild(dist) {
  rmSync(dist, { recursive: true, force: true });
  cpSync(join(output, 'v1/workers/default/assets'), dist, { recursive: true });
  cpSync(output, join(dist, '.cloudflare/output'), { recursive: true });
}

export function buildInto(dist, { stdio = 'pipe' } = {}) {
  const env = { ...process.env };
  delete env.KK_DATA;
  execFileSync(join(root, 'node_modules/.bin/astro'), ['build', '--outDir', resolve(dist)], { cwd: root, env, stdio });
  collectBuild(dist);
}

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
  collectBuild('dist');
  await renderTestPages('dist', exampleRecipes);
}
