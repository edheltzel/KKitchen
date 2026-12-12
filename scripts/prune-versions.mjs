import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false }, keep: { type: 'string', default: '5' } } });
const dryRun = !values.apply;
const keep = Number(values.keep);
if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep needs a whole number of at least 1.');

const wrangler = (...command) => JSON.parse(execFileSync('npx', ['wrangler', ...command, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
const worker = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').match(/"name"\s*:\s*"([^"]+)"/)[1];
const token = process.env.CLOUDFLARE_API_TOKEN ?? wrangler('auth', 'token').token;
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? (() => {
  const { accounts } = wrangler('whoami');
  if (accounts.length !== 1) throw new Error('Several Cloudflare accounts found. Set CLOUDFLARE_ACCOUNT_ID.');
  return accounts[0].id;
})();

const api = async (path, method = 'GET') => {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
  const text = await response.text();
  const body = (() => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  })();
  if (!response.ok || !body?.success) throw new Error(`${method} ${path} failed: ${response.status} ${body ? JSON.stringify(body.errors) : text.slice(0, 200)}`);
  return body;
};

const versions = [];
for (let page = 1; ; page++) {
  const { result } = await api(`/workers/workers/${worker}/versions?page=${page}&per_page=100`);
  versions.push(...result);
  if (result.length < 100) break;
}
versions.sort((a, b) => b.created_on.localeCompare(a.created_on));

const { deployments } = (await api(`/workers/scripts/${worker}/deployments`)).result;
const [current] = deployments.sort((a, b) => b.created_on.localeCompare(a.created_on));
const live = new Set(current.versions.map(({ version_id }) => version_id));
const old = versions.slice(keep).filter(({ id }) => !live.has(id));

console.log(`${worker}: ${versions.length} versions, keeping the newest ${keep} and any still serving traffic, removing ${old.length}.`);
for (const { id, number, created_on } of old) {
  if (dryRun) {
    console.log(`would remove #${number} ${id} from ${created_on}`);
    continue;
  }
  await api(`/workers/workers/${worker}/versions/${id}`, 'DELETE');
  console.log(`removed #${number} ${id} from ${created_on}`);
}
if (dryRun && old.length) console.log(`Preview only. Run npm run prune-versions -- --apply --keep ${keep} to remove them.`);
