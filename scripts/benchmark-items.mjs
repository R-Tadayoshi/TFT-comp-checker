// Compares the Item lab's best 3-item build per unit with an expert BIS list (bambootft).
//   node scripts/benchmark-items.mjs [--verbose]
// bis score: share of our 3 items that are in the expert's BIS. good score: share that are in BIS or Alt. Slams.
import { readFileSync } from 'node:fs';
import { buildFromSnapshot } from '../js/snapshot.js';
import { bestBuilds, guessMode } from '../js/engine.js';
import { context, itemRows, enoughData, mainRole } from '../js/realstats.js';

const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const bench = JSON.parse(readFileSync(new URL('../config/benchmarks/bamboo-19.1c.json', import.meta.url), 'utf8')).units;
const verbose = process.argv.includes('--verbose');
// --real <item-stats.json>: rank by real-game statistics where a champion has enough games, else by calculation.
const ri = process.argv.indexOf('--real');
const real = ri > 0 ? JSON.parse(readFileSync(process.argv[ri + 1], 'utf8')) : null;
let fromReal = 0;
let bisSum = 0, goodSum = 0, n = 0;
const rows = [];
for (const [name, ref] of Object.entries(bench)) {
  const c = data.champions.find((x) => x.name === name);
  if (!c) continue;
  const ctx = real ? context(real, name, null, mainRole(real, name, null)) : null;
  let ours;
  if (enoughData(ctx)) { fromReal++; ours = [...itemRows(ctx)].sort((a, b) => b[1].score - a[1].score).slice(0, 3).map(([k]) => k); }
  else ours = bestBuilds(c, 2, guessMode(c), data.items, 3, 1)[0].items.map((i) => i.name);
  const bis = new Set(ref.bis), good = new Set([...ref.bis, ...ref.alt]);
  const b = ours.filter((x) => bis.has(x)).length / 3, g = ours.filter((x) => good.has(x)).length / 3;
  bisSum += b; goodSum += g; n++;
  rows.push({ name, mode: guessMode(c), b, g, ours, bis: ref.bis });
}
rows.sort((a, b) => a.g - b.g || a.b - b.b);
if (verbose) for (const r of rows) console.log(`${r.name.padEnd(20)} ${r.mode.padEnd(8)} bis ${(r.b * 100).toFixed(0).padStart(3)}% good ${(r.g * 100).toFixed(0).padStart(3)}%  ours: ${r.ours.join(', ')}  |  BIS: ${r.bis.join(', ')}`);
if (real) console.log(`${fromReal} units ranked from ${real.meta.lobbies} real lobbies, the rest calculated`);
console.log(`${n} units: ${(100 * bisSum / n).toFixed(1)}% of our items are BIS, ${(100 * goodSum / n).toFixed(1)}% are BIS or a listed alternative`);
