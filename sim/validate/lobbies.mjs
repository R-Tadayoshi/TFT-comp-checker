// Level 1 accuracy test: replays real lobbies' final boards against each other and checks whether the simulator
// ranks the 8 boards like the real placements did.
//
//   node sim/validate/lobbies.mjs <matches-dir> [runs per pair] [max lobbies]
//
// Output: Spearman rank correlation per lobby (1 = perfect order, 0 = random), averaged, next to a naive baseline
// (the board's gold value), plus what the boards contained that the simulator cannot model yet.

import { readFileSync, readdirSync } from 'node:fs';
import { unitSpec } from '../core/build.js';
import { simulate } from '../core/harness.js';
import { buildFromSnapshot } from '../../js/snapshot.js';
import set19 from '../rules/set19/index.js';

const DIR = process.argv[2] || 'data/matches';
const RUNS = Number(process.argv[3] || 10);
const MAX = Number(process.argv[4] || 1e9);
const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const champById = new Map(data.champions.map((c) => [c.id, c]));
const itemById = new Map([...data.items, ...data.components].map((i) => [i.id, i]));
const traitById = new Map(data.traits.map((t) => [t.id, t.name]));

const missing = { units: new Map(), items: new Map(), radiant: 0, emblems: 0, unitsTotal: 0, itemsTotal: 0, tierA: 0 };
const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);

function resolveItem(id) {
  if (itemById.has(id)) return { name: itemById.get(id).name };
  const base = id.replace(/_?Radiant$/, '');
  if (base !== id && itemById.has(base)) { missing.radiant++; return { name: itemById.get(base).name, approx: 'radiant' }; }
  const em = /^DA_(.+19)_Emblem$/.exec(id);
  if (em && traitById.has('DA_' + em[1])) { missing.emblems++; return { trait: traitById.get('DA_' + em[1]) }; }
  return null;
}

// Default positioning: tanks and fighters (or range 1) in front, the rest in the back two rows, from the middle out.
function boardSpecs(player) {
  const front = [], back = [];
  for (const u of player.units) {
    missing.unitsTotal++;
    const c = champById.get(u.id);
    if (!c) { bump(missing.units, u.id); continue; }
    const items = [], extraTraits = [];
    for (const id of u.items) {
      missing.itemsTotal++;
      const r = resolveItem(id);
      if (!r) { bump(missing.items, id); continue; }
      if (r.trait) extraTraits.push(r.trait); else items.push(r.name);
    }
    if (set19.units[c.name]) missing.tierA++;
    const isFront = /Tank|Fighter/.test(c.role || '') || c.stats.range <= 1;
    (isFront ? front : back).push({ name: c.name, star: Math.min(3, u.star), items, extraTraits });
  }
  const cols = [3, 2, 4, 1, 5, 0, 6];
  const placed = [];
  front.forEach((u, i) => placed.push({ ...u, row: i < 7 ? 0 : 1, col: cols[i % 7] }));
  back.forEach((u, i) => placed.push({ ...u, row: i < 7 ? 3 : 2, col: cols[(i + 3) % 7] }));
  return () => {
    const specs = placed.map((p) => ({ ...unitSpec(data, set19, p), extraTraits: p.extraTraits }));
    set19.applyTraits(data, specs);
    return specs;
  };
}

const goldValue = (player) => player.units.reduce((s, u) => s + (u.rarity + 1) * Math.pow(3, u.star - 1) + u.items.length * 2, 0);

function spearman(pred, real) {
  const rank = (arr) => { const idx = arr.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]); const r = []; idx.forEach(([, i], k) => { r[i] = k + 1; }); return r; };
  const a = rank(pred), b = real;
  const n = a.length;
  const d2 = a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);
  return 1 - (6 * d2) / (n * (n * n - 1));
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'index.json').slice(0, MAX);
let simSum = 0, baseSum = 0, n = 0, top1 = 0, top4 = 0;
const t0 = Date.now();
for (const f of files) {
  const m = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'));
  if (m.set !== 19) continue;
  const players = m.players.slice().sort((a, b) => a.placement - b.placement);
  const boards = players.map(boardSpecs);
  const score = players.map(() => 0);
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
    const r = simulate(() => [boards[i](), boards[j]()], { runs: RUNS, seed: 1000 + i * 10 + j });
    score[i] += r.winRate; score[j] += 1 - r.winRate;
  }
  const real = players.map((p) => p.placement);
  const rs = spearman(score, real), rb = spearman(players.map(goldValue), real);
  simSum += rs; baseSum += rb; n++;
  const best = score.indexOf(Math.max(...score));
  if (real[best] === 1) top1++;
  if (real[best] <= 4) top4++;
  console.log(`${m.id}  sim ${rs.toFixed(2)}  baseline ${rb.toFixed(2)}`);
}
console.log(`\n${n} lobbies, ${RUNS} fights per pair, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(`rank correlation with real placements: simulator ${(simSum / n).toFixed(3)}, gold-value baseline ${(baseSum / n).toFixed(3)}`);
console.log(`simulator's strongest board finished 1st in ${top1}/${n}, top 4 in ${top4}/${n}`);
console.log(`coverage: ${(100 * missing.tierA / missing.unitsTotal).toFixed(0)}% of units have a real ability script; radiant items approximated ${missing.radiant}, emblems ${missing.emblems}`);
const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k.replace(/^DA_/, '')} ${v}`).join(', ');
console.log(`units not in the dataset: ${top(missing.units)}`);
console.log(`items not modelled (${[...missing.items.values()].reduce((a, b) => a + b, 0)}/${missing.itemsTotal}): ${top(missing.items)}`);
