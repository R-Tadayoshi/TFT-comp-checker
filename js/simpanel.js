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
// Real games do not record where units stood, so each opponent layout is a guess (tanks in front, the rest behind).
// Every board is fought in both orientations (as guessed and mirrored left to right) so no result hangs on one guess.
function theirs(data, board, budget, flip = false) {
  const specs = trimItems(board, budget).map((u) => ({ ...unitSpec(data, set19, flip ? { ...u, col: COLS - 1 - (u.col ?? 3) } : u), extraTraits: u.extraTraits || [] }));
  set19.applyTraits(data, specs, { level: board.level || 9 });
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
    let w = 0, n = 0;
    for (const flip of [false, true]) {
      const r = simulate(() => [mine(data, team, level), theirs(data, b, budget, flip)], { runs, seed: 100 + i * 17 + (flip ? 7 : 0) });
      w += r.winRate * r.runs; n += r.runs;
      for (const u of r.units.filter((x) => x.team === 0)) {
        const p = per.get(u.name) || { name: u.name, dealt: 0, taken: 0, survived: 0, n: 0, byType: { physical: 0, magic: 0, true: 0 }, bySource: { attack: 0, ability: 0, other: 0 } };
        p.dealt += u.dealt; p.taken += u.taken; p.survived += u.survived; p.n++;
        for (const k of ['physical', 'magic', 'true']) p.byType[k] += u.byType[k];
        for (const k of ['attack', 'ability', 'other']) p.bySource[k] += u.bySource[k];
        per.set(u.name, p);
      }
    }
    rows.push({ label: b.label, tier: b.tier, count: b.count, win: w / n });
    tiers[b.tier] = tiers[b.tier] || { w: 0, n: 0 }; tiers[b.tier].w += w; tiers[b.tier].n += n;
    wins += w; total += n;
  });
  const units = [...per.values()].map((p) => ({ name: p.name, dealt: p.dealt / p.n, taken: p.taken / p.n, survived: p.survived / p.n, byType: Object.fromEntries(Object.entries(p.byType).map(([k, v]) => [k, v / p.n])), bySource: Object.fromEntries(Object.entries(p.bySource).map(([k, v]) => [k, v / p.n])) }));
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

// Looks for a better layout for the same units: swaps and moves, keeping a change only when it clearly helps.
// Every try uses the same fights (same seeds), so a difference comes from the layout, not from luck.
export async function searchLayout(data, team, boards, onProgress, { tries = 28, runs = 1, level = 9 } = {}) {
  const score = (t) => fightAll(data, t, boards, { runs, level }).winRate;
  let best = team.map((u) => ({ ...u })), bestScore = score(best);
  const start = bestScore;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < tries; k++) {
    const t = best.map((u) => ({ ...u }));
    const i = Math.floor(rnd() * t.length);
    if (rnd() < 0.5 && t.length > 1) {
      let j = Math.floor(rnd() * t.length); if (j === i) j = (j + 1) % t.length;
      [t[i].pos, t[j].pos] = [t[j].pos, t[i].pos];
    } else {
      const taken = new Set(t.map((u) => u.pos));
      const free = []; for (let p = 0; p < 28; p++) if (!taken.has(p)) free.push(p);
      if (!free.length) continue;
      t[i].pos = free[Math.floor(rnd() * free.length)];
    }
    const sc = score(t);
    if (sc > bestScore + 0.015) { best = t; bestScore = sc; }
    if (onProgress) onProgress((k + 1) / tries);
    await tick();
  }
  return { team: best, before: start, after: bestScore, changed: best.some((u, i) => u.pos !== team[i].pos) };
}
