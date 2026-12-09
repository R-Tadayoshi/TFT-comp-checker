// For many units: simulate adding each single item, rank by damage dealt, and compare with real high-elo item
// popularity (Spearman + overlap of top 6). Tells us where simulated item advice can be trusted.
//   node sim/experiments/item-agreement.mjs <item-stats.json> [runs] [unit,unit,...]
import { readFileSync, writeFileSync } from 'node:fs';
import { unitSpec } from '../core/build.js';
import { simulate } from '../core/harness.js';
import { buildFromSnapshot } from '../../js/snapshot.js';
import set19 from '../rules/set19/index.js';

const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const real = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const RUNS = Number(process.argv[3] || 60);
const only = process.argv[4] ? process.argv[4].split(',') : null;
const champ = new Map(data.champions.map((c) => [c.name, c]));
const S = (name, star, items, row, col) => unitSpec(data, set19, { name, star, items, row, col });
const filler = ['Garen', 'Zac', 'Leona', 'Thresh', 'Alistar', 'Jinx'].filter((n) => champ.has(n));
const tank = (c) => (c.range || 1) <= 1;
const mine = (name, items) => {
  const c = champ.get(name);
  const team = [S(name, 2, items, tank(c) ? 1 : 3, 3)];
  const used = new Set([name]);
  const spots = [[0, 1], [0, 3], [0, 5], [1, 2], [1, 4], [3, 1]];
  for (const f of filler) if (!used.has(f) && team.length < 7) { const p = spots[team.length - 1]; team.push(S(f, 2, [], p[0], p[1])); used.add(f); }
  return team;
};
const enemy = () => [S('Garen', 2, ["Warmog's Armor", 'Bramble Vest', "Dragon's Claw"], 0, 3), S('Zac', 2, ['Gargoyle Stoneplate', 'Sunfire Cape'], 0, 2), S('Leona', 2, [], 0, 4),
  S('Jinx', 2, ["Guinsoo's Rageblade", 'Infinity Edge', 'Last Whisper'], 3, 0), S('Ahri', 2, ['Jeweled Gauntlet', "Archangel's Staff", 'Blue Buff'], 3, 6), S('Thresh', 2, [], 3, 3), S('Alistar', 2, [], 1, 3)];
const run = (name, it) => simulate(() => { const a = mine(name, it), b = enemy(); set19.applyTraits(data, a); set19.applyTraits(data, b); return [a, b]; }, { runs: RUNS });
const rank = (arr) => { const o = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); const r = new Array(arr.length); o.forEach(([, i], k) => { r[i] = k; }); return r; };
const spearman = (a, b) => { const x = rank(a), y = rank(b), n = a.length; let d = 0; for (let i = 0; i < n; i++) d += (x[i] - y[i]) ** 2; return 1 - (6 * d) / (n * (n * n - 1)); };

const units = (only || Object.entries(real.units).filter(([k, u]) => u.n >= 200 && champ.has(k)).sort((a, b) => b[1].n - a[1].n).map(([k]) => k));
const out = {};
for (const name of units) {
  const u = real.units[name]; if (!u || !champ.has(name)) continue;
  const base = run(name, []); const me = (r) => r.units.find((x) => x.team === 0 && x.name === name);
  const b = me(base).dealt || 1;
  const items = data.items.filter((it) => it.name !== "Thief's Gloves");
  const sim = items.map((it) => { const r = run(name, [it.name]); return { name: it.name, v: me(r).dealt / b + r.winRate }; });
  const realScore = (nm) => { const e = u.items[nm]; return e ? e[0] / u.n : 0; };
  const rho = spearman(sim.map((s) => s.v), sim.map((s) => realScore(s.name)));
  const top = (arr, k) => new Set(arr.slice(0, k).map((s) => s.name));
  const simTop = top([...sim].sort((a, c) => c.v - a.v), 6);
  const realTop = top(sim.map((s) => ({ name: s.name, v: realScore(s.name) })).sort((a, c) => c.v - a.v), 6);
  const overlap = [...simTop].filter((x) => realTop.has(x)).length;
  out[name] = { rho: +rho.toFixed(2), overlap, simTop: [...simTop] };
  console.log(`${name.padEnd(12)} rho ${rho.toFixed(2)}  top6 overlap ${overlap}/6  sim: ${[...simTop].join(', ')}`);
}
writeFileSync(process.env.OUT || '/tmp/item-agreement.json', JSON.stringify(out, null, 1));
const v = Object.values(out); console.log(`mean rho ${(v.reduce((s, x) => s + x.rho, 0) / v.length).toFixed(2)}, mean overlap ${(v.reduce((s, x) => s + x.overlap, 0) / v.length).toFixed(1)}/6 over ${v.length} units`);
