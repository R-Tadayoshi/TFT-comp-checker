// Level 1 accuracy test: replays real lobbies' final boards against each other and checks whether the simulator
// ranks the 8 boards like the real placements did.
//
//   node sim/validate/lobbies.mjs <matches-dir> [runs per pair] [max lobbies]
//
// Output: Spearman rank correlation per lobby (1 = perfect order, 0 = random), averaged, next to a naive baseline
// (the board's gold value), plus what the boards contained that the simulator cannot model yet.

//   COMPS=1 node sim/validate/lobbies.mjs <matches-dir> 1   (comp-level test: win rate of each comp vs its real average placement; env MINN, FIELD, PER)
import { readFileSync, readdirSync } from 'node:fs';
import { unitSpec, pushFlat } from '../core/build.js';
import { simulate } from '../core/harness.js';
import { buildFromSnapshot } from '../../js/snapshot.js';
import set19 from '../rules/set19/index.js';

const DIR = process.argv[2] || 'data/matches';
const RUNS = Number(process.argv[3] || 10);
const MAX = Number(process.argv[4] || 1e9);
const SKIP = Number(process.env.SKIP || 0);
const RULES = process.env.RULES ? JSON.parse(process.env.RULES) : undefined;
if (process.env.ITEM_SCALE) set19.itemStatScale = Number(process.env.ITEM_SCALE);
const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const champById = new Map(data.champions.map((c) => [c.id, c]));
const champByName = new Map(data.champions.map((c) => [c.name, c.id]));
const itemById = new Map([...data.items, ...data.specialItems, ...data.components].map((i) => [i.id, i]));
const traitById = new Map(data.traits.map((t) => [t.id, t.name]));

const missing = { units: new Map(), items: new Map(), radiant: 0, emblems: 0, unitsTotal: 0, itemsTotal: 0, tierA: 0 };
const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);

const extraStats = data.meta.extraItemStats || {};
// Radiant: the normal item's effect with the radiant's own (bigger) flat stats. Emblem: its trait plus its stats.
// Artifact and other items with known stats: stats only (their effects are not simulated).
function resolveItem(id) {
  if (itemById.has(id)) return { name: itemById.get(id).name };
  const base = id.replace(/_?Radiant$/, '');
  if (base !== id && itemById.has(base)) { missing.radiant++; return { name: itemById.get(base).name, replaceFlat: extraStats[id] }; }
  const em = /^DA_(.+19)_Emblem$/.exec(id);
  if (em && traitById.has('DA_' + em[1])) { missing.emblems++; return { trait: traitById.get('DA_' + em[1]), flat: extraStats[id] }; }
  if (extraStats[id] && Object.keys(extraStats[id]).length) { missing.statsOnly = (missing.statsOnly || 0) + 1; return { flat: extraStats[id] }; }
  return null;
}

