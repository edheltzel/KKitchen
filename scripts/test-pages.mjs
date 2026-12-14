import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createTestServer } from '@cloudflare/test-server';

const root = fileURLToPath(new URL('../', import.meta.url));


export const kitchenWorker = (dist) => createTestServer({
  workers: [{ projectDir: resolve(dist) }],
});

export function collectBuild(dist, project = root) {
  const output = join(project, '.cloudflare/output');
  rmSync(dist, { recursive: true, force: true });
  cpSync(join(output, 'v1/workers/default/assets'), dist, { recursive: true });
  cpSync(output, join(dist, '.cloudflare/output'), { recursive: true });
}

export function buildInto(dist, { stdio = 'pipe' } = {}) {
  const env = { ...process.env };
  delete env.KK_DATA;
  const project = mkdtempSync(join(tmpdir(), 'kk-worker-'));
  try {
    for (const file of ['.gitignore', 'src', 'public', 'astro.config.mjs', 'cloudflare.config.ts', 'package.json', 'tsconfig.json']) {
      cpSync(join(root, file), join(project, file), { recursive: true });
    }
    symlinkSync(join(root, 'node_modules'), join(project, 'node_modules'), 'dir');
    execFileSync(join(root, 'node_modules/.bin/astro'), ['build'], { cwd: project, env, stdio });
    collectBuild(dist, project);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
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
  collectBuild('dist');
  if (!process.argv.includes('--plain')) {
    const { exampleRecipes } = await import('../src/data/examples.ts');
    await renderTestPages('dist', exampleRecipes);
  }
}
