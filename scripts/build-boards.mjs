// Picks typical late-game boards from real lobbies to use as opponents in the on-site simulator.
//   node scripts/build-boards.mjs <matches-dir> <out.json>
// Boards that finished in the top 5 at level 6 to 9, grouped by level and by their two biggest traits, most common groups first.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { buildFromSnapshot } from '../js/snapshot.js';

const [DIR, OUT = 'data/boards.json'] = process.argv.slice(2);
const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const champ = new Map(data.champions.map((c) => [c.id, c]));
const item = new Map(data.items.map((i) => [i.id, i]));
const traitName = new Map(data.traits.map((t) => [t.id, t.name]));
const extra = data.meta.extraItemStats || {};

function itemName(id) {
  if (item.has(id)) return { name: item.get(id).name };
  const base = id.replace(/_?Radiant$/, '');
  if (base !== id && item.has(base)) return { name: item.get(base).name };
  const em = /^DA_(.+19)_Emblem$/.exec(id);
  if (em && traitName.has('DA_' + em[1])) return { trait: traitName.get('DA_' + em[1]) };
  return null;
}

function place(units) {
  const front = units.filter((u) => /Tank|Fighter/.test(u.role) || u.range <= 1), back = units.filter((u) => !front.includes(u));
  const cols = [3, 2, 4, 1, 5, 0, 6], backCols = [0, 6, 1, 5, 2, 4, 3]; // the back line fills the corners first
  const out = [];
  front.forEach((u, i) => out.push({ ...u, row: i < 7 ? 0 : 1, col: cols[i % 7] }));
  back.forEach((u, i) => out.push({ ...u, row: i < 7 ? 3 : 2, col: backCols[i % 7] }));
  return out.map(({ role, range, ...u }) => u);
}

const groups = new Map();
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.json') && !/^(index|item-stats)/.test(x))) {
  let m; try { m = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')); } catch { continue; }
  if (m.set !== 19 || !m.players) continue;
  for (const p of m.players) {
    if (p.placement > 5 || p.level < 6) continue;
    const lvl = Math.min(9, p.level);
    const top = p.traits.filter((t) => traitName.has(t.name)).sort((a, b) => b.tier - a.tier || b.units - a.units).slice(0, 2).map((t) => traitName.get(t.name));
    if (top.length < 1) continue;
    const units = [], seen = new Set();
    for (const u of p.units) {
      const c = champ.get(u.id); if (!c || seen.has(c.name)) continue; seen.add(c.name);
      const items = [], extraTraits = [];
      for (const id of u.items) { const r = itemName(id); if (!r) continue; if (r.name) items.push(r.name); if (r.trait) extraTraits.push(r.trait); }
      units.push({ name: c.name, star: Math.min(3, u.star), items, extraTraits, role: c.role || '', range: c.stats.range });
    }
    const key = lvl + '|' + [...top].sort().join(' + ');
    const g = groups.get(key) || { level: lvl, label: key.split('|')[1], count: 0, boards: [] };
    g.count++; g.boards.push({ p: p.placement, items: units.reduce((s, u) => s + u.items.length, 0), units });
    groups.set(key, g);
  }
}
const boards = [];
for (const lvl of [7, 8, 9]) {
  const min = lvl >= 8 ? 6 : 4;
  for (const g of [...groups.values()].filter((x) => x.level === lvl && x.count >= min).sort((a, b) => b.count - a.count).slice(0, lvl >= 8 ? 30 : 20)) {
    const pick = (lo, hi) => g.boards.filter((b) => b.p >= lo && b.p <= hi).sort((a, b) => a.p - b.p || b.items - a.items)[0];
    const top = pick(1, 2), mid = pick(3, 5);
    if (top) boards.push({ level: lvl, label: g.label, tier: 'top', count: g.count, units: place(top.units) });
    if (mid) boards.push({ level: lvl, label: g.label, tier: 'mid', count: g.count, units: place(mid.units) });
  }
}

// Levels 3 to 6: the data only has each player's final board, so real early boards do not exist. These are built from the
// most common late comps by keeping their cheaper units (cost, star level and item count limited as in a normal game).
const byName = new Map(data.champions.map((c) => [c.name, c]));
const CAP = { 3: 2, 4: 3, 5: 3, 6: 4 };
const starFor = (cost, lvl) => (cost === 1 ? (lvl >= 4 ? 2 : 1) : cost === 2 ? (lvl >= 5 ? 2 : 1) : cost === 3 && lvl >= 6 ? 2 : 1);
const itemsFor = (lvl) => (lvl >= 6 ? 2 : lvl >= 5 ? 1 : 0);
const seenLabel = new Set();
for (const g of [...groups.values()].filter((x) => x.level >= 8).sort((a, b) => b.count - a.count)) {
  if (seenLabel.has(g.label) || seenLabel.size >= 20) continue;
  seenLabel.add(g.label);
  const pick = (lo, hi) => g.boards.filter((b) => b.p >= lo && b.p <= hi).sort((a, b) => a.p - b.p || b.items - a.items)[0];
  for (const [tier, src] of [['top', pick(1, 2)], ['mid', pick(3, 5)]]) {
    if (!src) continue;
    for (const lvl of [3, 4, 5, 6]) {
      const cheap = src.units.filter((u) => (byName.get(u.name)?.cost || 9) <= CAP[lvl])
        .sort((a, b) => (b.items.length - a.items.length) || ((byName.get(b.name)?.cost || 0) - (byName.get(a.name)?.cost || 0)))
        .slice(0, lvl)
        .map((u) => ({ ...u, star: starFor(byName.get(u.name).cost, lvl), items: u.items.slice(0, itemsFor(lvl)), extraTraits: [] }));
      if (cheap.length < Math.max(2, lvl - 1)) continue;
      boards.push({ level: lvl, label: g.label, tier, count: g.count, built: true, units: place(cheap) });
    }
  }
}
writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString().slice(0, 10), boards }));
console.log(`${boards.length} opponent boards from ${groups.size} comps`);