// Default positioning: tanks and fighters (or range 1) in front, the rest in the back two rows, from the middle out.
function boardSpecs(player, level = 8) {
  const front = [], back = [];
  for (const u of player.units) {
    missing.unitsTotal++;
    const c = champById.get(u.id);
    if (!c) { bump(missing.units, u.id); continue; }
    const items = [], extraTraits = [], extraFlat = [];
    for (const id of u.items) {
      missing.itemsTotal++;
      const r = resolveItem(id);
      if (!r) { bump(missing.items, id); continue; }
      if (r.trait) extraTraits.push(r.trait);
      if (r.name) items.push(r.name);
      if (r.flat) extraFlat.push(r.flat);
      if (r.replaceFlat) extraFlat.push({ __radiant: r.name, ...r.replaceFlat });
    }
    if (set19.units[c.name]) missing.tierA++;
    const isFront = /Tank|Fighter/.test(c.role || '') || c.stats.range <= 1;
    (isFront ? front : back).push({ name: c.name, star: Math.min(3, u.star), items, extraTraits, extraFlat });
  }
  const placed = [];
  const POS = process.env.POS || 'range'; // tested on 150 lobbies: range 0.773, random 0.763, mid 0.755, hp 0.753 (rank correlation)
  const fcols = [3, 2, 4, 1, 5, 0, 6], bcols = [0, 6, 1, 5, 2, 4, 3];
  const hpOf = (u) => (champById.get(champByName.get(u.name))?.stats.hp || 0) * Math.pow(1.8, u.star - 1);
  let seed = 7 + player.units.length * 31 + (player.placement || 0);
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  if (POS === 'mid') { // middle-out on both rows
    const cols = [3, 2, 4, 1, 5, 0, 6];
    front.forEach((u, i) => placed.push({ ...u, row: i < 7 ? 0 : 1, col: cols[i % 7] }));
    back.forEach((u, i) => placed.push({ ...u, row: i < 7 ? 3 : 2, col: cols[(i + 3) % 7] }));
  } else if (POS === 'corners') {
    front.sort((a, b) => b.items.length - a.items.length).forEach((u, i) => placed.push({ ...u, row: i < 7 ? 0 : 1, col: fcols[i % 7] }));
    back.sort((a, b) => b.items.length - a.items.length).forEach((u, i) => placed.push({ ...u, row: i < 7 ? 3 : 2, col: bcols[i % 7] }));
  } else if (POS === 'hp') { // tankiest in the middle of the front row, best-itemised carries in the back corners
    front.sort((a, b) => hpOf(b) - hpOf(a)).forEach((u, i) => placed.push({ ...u, row: i < 7 ? 0 : 1, col: fcols[i % 7] }));
    back.sort((a, b) => b.items.length - a.items.length).forEach((u, i) => placed.push({ ...u, row: i < 7 ? 3 : 2, col: bcols[i % 7] }));
  } else if (POS === 'range') { // row by attack range: 1 -> front, 2 -> second, 3 -> third, 4+ -> back
    const all = [...front, ...back].sort((a, b) => hpOf(b) - hpOf(a));
    const rowOf = (u) => { const r = champById.get(champByName.get(u.name)).stats.range; return r <= 1 ? 0 : r <= 2 ? 1 : r <= 3 ? 2 : 3; };
    const used = new Map();
    for (const u of all) { const row = rowOf(u); const k = used.get(row) || 0; used.set(row, k + 1); placed.push({ ...u, row, col: fcols[k % 7] }); }
  } else if (POS === 'random') { // unknown real positions: random columns inside the same rows
    for (const [list, rows] of [[front, [0, 1]], [back, [3, 2]]]) { const cs = shuffle(fcols.slice()); shuffle(list.slice()).forEach((u, i) => placed.push({ ...u, row: rows[i < 7 ? 0 : 1], col: cs[i % 7] })); }
  }
  return () => {
    const specs = placed.map((p) => {
      const s = { ...unitSpec(data, set19, p), extraTraits: p.extraTraits };
      for (const fl of p.extraFlat) {
        if (fl.__radiant) { // swap the normal item's flat stats for the radiant's
          s.mods = s.mods.filter((m) => m.source !== fl.__radiant || m.__swapped);
          const { __radiant, ...rest } = fl; pushFlat(s.mods, rest, fl.__radiant + ' (Radiant)');
        } else pushFlat(s.mods, fl, 'extra');
      }
      return s;
    });
    set19.applyTraits(data, specs, { level });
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

// Level 2 accuracy test (COMPS=1): does the simulator rank whole comps like real games do? Comps are the boards' two biggest traits.
// Each comp's boards (level 8-9) fight a fixed field of boards from every comp; its win rate is compared with the comp's real average placement.
if (process.env.COMPS) {
  const rng = (() => { let x = 12345; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; })();
  const pickN = (arr, k) => { const a = arr.slice(); const out = []; while (a.length && out.length < k) out.push(a.splice(Math.floor(rng() * a.length), 1)[0]); return out; };
  const groups = new Map(), all = [];
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.json') && !/^(index|item-stats)/.test(x))) {
    let m; try { m = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')); } catch { continue; }
    if (m.set !== 19 || !m.players) continue;
    for (const p of m.players) {
      if (p.level < 8) continue;
      const top = p.traits.filter((t) => traitById.has(t.name)).sort((a, b) => b.tier - a.tier || b.units - a.units).slice(0, 2).map((t) => traitById.get(t.name)).sort();
      if (!top.length) continue;
      const key = top.join(' + ');
      const g = groups.get(key) || { n: 0, sum: 0, players: [] }; g.n++; g.sum += p.placement; g.players.push(p); groups.set(key, g); all.push(p);
    }
  }
  const comps = [...groups].filter(([, g]) => g.n >= Number(process.env.MINN || 40)).map(([k, g]) => ({ key: k, n: g.n, avg: g.sum / g.n, players: g.players }));
  const field = pickN(all, Number(process.env.FIELD || 30)).map((p) => boardSpecs(p, p.level));
  const K = Number(process.env.PER || 8);
  const rows = [];
  if (process.env.DIAG) { const c = comps.find((x) => x.key === process.env.DIAG); const agg = new Map(); let avgT = 0, nf = 0; for (const p of pickN(c.players, 6)) { const mine = boardSpecs(p, p.level); field.slice(0, 10).forEach((theirs, i) => { const r = simulate(() => [mine(), theirs()], { runs: 4, seed: 77 + i }); avgT += r.avgTime; nf++; for (const u of r.units) if (u.team === 0) { const a = agg.get(u.name) || { n: 0, dealt: 0, taken: 0, casts: 0, surv: 0, atk: 0 }; a.n++; a.dealt += u.dealt; a.taken += u.taken; a.casts += u.casts; a.surv += u.survived; a.atk += u.attacks; agg.set(u.name, a); } }); } console.log('avg fight time', (avgT / nf).toFixed(1)); for (const [k, a] of [...agg].sort((x, y) => y[1].n - x[1].n).slice(0, 14)) console.log(k.padEnd(16), 'n', a.n, 'dealt', Math.round(a.dealt / a.n), 'taken', Math.round(a.taken / a.n), 'casts', (a.casts / a.n).toFixed(1), 'atk', (a.atk / a.n).toFixed(1), 'surv', (a.surv / a.n).toFixed(2)); process.exit(0); }
  for (const c of comps) {
    let w = 0, fights = 0;
    for (const p of pickN(c.players, K)) {
      const mine = boardSpecs(p, p.level);
      field.forEach((theirs, i) => { const r = simulate(() => [mine(), theirs()], { runs: RUNS, seed: 77 + i }); w += r.winRate * r.runs; fights += r.runs; });
    }
    rows.push({ key: c.key, n: c.n, avg: c.avg, win: w / fights });
  }
  const rank = (arr, desc) => { const idx = arr.map((v, i) => [v, i]).sort((a, b) => (desc ? b[0] - a[0] : a[0] - b[0])); const r = []; idx.forEach(([, i], k) => { r[i] = k + 1; }); return r; };
  const a = rank(rows.map((r) => r.win), true), b = rank(rows.map((r) => r.avg), false), N = rows.length;
  const rho = 1 - (6 * a.reduce((t, v, i) => t + (v - b[i]) ** 2, 0)) / (N * (N * N - 1));
  console.log(`${N} comps (at least ${process.env.MINN || 40} boards at level 8-9), ${K} boards each vs a field of ${field.length}`);
  console.log(`rank correlation between simulated win rate and real average placement: ${rho.toFixed(3)}`);
  let pairOk = 0, pairs = 0; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { if (rows[i].avg === rows[j].avg) continue; pairs++; if ((rows[i].win > rows[j].win) === (rows[i].avg < rows[j].avg)) pairOk++; }
  console.log(`comp pairs ordered correctly: ${(100 * pairOk / pairs).toFixed(1)}%`);
  console.log('comp | boards | real avg place | real rank | sim win | sim rank');
  rows.map((r, i) => ({ ...r, rr: b[i], sr: a[i] })).sort((x, y) => x.rr - y.rr).forEach((r) => console.log(`${r.key} | ${r.n} | ${r.avg.toFixed(2)} | ${r.rr} | ${(100 * r.win).toFixed(0)}% | ${r.sr}`));
  process.exit(0);
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'index.json').slice(SKIP, SKIP + MAX);
const resid = new Map();
let pairSim = 0, pairBase = 0, pairs = 0, halfSim = 0, halfBase = 0, halves = 0;
let simTop = 0, baseTop = 0, simSum = 0, baseSum = 0, n = 0, top1 = 0, top4 = 0, fights = 0, draws = 0, fightTime = 0;
const t0 = Date.now();
for (const f of files) {
  const m = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'));
  if (m.set !== 19) continue;
  const players = m.players.slice().sort((a, b) => a.placement - b.placement);
  const boards = players.map((p) => boardSpecs(p, p.level));
  const score = players.map(() => 0);
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
    const r = simulate(() => [boards[i](), boards[j]()], { runs: RUNS, seed: 1000 + i * 10 + j, rules: RULES });
    score[i] += r.winRate; score[j] += 1 - r.winRate;
    fights += r.runs; draws += r.draws; fightTime += r.avgTime * r.runs;
  }
  const real = players.map((p) => p.placement);
  // Residuals: positive = the simulator rates this board better than its real placement.
  const simRank = score.map((s) => 1 + score.filter((x) => x > s).length);
  players.forEach((p, k) => {
    const res = real[k] - simRank[k];
    for (const u of p.units) { const c = champById.get(u.id); if (!c) continue; const key = c.name; const r = resid.get(key) || { sum: 0, n: 0, w: 0 }; r.sum += res; r.n++; r.w += u.items.length >= 2 ? 1 : 0; resid.set(key, r); }
  });
  const rs = spearman(score, real), rb = spearman(players.map(goldValue), real);
  simSum += rs; baseSum += rb; n++;
  // Harder test: order of the top 4 boards only (all of them reached the late game, so board cost says less).
  simTop += spearman(score.slice(0, 4), [1, 2, 3, 4]); baseTop += spearman(players.slice(0, 4).map(goldValue), [1, 2, 3, 4]);
  // Pairs: for any two boards, does the one rated higher really place better? Halves: is a board in the right half (top 4 or bottom 4)?
  const gv = players.map(goldValue);
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { pairs++; if (score[i] > score[j]) pairSim++; if (gv[i] > gv[j]) pairBase++; else if (gv[i] === gv[j]) pairBase += 0.5; }
  const half = (arr) => { const order = arr.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]); const top = new Set(order.slice(0, 4)); return (i) => top.has(i); };
  const hs = half(score), hb = half(gv);
  for (let i = 0; i < 8; i++) { halves++; if (hs(i) === (i < 4)) halfSim++; if (hb(i) === (i < 4)) halfBase++; }
  const best = score.indexOf(Math.max(...score));
  if (real[best] === 1) top1++;
  if (real[best] <= 4) top4++;
  console.log(`${m.id}  sim ${rs.toFixed(2)}  baseline ${rb.toFixed(2)}`);
}
console.log(`\n${n} lobbies, ${RUNS} fights per pair, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(`rank correlation with real placements: simulator ${(simSum / n).toFixed(3)}, gold-value baseline ${(baseSum / n).toFixed(3)}`);
console.log(`pairs ordered correctly (two boards from one lobby, which placed better): simulator ${(100 * pairSim / pairs).toFixed(1)}%, gold-value baseline ${(100 * pairBase / pairs).toFixed(1)}%`);
console.log(`boards put in the right half (top 4 or bottom 4): simulator ${(100 * halfSim / halves).toFixed(1)}%, gold-value baseline ${(100 * halfBase / halves).toFixed(1)}%`);
console.log(`top-4 boards only: simulator ${(simTop / n).toFixed(3)}, gold-value baseline ${(baseTop / n).toFixed(3)}`);
console.log(`fights: ${fights}, reaching the time limit ${(100 * draws / fights).toFixed(0)}%, average length ${(fightTime / fights).toFixed(1)} s`);
console.log(`simulator's strongest board finished 1st in ${top1}/${n}, top 4 in ${top4}/${n}`);
console.log(`coverage: ${(100 * missing.tierA / missing.unitsTotal).toFixed(0)}% of units have a real ability script; radiant items ${missing.radiant}, emblems ${missing.emblems}, stats-only items ${missing.statsOnly || 0}`);
const rr = [...resid].filter(([, r]) => r.n >= 12).map(([k, r]) => [k, r.sum / r.n, r.n]).sort((a, b) => b[1] - a[1]);
console.log('most overrated units (avg places too high):', rr.slice(0, 12).map(([k, v, n]) => `${k} ${v.toFixed(2)} (${n})`).join(', '));
console.log('most underrated units:', rr.slice(-12).reverse().map(([k, v, n]) => `${k} ${v.toFixed(2)} (${n})`).join(', '));
const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k.replace(/^DA_/, '')} ${v}`).join(', ');
console.log(`units not in the dataset: ${top(missing.units)}`);
console.log(`items not modelled (${[...missing.items.values()].reduce((a, b) => a + b, 0)}/${missing.itemsTotal}): ${top(missing.items)}`);
