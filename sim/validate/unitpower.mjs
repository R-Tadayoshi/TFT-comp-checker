// Fixed-setup test: each unit alone (2-star, no items) beside a fixed tank line vs a fixed enemy team.
// Prints damage dealt per second alive, by cost, so outliers stand out. node sim/validate/unitpower.mjs
import { readFileSync } from 'node:fs';
import { unitSpec } from '../core/build.js';
import { simulate } from '../core/harness.js';
import { buildFromSnapshot } from '../../js/snapshot.js';
import set19 from '../rules/set19/index.js';
const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const mk = (names, star, mine) => () => { const specs = names.map((n, i) => unitSpec(data, set19, { name: n, star, row: mine ? (i < 2 ? 0 : 3) : (i < 2 ? 0 : 3), col: [2, 4, 1, 5, 3][i % 5] })); return specs; };
const enemy = ['Garen', 'Leona', 'Jinx', 'Lux'];
const rows = [];
for (const c of data.champions) {
  if (!set19.units[c.name] && false) continue;
  const star = c.cost >= 4 ? 2 : 2;
  const mine = () => { const s = ['Garen', 'Leona'].filter((n) => n !== c.name).slice(0, 2).map((n, i) => unitSpec(data, set19, { name: n, star: 2, row: 0, col: [2, 4][i] })); s.push(unitSpec(data, set19, { name: c.name, star, row: 3, col: 3 })); return s; };
  const them = () => enemy.map((n, i) => unitSpec(data, set19, { name: n, star: 2, row: i < 2 ? 0 : 3, col: [2, 4, 1, 5][i] }));
  let r; try { r = simulate(() => [mine(), them()], { runs: 6, seed: 5 }); } catch (e) { continue; }
  const u = r.units.find((x) => x.team === 0 && x.name === c.name); if (!u) continue;
  rows.push({ name: c.name, cost: c.cost, dealt: u.dealt, taken: u.taken, healed: u.healed, surv: u.survived, win: r.winRate });
}
for (const cost of [1, 2, 3, 4, 5]) {
  const g = rows.filter((r) => r.cost === cost).sort((a, b) => b.dealt - a.dealt);
  if (!g.length) continue; const m = g.reduce((s, r) => s + r.dealt, 0) / g.length;
  console.log(`-- cost ${cost}: mean dealt ${Math.round(m)}`);
  for (const r of g) console.log(`${r.name.padEnd(18)} dealt ${String(Math.round(r.dealt)).padStart(6)} (${(r.dealt / m).toFixed(2)}x) taken ${Math.round(r.taken)} healed ${Math.round(r.healed)} surv ${r.surv.toFixed(2)}`);
}
