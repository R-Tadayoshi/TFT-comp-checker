// Compares our item recommendation with MetaTFT's real-game item popularity (a big sample, Platinum+).
//   node scripts/benchmark-metatft.mjs [--real item-stats.json] [--verbose]
// Score per unit: how many of our top 3 items are in MetaTFT's top 6 (loose), and in its top 3 (strict).
import { readFileSync } from 'node:fs';
import { buildFromSnapshot } from '../js/snapshot.js';
import { context, itemRows, enoughData, mainRole } from '../js/realstats.js';
import { bestBuilds } from '../js/engine.js';
import { guessMode } from '../js/engine.js';

const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const bench = JSON.parse(readFileSync(new URL('../config/benchmarks/metatft-19.1c.json', import.meta.url), 'utf8')).units;
const ri = process.argv.indexOf('--real');
const real = ri > 0 ? JSON.parse(readFileSync(process.argv[ri + 1], 'utf8')) : null;
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
const itemName = new Map(data.items.map((i) => [norm(i.name), i.name]));
const alias = { Seraphine: 'Seraphine', KSante: "K'Sante", Kaisa: "Kai'Sa", DrMundo: 'Dr. Mundo', MissFortune: 'Miss Fortune', TwistedFate: 'Twisted Fate', LeeSin: 'Lee Sin', BaronNashor: 'Baron Nashor', Akali_TrueDamage: 'Akali (True Damage)', AkaliKDA: 'Akali (K/DA)', RenataGlasc: 'Renata Glasc' };
let n = 0, loose = 0, strict = 0, fromReal = 0;
const rows = [];
for (const [key, list] of Object.entries(bench)) {
  const name = alias[key] || key;
  const c = data.champions.find((x) => x.name === name || norm(x.name) === norm(name));
  if (!c) continue;
  const top = list.map((x) => itemName.get(norm(x))).filter(Boolean);
  const ctx = real ? context(real, c.name, null, mainRole(real, c.name, null)) : null;
  let ours;
  if (enoughData(ctx)) { fromReal++; ours = [...itemRows(ctx)].sort((a, b) => b[1].score - a[1].score).slice(0, 3).map(([k]) => k); }
  else ours = bestBuilds(c, 2, guessMode(c), data.items, 3, 1)[0].items.map((i) => i.name);
  const l = ours.filter((x) => top.slice(0, 6).includes(x)).length / 3, s = ours.filter((x) => top.slice(0, 3).includes(x)).length / 3;
  n++; loose += l; strict += s;
  rows.push({ name: c.name, l, s, ours, top: top.slice(0, 4) });
}
rows.sort((a, b) => a.l - b.l || a.s - b.s);
if (process.argv.includes('--verbose')) for (const r of rows) console.log(r.name.padEnd(20), `top6 ${Math.round(r.l * 100)}%  top3 ${Math.round(r.s * 100)}%  ours: ${r.ours.join(', ')} | MetaTFT: ${r.top.join(', ')}`);
if (real) console.log(`${fromReal} units ranked from ${real.meta.lobbies} real lobbies, the rest calculated`);
console.log(`${n} units vs MetaTFT: ${(loose / n * 100).toFixed(1)}% of our top 3 are in MetaTFT's top 6, ${(strict / n * 100).toFixed(1)}% in its top 3`);
