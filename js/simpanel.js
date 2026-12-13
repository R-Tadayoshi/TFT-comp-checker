// On-site fight simulator: your board against typical late-game boards from real games.
// Pure combat only (unit stats, abilities, items, the traits the simulator knows). No augments, no player decisions.
import { unitSpec } from '../sim/core/build.js';
import { simulate } from '../sim/core/harness.js';
import { rulesFor } from '../sim/rules/index.js';
import { COLS } from './board.js';

export const propLimits = (data, specs) => rulesFor(data.meta.set).propLimits(data, specs);
export const defaultProps = (data, specs, team) => rulesFor(data.meta.set).defaultProps(data, specs, team);

export async function loadBoards(url = 'data/boards.json') {
  try { const r = await fetch(url, { cache: 'no-cache' }); return r.ok ? (await r.json()).boards : null; } catch { return null; }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

// team: [{ name, star, items: [names], pos }]  (pos = site board position, row 0 is the front)
function mine(data, team, level, boost = null, props = undefined) {
  const specs = team.map((u) => ({ ...unitSpec(data, rulesFor(data.meta.set), { name: u.name, star: u.star, items: u.items, row: Math.floor(u.pos / COLS), col: u.pos % COLS }), extraTraits: [] }));
  rulesFor(data.meta.set).applyTraits(data, specs, { level, team: 0, props });
  if (boost) for (const sp of specs) { if (boost.hp) sp.mods.push({ stat: 'hp', mult: boost.hp, source: 'test' }); if (boost.amp) sp.mods.push({ stat: 'amp', add: boost.amp, source: 'test' }); }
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
  const specs = trimItems(board, budget).map((u) => ({ ...unitSpec(data, rulesFor(data.meta.set), flip ? { ...u, col: COLS - 1 - (u.col ?? 3) } : u), extraTraits: u.extraTraits || [] }));
  rulesFor(data.meta.set).applyTraits(data, specs, { level: board.level || 9, team: 1 });
  return specs;
}

const isProp = (name) => name === 'Infernal Idol' || /clone$/.test(name);

// Active traits on this board that the simulator does not model, so the player knows what is missing.
export function notSimulated(data, team, level) {
  const specs = team.map((u) => unitSpec(data, rulesFor(data.meta.set), { name: u.name, star: u.star, items: u.items, row: Math.floor(u.pos / COLS), col: u.pos % COLS }));
  const active = rulesFor(data.meta.set).applyTraits(data, specs, { level, team: 0 });
  const names = (v) => [...active].filter(([, a]) => a.simulated === v).map(([name]) => name);
  return { missing: names(false), parsed: names('parsed') };
}

// Fights `team` against every board. Returns win rate, per-board results and damage per unit.
export function fightAll(data, team, boards, { runs = 3, level = 9, boost = null, props = undefined } = {}) {
  const enemy = { physical: 0, magic: 0, true: 0 }; let fights = 0;
  const rows = [];
  const budget = Math.max(level >= 7 ? 3 : 0, team.reduce((s, u) => s + u.items.length, 0));
  let wins = 0, total = 0;
  const per = new Map();
  const tiers = {};
  boards.forEach((b, i) => {
    let w = 0, n = 0;
    for (const flip of [false, true]) {
      const r = simulate(() => [mine(data, team, level, boost, props), theirs(data, b, budget, flip)], { runs, seed: 100 + i * 17 + (flip ? 7 : 0) });
      w += r.winRate * r.runs; n += r.runs;
      for (const u of r.units.filter((x) => x.team === 1)) for (const k of Object.keys(enemy)) enemy[k] += u.byType[k] * r.runs;
      fights += r.runs;
      for (const u of r.units.filter((x) => x.team === 0)) {
        const p = per.get(u.name) || { name: u.name, dealt: 0, taken: 0, survived: 0, n: 0, byType: { physical: 0, magic: 0, true: 0 }, bySource: { attack: 0, ability: 0, other: 0 } };
        p.dealt += u.dealt; p.taken += u.taken; p.survived += u.survived; p.n++;
        for (const k of ['physical', 'magic', 'true']) p.byType[k] += u.byType[k];
        for (const k of ['attack', 'ability', 'other']) p.bySource[k] += u.bySource[k];
        per.set(u.name, p);
      }
    }
    rows.push({ label: b.label, tier: b.tier, count: b.count, win: w / n, board: b });
    tiers[b.tier] = tiers[b.tier] || { w: 0, n: 0 }; tiers[b.tier].w += w; tiers[b.tier].n += n;
    wins += w; total += n;
  });
  const units = [...per.values()].map((p) => ({ name: p.name, dealt: p.dealt / p.n, taken: p.taken / p.n, survived: p.survived / p.n, byType: Object.fromEntries(Object.entries(p.byType).map(([k, v]) => [k, v / p.n])), bySource: Object.fromEntries(Object.entries(p.bySource).map(([k, v]) => [k, v / p.n])) }));
  const by = (k) => (tiers[k] ? tiers[k].w / tiers[k].n : null);
  return { enemy: Object.fromEntries(Object.entries(enemy).map(([k, v]) => [k, v / Math.max(1, fights)])), winRate: wins / total, top: by('top'), mid: by('mid'), boards: rows, units, fights: total };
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

// Looks for a better layout for the same units and field objects: swaps, moves and object moves, keeping a change only when it
// clearly helps. Every try uses the same fights (same seeds), so a difference comes from the layout, not from luck.
// deep = more tries and more fights per try.
export async function searchLayout(data, team, boards, onProgress, { deep = false, level = 9, props = [] } = {}) {
  const tries = deep ? 80 : 28, runs = 1, margin = deep ? 0.01 : 0.015;
  const score = (t, pr) => fightAll(data, t, boards, { runs, level, props: pr }).winRate;
  let best = team.map((u) => ({ ...u })), bestProps = props.map((p) => ({ ...p }));
  let bestScore = score(best, bestProps);
  const start = bestScore;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < tries; k++) {
    const t = best.map((u) => ({ ...u })), pr = bestProps.map((p) => ({ ...p }));
    const taken = new Set([...t.map((u) => u.pos), ...pr.map((p) => p.row * 7 + p.col)]);
    const free = []; for (let p = 0; p < 28; p++) if (!taken.has(p)) free.push(p);
    const roll = rnd();
    if (roll < 0.15 && pr.length && free.length) { const i = Math.floor(rnd() * pr.length), pos = free[Math.floor(rnd() * free.length)]; pr[i].row = Math.floor(pos / 7); pr[i].col = pos % 7; }
    else if (roll < 0.6 && t.length > 1) { const i = Math.floor(rnd() * t.length); let j = Math.floor(rnd() * t.length); if (j === i) j = (j + 1) % t.length; [t[i].pos, t[j].pos] = [t[j].pos, t[i].pos]; }
    else if (free.length) { t[Math.floor(rnd() * t.length)].pos = free[Math.floor(rnd() * free.length)]; }
    else continue;
    const sc = score(t, pr);
    if (sc > bestScore + margin) { best = t; bestProps = pr; bestScore = sc; }
    if (onProgress && k % 2 === 0) onProgress((k + 1) / tries);
    await tick();
  }
  const moved = best.some((u, i) => u.pos !== team[i].pos) || bestProps.some((p, i) => p.row !== props[i].row || p.col !== props[i].col);
  return { team: best, props: bestProps, before: start, after: bestScore, changed: moved };
}

// Why does this board win or lose? Runs the same fights with every unit tankier (+10% to +50% health), then again with
// more damage, and reads the result together with how the fights went. Quick = fewer fights, deep = many more.
// A gain counts as real only when it is bigger than what luck alone can move (95% range of the fights played).
export async function diagnose(data, team, boards, res, { level = 9, deep = false, onProgress, props } = {}) {
  const steps = deep ? [0.1, 0.2, 0.3, 0.4, 0.5] : [0.1, 0.3, 0.5];
  const runs = deep ? 5 : 1;
  const base = fightAll(data, team, boards, { runs, level, props }).winRate;
  const fightsPlayed = boards.length * runs * 2;
  const noise = 1.96 * Math.sqrt((2 * 0.25) / fightsPlayed);
  const sweep = [];
  let k = 0;
  for (const b of steps) {
    const hp = fightAll(data, team, boards, { runs, level, props, boost: { hp: b } }).winRate - base; await tick();
    const dmg = fightAll(data, team, boards, { runs, level, props, boost: { amp: b } }).winRate - base; await tick();
    sweep.push({ boost: b, hp, dmg });
    if (onProgress) onProgress(++k / steps.length);
  }
  const at = sweep.find((x) => Math.abs(x.boost - 0.3) < 1e-9);
  const hp = at.hp, dmg = at.dmg;
  const pts = (v) => Math.round(v * 100);
  const out = [];
  const units = [...res.units].filter((u) => !isProp(u.name)).sort((a, b) => b.dealt - a.dealt);
  const carry = units[0];
  const soak = [...res.units].filter((u) => !isProp(u.name)).sort((a, b) => b.taken - a.taken)[0];
  const total = res.units.reduce((s, u) => s + u.dealt, 0) || 1;
  const E = (res.enemy.physical + res.enemy.magic + res.enemy.true) || 1;

  const big = Math.max(0.05, noise);
  if (base >= 0.8) out.push({ kind: 'ok', title: 'Strong against these boards', text: `It wins about ${pts(res.winRate)}% of the fights, so there is little to fix here. Try a higher opponent level, or compare it with the boards that won.` });
  else if (hp >= big && hp >= dmg) out.push({ kind: 'tank', title: 'Not tanky enough', text: `With 30% more health on every unit the win rate rises by ${pts(hp)} points, against ${pts(dmg)} for 30% more damage. Your team dies before it can deal its damage. Tankier front line, items that add health or armor and magic resist, or one more tank.` });
  else if (dmg >= big) out.push({ kind: 'damage', title: 'Not enough damage', text: `With 30% more damage the win rate rises by ${pts(dmg)} points, against ${pts(hp)} for 30% more health. Fights are lost because the other board survives. More damage items on your carries, or a second damage dealer.` });
  else out.push({ kind: 'ok', title: 'Health and damage are in balance', text: `More health (${pts(hp)} points) or more damage (${pts(dmg)} points) does not clearly change the result${deep ? '' : '. Run the deeper test to be sure'}. What limits this board is its traits and level, not its stats.` });
  if (base < 0.8 && hp >= big && dmg >= big && Math.min(hp, dmg) / Math.max(hp, dmg) > 0.6) out.push({ kind: 'both', title: 'Both would help', text: 'Both health and damage move the result, so the board is behind the opponents overall. Level up or add units before tuning items.' });

  if (carry && carry.survived < 0.5 && carry.dealt / total > 0.3) out.push({ kind: 'carry', title: `${carry.name} dies too often`, text: `It deals ${Math.round(carry.dealt / total * 100)}% of your damage and survives in only ${Math.round(carry.survived * 100)}% of fights. Move it further back, give it a survivability item, or put more tanks in front of it.` });
  if (carry && carry.dealt / total > 0.6) out.push({ kind: 'carry', title: 'All your damage comes from one unit', text: `${carry.name} deals ${Math.round(carry.dealt / total * 100)}% of the damage. A single target is easy for the opponent to kill or counter. A second damage source makes the board steadier.` });
  if (soak && soak.survived < 0.4 && soak.name !== (carry && carry.name)) out.push({ kind: 'front', title: `${soak.name} takes the hits and falls`, text: `It absorbs the most damage and survives in ${Math.round(soak.survived * 100)}% of fights. Give it more tank items (health, armor, magic resist).` });
  const slots = team.map((t) => ({ name: t.name, n: t.items.length })).filter((t) => units.slice(0, 3).some((u) => u.name === t.name) && t.n < 3);
  if (slots.length) out.push({ kind: 'items', title: 'Top damage dealers without full items', text: slots.map((t) => `${t.name} holds ${t.n} of 3 items`).join(', ') + '. See the best builds for each unit above.' });
  if (res.enemy.magic / E > 0.6) out.push({ kind: 'info', title: 'Opponents deal mostly magic damage', text: `${Math.round(res.enemy.magic / E * 100)}% of the damage you take is magic. Magic resist on your front line helps more than armor.` });
  else if (res.enemy.physical / E > 0.6) out.push({ kind: 'info', title: 'Opponents deal mostly physical damage', text: `${Math.round(res.enemy.physical / E * 100)}% of the damage you take is physical. Armor on your front line helps more than magic resist.` });
  return { base, hp, dmg, noise, sweep, deep, fights: fightsPlayed, findings: out };
}

// Small adjustments to the comp: replaces one of the weaker units with another unit that shares traits with the board
// (keeping its items, star level and place), or adds one when the board is below the level. Never touches the main
// damage dealer or 3-star units, and proposes at most two changes. `champs` = data.champions.
export async function suggestChanges(data, team, boards, res, onProgress, { level = 9 } = {}) {
  const champ = new Map(data.champions.map((c) => [c.name, c]));
  const have = new Set(team.map((t) => t.name));
  const tally = new Map();
  for (const t of team) for (const tr of (champ.get(t.name)?.traits || [])) tally.set(tr, (tally.get(tr) || 0) + 1);
  const overlap = (c) => c.traits.reduce((s, tr) => s + (tally.get(tr) || 0), 0);
  const starCap = (c) => (c.cost <= 2 ? 3 : c.cost <= 4 ? 2 : 1);
  const carry = [...res.units].filter((u) => !isProp(u.name)).sort((a, b) => b.dealt - a.dealt)[0]?.name;
  const weak = [...res.units].filter((u) => !isProp(u.name) && u.name !== carry && (team.find((t) => t.name === u.name)?.star || 1) < 3)
    .sort((a, b) => (a.dealt + a.taken * 0.5) - (b.dealt + b.taken * 0.5)).slice(0, 3).map((u) => u.name);
  const cands = data.champions.filter((c) => !have.has(c.name) && c.cost <= 4 && overlap(c) > 0).sort((a, b) => overlap(b) - overlap(a) || b.cost - a.cost).slice(0, 18);
  const screen = boards.filter((_, i) => i % 2 === 0);
  const score = (t, bs, runs) => fightAll(data, t, bs, { runs, level }).winRate;
  const base = score(team, screen, 1);
  const tried = [];
  const total = weak.length * cands.length + (team.length < level ? cands.length : 0);
  let k = 0;
  for (const w of weak) {
    for (const c of cands) {
      const t = team.map((u) => (u.name === w ? { ...u, name: c.name, star: Math.min(u.star, starCap(c)) } : u));
      tried.push({ out: w, inn: c.name, gain: score(t, screen, 1) - base, team: t });
      if (onProgress) onProgress(++k / total);
      await tick();
    }
  }
  if (team.length < level) {
    const taken = new Set(team.map((t) => t.pos));
    const pos = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13].find((p) => !taken.has(p));
    for (const c of cands) {
      const t = [...team, { name: c.name, star: Math.min(2, starCap(c)), items: [], pos }];
      tried.push({ out: null, inn: c.name, gain: score(t, screen, 1) - base, team: t });
      if (onProgress) onProgress(++k / total);
      await tick();
    }
  }
  // check the best few again on every board with more fights, so a lucky screen result does not get through
  const full = score(team, boards, 3);
  const finalists = tried.sort((a, b) => b.gain - a.gain).slice(0, 4).map((x) => ({ ...x, gain: score(x.team, boards, 3) - full }));
  const picks = [];
  for (const f of finalists.sort((a, b) => b.gain - a.gain)) {
    if (f.gain < 0.04) continue;
    if (picks.some((p) => p.out === f.out || p.inn === f.inn)) continue;
    picks.push({ out: f.out, inn: f.inn, gain: f.gain, unit: f.team.find((u) => u.name === f.inn) });
    if (picks.length >= 2) break;
  }
  return { base: full, picks };
}

