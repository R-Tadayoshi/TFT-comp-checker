// On-site fight simulator: your board against typical late-game boards from real games.
// Pure combat only (unit stats, abilities, items, the traits the simulator knows). No augments, no player decisions.
import { unitSpec } from '../sim/core/build.js';
import { simulate } from '../sim/core/harness.js';
import set19 from '../sim/rules/set19/index.js';
import { COLS } from './board.js';

export async function loadBoards(url = 'data/boards.json') {
  try { const r = await fetch(url, { cache: 'no-cache' }); return r.ok ? (await r.json()).boards : null; } catch { return null; }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

// team: [{ name, star, items: [names], pos }]  (pos = site board position, row 0 is the front)
function mine(data, team, level) {
  const specs = team.map((u) => ({ ...unitSpec(data, set19, { name: u.name, star: u.star, items: u.items, row: Math.floor(u.pos / COLS), col: u.pos % COLS }), extraTraits: [] }));
  set19.applyTraits(data, specs, { level });
  return specs;
}
// The opponent gets no more items than you have: its most item-heavy units keep theirs, the rest are stripped.
function trimItems(board, budget) {
  const total = board.units.reduce((s, u) => s + u.items.length, 0);
  if (total <= budget) return board.units;
  let left = budget;
  const order = board.units.map((u, i) => i).sort((a, b) => board.units[b].items.length - board.units[a].items.length);
  const keep = new Map();
  for (const i of order) { const n = Math.min(board.units[i].items.length, left); keep.set(i, n); left -= n; }
  return board.units.map((u, i) => ({ ...u, items: u.items.slice(0, keep.get(i)) }));
}
function theirs(data, board, budget) {
  const specs = trimItems(board, budget).map((u) => ({ ...unitSpec(data, set19, u), extraTraits: u.extraTraits || [] }));
  set19.applyTraits(data, specs, { level: 9 });
  return specs;
}

// Fights `team` against every board. Returns win rate, per-board results and damage per unit.
export function fightAll(data, team, boards, { runs = 3, level = 9 } = {}) {
  const rows = [];
  const budget = Math.max(3, team.reduce((s, u) => s + u.items.length, 0));
  let wins = 0, total = 0;
  const per = new Map();
  const tiers = {};
  boards.forEach((b, i) => {
    const r = simulate(() => [mine(data, team, level), theirs(data, b, budget)], { runs, seed: 100 + i * 17 });
    rows.push({ label: b.label, tier: b.tier, count: b.count, win: r.winRate });
    tiers[b.tier] = tiers[b.tier] || { w: 0, n: 0 }; tiers[b.tier].w += r.winRate * r.runs; tiers[b.tier].n += r.runs;
    wins += r.winRate * r.runs; total += r.runs;
    for (const u of r.units.filter((x) => x.team === 0)) {
      const p = per.get(u.name) || { name: u.name, dealt: 0, taken: 0, survived: 0, n: 0 };
      p.dealt += u.dealt; p.taken += u.taken; p.survived += u.survived; p.n++;
      per.set(u.name, p);
    }
  });
  const units = [...per.values()].map((p) => ({ name: p.name, dealt: p.dealt / p.n, taken: p.taken / p.n, survived: p.survived / p.n }));
  const by = (k) => (tiers[k] ? tiers[k].w / tiers[k].n : null);
  return { winRate: wins / total, top: by('top'), mid: by('mid'), boards: rows, units, fights: total };
}

// What each equipped item adds: the same fights again without that one item.
export async function itemEffects(data, team, boards, onProgress, opts) {
  const base = fightAll(data, team, boards, opts).winRate;
  const jobs = [];
  team.forEach((u, ui) => u.items.forEach((it, ii) => jobs.push({ ui, ii, unit: u.name, item: it })));
  const out = [];
  for (let k = 0; k < jobs.length; k++) {
    const j = jobs[k];
    const t2 = team.map((u, ui) => (ui === j.ui ? { ...u, items: u.items.filter((_, ii) => ii !== j.ii) } : u));
    out.push({ unit: j.unit, item: j.item, gain: base - fightAll(data, t2, boards, opts).winRate });
    if (onProgress) onProgress((k + 1) / jobs.length);
    await tick();
  }
  return { base, effects: out.sort((a, b) => b.gain - a.gain) };
}
