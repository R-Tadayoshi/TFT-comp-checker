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

// Picks the comp context: the board's main trait if that champion has enough games in it.
export function context(stats, champName, mainTrait) {
  const u = stats && stats.units && stats.units[champName];
  if (!u) return null;
  const t = mainTrait && u.byTrait && u.byTrait[mainTrait];
  if (t && t.n >= 40) return { label: `${champName} in ${mainTrait} comps`, n: t.n, avg: t.avg, items: t.items, builds: u.builds, trait: mainTrait };
  return { label: champName, n: u.n, avg: u.avg, items: u.items, builds: u.builds, trait: null };
}

// One entry per item: share of full builds, average placement, placement gain (shrunk), and a ranking score.
export function itemRows(ctx) {
  if (!ctx) return new Map();
  const out = new Map();
  for (const [name, [n, avg]] of Object.entries(ctx.items)) {
    if (name === "Thief's Gloves") continue;
    const share = n / ctx.n;
    const gain = (ctx.avg - avg) * (n / (n + 20)); // positive = places better than the champion usually does
    // Weights chosen on the bambootft benchmark (scripts/benchmark-items.mjs): share first, placement as a tiebreaker.
    out.set(name, { n, avg, share, gain, score: share + 0.2 * gain });
  }
  return out;
}

export const enoughData = (ctx) => !!ctx && ctx.n >= MIN_GAMES;