// Player damage after a lost fight: a base by stage plus 1 per surviving enemy unit
// (Riot's system since patch 14.8; GUESS that Set 19 still uses it).
export const STAGE_DAMAGE = { 2: 2, 3: 5, 4: 8, 5: 10, 6: 12, 7: 17 };

// One specific board against another, like a fight predictor: win/draw/loss, survivors, per-unit survival and damage.
// Both teams use their own board positions (row 0 is each player's front row).
export function fightBoard(data, myTeam, oppTeam, { runs = 120, myLevel = 9, oppLevel = 9, props = undefined, stage = 5, seed = 101 } = {}) {
  const build = (team, level, side, pr) => {
    const specs = team.map((u) => ({ ...unitSpec(data, rulesFor(data.meta.set), { name: u.name, star: u.star, items: u.items, row: Math.floor(u.pos / COLS), col: u.pos % COLS }), extraTraits: [] }));
    rulesFor(data.meta.set).applyTraits(data, specs, { level, team: side, props: pr });
    return specs;
  };
  const r = simulate(() => [build(myTeam, myLevel, 0, props), build(oppTeam, oppLevel, 1, undefined)], { runs, seed });
  const base = STAGE_DAMAGE[stage] ?? 10;
  return { ...r, stage, dmgToMe: base + r.survivorsWhenWon[1], dmgToThem: base + r.survivorsWhenWon[0] };
}
