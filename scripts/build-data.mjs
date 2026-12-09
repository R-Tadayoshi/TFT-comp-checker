// Downloads the CommunityDragon TFT dump and writes data/set.json for the current set.
//   node scripts/build-data.mjs                 current set
//   node scripts/build-data.mjs --set 17        a specific set
//   node scripts/build-data.mjs --in raw.json   use a local copy of the raw file
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDataset, RAW_URL } from '../js/slim.js';
import { ruleVarNames } from '../js/traits.js';
import { buildFromSnapshot, newestDataset } from '../js/snapshot.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

const cfg = await readFile(resolve(root, 'config/items.json'), 'utf8').then(JSON.parse).catch(() => ({}));
const rules = await readFile(resolve(root, 'config/traits.json'), 'utf8').then(JSON.parse).catch(() => ({}));
const input = flag('--in');
const wanted = flag('--set');

// CommunityDragon first (it is the live source). If that fails, or a snapshot in config/snapshots/
// is for a newer set than CommunityDragon has, the snapshot is used instead.
let cdragon = null;
let cdError = null;
try {
  const raw = input
    ? JSON.parse(await readFile(input, 'utf8'))
    : await fetch(flag('--url') || RAW_URL).then((r) => {
        if (!r.ok) throw new Error(`Download failed: HTTP ${r.status}`);
        return r.json();
      });
  cdragon = buildDataset(raw, { ...cfg, set: wanted, varNames: ruleVarNames(rules) });
} catch (err) {
  cdError = err;
}

const snapDir = resolve(root, 'config/snapshots');
const snapshots = [];
if (!wanted || !cdragon) {
  for (const f of (await readdir(snapDir).catch(() => [])).filter((n) => n.endsWith('.source.json'))) {
    const d = buildFromSnapshot(JSON.parse(await readFile(resolve(snapDir, f), 'utf8')));
    if (!wanted || d.meta.set === Number(wanted)) snapshots.push(d);
  }
}

const data = newestDataset([cdragon, ...snapshots]);
if (!data) throw cdError || new Error('No data source produced a dataset.');
if (data.meta.snapshot) {
  console.log(`Using the Set ${data.meta.set} snapshot` + (cdragon ? ` (CommunityDragon only has Set ${cdragon.meta.set})` : ` (CommunityDragon failed: ${cdError && cdError.message})`));
}
const out = flag('--out') || resolve(root, 'data/set.json');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(data));
const { set, setName, counts } = data.meta;
console.log(`Set ${set}${setName ? ' ' + setName : ''}: ${counts.champions} champions, ${counts.traits} traits, ${counts.items} items → ${out}`);
