import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const keepAt = args.indexOf('--keep');
const keep = keepAt === -1 ? 5 : Number(args[keepAt + 1]);
if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep needs a whole number of at least 1.');

const wrangler = (...command) => JSON.parse(execFileSync('npx', ['wrangler', ...command, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
const worker = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').match(/"name"\s*:\s*"([^"]+)"/)[1];
const token = process.env.CLOUDFLARE_API_TOKEN ?? wrangler('auth', 'token').token;
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? wrangler('whoami').accounts[0].id;

const [current] = wrangler('deployments', 'list').sort((a, b) => b.created_on.localeCompare(a.created_on));
const live = new Set(current.versions.map(({ version_id }) => version_id));
const versions = wrangler('versions', 'list').sort((a, b) => b.metadata.created_on.localeCompare(a.metadata.created_on));
const old = versions.slice(keep).filter(({ id }) => !live.has(id));

console.log(`${worker}: ${versions.length} versions, keeping the newest ${keep} and any still serving traffic, removing ${old.length}.`);
for (const { id, number, metadata } of old) {
  if (dryRun) {
    console.log(`would remove #${number} ${id} from ${metadata.created_on}`);
    continue;
  }
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/workers/${worker}/versions/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Removing #${number} ${id} failed: ${response.status} ${await response.text()}`);
  console.log(`removed #${number} ${id} from ${metadata.created_on}`);
}
