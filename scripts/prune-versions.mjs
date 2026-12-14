import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import config from '../cloudflare.config.ts';

const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false }, keep: { type: 'string', default: '5' } } });
const dryRun = !values.apply;
const keep = Number(values.keep);
if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep needs a whole number of at least 1.');

const worker = config.worker.name;
const cf = (...command) => execFileSync('npx', ['cf', 'workers', ...command, '--worker', worker], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const all = (kind, pick) => {
  const items = [];
  for (let page = 1; ; page++) {
    const result = pick(JSON.parse(cf(kind, 'list', '--page', String(page), '--per-page', '100')));
    items.push(...result);
    if (result.length < 100) return items.sort((a, b) => b.created_on.localeCompare(a.created_on));
  }
};

const versions = all('versions', (result) => result);
const [current] = all('deployments', ({ deployments }) => deployments);
const live = new Set(current.versions.map(({ version_id }) => version_id));
const old = versions.slice(keep).filter(({ id }) => !live.has(id));

console.log(`${worker}: ${versions.length} versions, keeping the newest ${keep} and any still serving traffic, removing ${old.length}.`);
for (const { id, number, created_on } of old) {
  if (dryRun) {
    console.log(`would remove #${number} ${id} from ${created_on}`);
    continue;
  }
  cf('versions', 'delete', id, '--force');
  console.log(`removed #${number} ${id} from ${created_on}`);
}
if (dryRun && old.length) console.log(`Preview only. Run npm run prune-versions -- --apply --keep ${keep} to remove them.`);
