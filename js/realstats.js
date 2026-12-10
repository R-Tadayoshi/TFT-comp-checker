// Item statistics from real high-elo games (data/item-stats.json, built by scripts/build-item-stats.mjs).
//
// For each champion we know, among copies holding a full 3-item build: how often each item was built ("share")
// and the average placement with it. Share is what strong players choose, so it is the main ranking signal;
// placement versus the champion's own average is shown next to it, shrunk towards zero for small samples
// because a handful of games says little.

export const MIN_GAMES = 25; // below this, a champion has too few full builds for a ranking

export async function loadRealStats(url = 'data/item-stats.json') {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export const MIN_COMP_GAMES = 40; // a comp needs this many full builds of the champion to be offered

// The comps (main traits) a champion has enough games in, most played first: [{ trait, n, avg }].
export function compsFor(stats, champName) {
  const u = stats && stats.units && stats.units[champName];
  if (!u || !u.byTrait) return [];
  return Object.entries(u.byTrait).filter(([, t]) => t.n >= MIN_COMP_GAMES)
    .map(([trait, t]) => ({ trait, n: t.n, avg: t.avg })).sort((a, b) => b.n - a.n);
}

// Picks the games to use: one comp (its main trait) when it has enough games, otherwise all of the champion's games.
// Item roles, used to tell tank builds from carry builds on units that are played both ways.
const TANK_ITEMS = new Set(['Bramble Vest', 'Sunfire Cape', 'Crownguard', 'Gargoyle Stoneplate', 'Steadfast Heart', "Protector's Vow", "Warmog's Armor", 'Evenshroud', 'Spirit Visage', "Dragon's Claw"]);
const AP_ITEMS = new Set(["Rabadon's Deathcap", "Archangel's Staff", 'Void Staff', 'Morellonomicon', "Nashor's Tooth", 'Blue Buff', 'Adaptive Helm']);
const AD_ITEMS = new Set(['Deathblade', 'Infinity Edge', 'Last Whisper', "Kraken's Fury", 'Bloodthirster', "Sterak's Gage"]);
// Items in none of these sets (Jeweled Gauntlet, Shojin, Guinsoo's, ...) work for both carry kinds and don't decide the role.
export function buildRole(items) {
  const k = (s) => items.filter((i) => s.has(i)).length;
  const tank = k(TANK_ITEMS), ap = k(AP_ITEMS), ad = k(AD_ITEMS);
  if (tank >= 2) return 'tank';
  if (ap > ad) return 'ap';
  if (ad > ap) return 'ad';
  return tank ? 'tank' : 'mixed';
}
const roleFits = (r, want) => (want === 'tank' ? r === 'tank' : want === 'ap' ? r === 'ap' || r === 'mixed' : want === 'ad' ? r === 'ad' || r === 'mixed' : true);

// Games split by build role: [{ role, n, avg, share }], most played first. Roles under 10% of games are left out.
export function rolesFor(stats, champName, mainTrait) {
  const base = context(stats, champName, mainTrait, null);
  if (!base || !base.builds) return [];
  const by = {};
  let total = 0;
  for (const [items, n, avg] of base.builds) {
    const r = buildRole(items) === 'mixed' ? 'carry' : buildRole(items);
    const e = by[r] || (by[r] = { role: r, n: 0, sum: 0 });
    e.n += n; e.sum += n * avg; total += n;
  }
  return Object.values(by).map((e) => ({ role: e.role, n: e.n, avg: e.sum / e.n, share: e.n / total })).filter((e) => e.share >= 0.1).sort((a, b) => b.n - a.n);
}

// Restrict a context to builds of one role. Falls back to the unrestricted context when too few games remain.
function byRole(ctx, role) {
  if (!role || !ctx.builds) return ctx;
  const list = ctx.builds.filter((b) => roleFits(buildRole(b[0]), role));
  const n = list.reduce((s, b) => s + b[1], 0);
  if (n < MIN_GAMES) return ctx;
  const items = {};
  for (const [its, k, a, t4] of list) for (const x of new Set(its)) { const e = items[x] || (items[x] = [0, 0, 0]); e[1] = (e[1] * e[0] + a * k) / (e[0] + k); e[0] += k; e[2] += t4 || 0; }
  for (const e of Object.values(items)) e[1] = Math.round(e[1] * 100) / 100;
  return { ...ctx, label: `${ctx.label}, ${role === 'tank' ? 'tank' : role.toUpperCase()} builds`, n, avg: list.reduce((s, b) => s + b[1] * b[2], 0) / n, items, builds: list, role };
}

export function context(stats, champName, mainTrait, role = null) {
  const u = stats && stats.units && stats.units[champName];
  if (!u) return null;
  const t = mainTrait && u.byTrait && u.byTrait[mainTrait];
  const ctx = t && t.n >= MIN_COMP_GAMES
    ? { label: `${champName} in ${mainTrait} comps`, n: t.n, avg: t.avg, items: t.items, builds: t.builds || u.builds, trait: mainTrait }
    : { label: `${champName} (all comps)`, n: u.n, avg: u.avg, items: u.items, builds: u.builds, trait: null };
  return byRole(ctx, role);
}

// How much to trust a number based on n games.
export function confidence(n) {
  if (n >= 100) return { level: 3, label: 'solid' };
  if (n >= 30) return { level: 2, label: 'fair' };
  if (n >= 10) return { level: 1, label: 'few games' };
  return { level: 0, label: 'very few games' };
}

// One entry per item: share of full builds, average placement, placement gain (shrunk), and a ranking score.
export function itemRows(ctx) {
  if (!ctx) return new Map();
  const out = new Map();
  for (const [name, [n, avg]] of Object.entries(ctx.items)) {
    if (/Thief's Gloves/.test(name)) continue;
    const share = n / ctx.n;
    const gain = (ctx.avg - avg) * (n / (n + 20)); // positive = places better than the champion usually does
    // Weights chosen on the bambootft benchmark (scripts/benchmark-items.mjs): share first, placement as a tiebreaker.
    out.set(name, { n, avg, share, gain, score: share + 0.2 * gain });
  }
  return out;
}

export const enoughData = (ctx) => !!ctx && ctx.n >= MIN_GAMES;

// "Given the items already in the build, what did players add?" Uses exact builds that contain every held item.
// Returns null when fewer than `min` such builds exist (then the champion-wide ranking is the better guide).
export function conditional(ctx, held, min = 15) {
  if (!ctx || !ctx.builds || !held.length) return null;
  const has = (b) => held.every((h) => b[0].includes(h));
  const list = ctx.builds.filter(has);
  const n = list.reduce((s, b) => s + b[1], 0);
  if (n < min) return null;
  const avg = list.reduce((s, b) => s + b[1] * b[2], 0) / n;
  const per = new Map();
  for (const [items, k, a] of list) {
    // each build contributes its other items (an item held twice still counts once)
    const rest = new Set(items.filter((x) => !held.includes(x)));
    for (const x of rest) { const r = per.get(x) || [0, 0]; r[0] += k; r[1] += k * a; per.set(x, r); }
  }
  const rows = new Map();
  for (const [name, [k, sum]] of per) {
    if (/Thief's Gloves/.test(name)) continue;
    const a = sum / k, share = k / n, gain = (avg - a) * (k / (k + 20));
    rows.set(name, { n: k, avg: a, share, gain, score: share + 0.2 * gain });
  }
  return { n, avg, rows };
}

// For the most played build: if one of its items is missing, which replacement did players use, and how did it go?
// Answers come from exact builds holding the other two items. Replacements need at least `min` games.
export function replacements(ctx, min = 5) {
  if (!ctx || !ctx.builds || !ctx.builds.length) return [];
  const core = ctx.builds[0];
  const out = [];
  for (const missing of new Set(core[0])) {
    const keep = core[0].slice();
    keep.splice(keep.indexOf(missing), 1);
    const alts = new Map();
    for (const [items, k, a] of ctx.builds) {
      if (items.includes(missing)) continue;
      const rest = items.slice();
      let ok = true;
      for (const x of keep) { const i = rest.indexOf(x); if (i < 0) { ok = false; break; } rest.splice(i, 1); }
      if (!ok || !rest.length) continue;
      const x = rest[0];
      if (/Thief's Gloves/.test(x)) continue;
      const r = alts.get(x) || [0, 0]; r[0] += k; r[1] += k * a; alts.set(x, r);
    }
    const options = [...alts].filter(([, [k]]) => k >= min).map(([item, [k, sum]]) => ({ item, n: k, avg: sum / k }))
      // best placement first, but a tiny sample cannot beat a solid one by luck alone
      .sort((a, b) => (a.avg + 1.5 / Math.sqrt(a.n)) - (b.avg + 1.5 / Math.sqrt(b.n)));
    out.push({ missing, keep, options: options.slice(0, 3) });
  }
  return { core: { items: core[0], n: core[1], avg: core[2] }, rows: out };
}


// Full builds that contain every held item, best first. Placement is shrunk toward the champion's average so a
// build seen in 4 games can't outrank one seen in 140 on luck alone.
// True when `items` holds every held item, counting copies (two of the same item need two in the build).
function contains(items, held) {
  const left = [...items];
  for (const x of held) { const i = left.indexOf(x); if (i < 0) return false; left.splice(i, 1); }
  return true;
}

export function buildsWith(ctx, held, minGames = 5, prior = 30, sortBy = 'place') {
  if (!ctx || !ctx.builds) return [];
  // a build must also be a real share of the unit's games (about 2%), so a 9-game fluke can't sit in the top 5
  minGames = Math.max(minGames, Math.round(ctx.n * 0.02));
  return ctx.builds
    .filter((b) => b[1] >= minGames && contains(b[0], held) && !b[0].some((x) => /Thief's Gloves/.test(x)))
    .map(([items, n, avg, top4]) => ({ items, n, avg, top4: top4 == null ? null : top4 / n, delta: avg - ctx.avg, adj: (avg * n + ctx.avg * prior) / (n + prior) }))
    .sort((a, b) => (sortBy === 'played' ? b.n - a.n : a.adj - b.adj));
}

// The role a unit is mostly built for in real games (null when it is mostly generic carry builds).
export function mainRole(stats, champName, mainTrait) {
  const r = rolesFor(stats, champName, mainTrait)[0];
  return r && r.role !== 'carry' ? r.role : null;
}
