// Turns downloaded lobbies into per-champion item statistics for the Item lab.
//
//   node scripts/build-item-stats.mjs <matches-dir> <out.json> [--version 19.1]
//
// For every champion it uses the copies that hold exactly 3 completed items (a full build), and reports:
//   - base:  how many full-build copies and their average placement,
//   - items: for each item, how many of those copies held it and their average placement,
//   - builds: the most played exact 3-item builds with their average placement,
//   - byTrait: the same numbers for boards running each trait (the comp context).
// Average placement is biased (strong boards finish high whatever they hold), so the Item lab compares an item
// with the champion's own average and shrinks small samples towards zero (see js/realstats.js).

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { buildFromSnapshot } from '../js/snapshot.js';

const [DIR = 'data/matches', OUT = 'data/item-stats.json'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const vIdx = process.argv.indexOf('--version');
const VERSION = vIdx > 0 ? process.argv[vIdx + 1] : null;

const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const champ = new Map(data.champions.map((c) => [c.id, c.name]));
const items = new Map([...data.items, ...data.specialItems].map((i) => [i.id, i.name])); // radiant and artifact items count as items of their own
const traitName = new Map(data.traits.map((t) => [t.id, t.name]));
const uniqueTrait = new Set(data.traits.filter((t) => t.tiers.length === 1 && t.tiers[0].min === 1).map((t) => t.name));

const itemName = (id) => items.get(id) || null;
const versionOf = (v) => ((/(\d+\.\d+)/.exec(v || '') || [])[1] || '?');

// Every active non-unique trait on the board: a comp is described by the traits it runs (e.g. "Jazz", "Pentakill").
// A board counts for each of its traits, so "Kayle with Jazz" and "Kayle with Pentakill" can overlap.
function boardTraits(p) {
  return (p.traits || []).map((x) => traitName.get(x.name) || x.name).filter((n) => !uniqueTrait.has(n));
}

const acc = new Map(); // champion -> stats
const get = (k) => { if (!acc.has(k)) acc.set(k, { n: 0, sum: 0, items: new Map(), builds: new Map(), byTrait: new Map() }); return acc.get(k); };
const add = (m, k, place) => { const r = m.get(k) || [0, 0, 0]; r[0]++; r[1] += place; if (place <= 4) r[2]++; m.set(k, r); };

let lobbies = 0;
const versions = {};
for (const f of readdirSync(DIR)) {
  if (!f.endsWith('.json') || f === 'index.json' || f === 'item-stats.json') continue;
  let m;
  try { m = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')); } catch { continue; }
  if (m.set !== 19 || (m.queue && m.queue !== 1100)) continue;
  const v = versionOf(m.version);
  if (VERSION && v !== VERSION) continue;
  versions[v] = (versions[v] || 0) + 1;
  lobbies++;
  for (const p of m.players) {
    const traitsHere = boardTraits(p);
    for (const u of p.units) {
      const name = champ.get(u.id);
      if (!name) continue;
      const its = u.items.map(itemName).filter(Boolean);
      // Thief's Gloves fills all three slots with random items, so those copies say nothing about choices.
      if (its.length !== 3 || its.some((n) => /Thief's Gloves/.test(n))) continue;
      const s = get(name);
      s.n++; s.sum += p.placement; if (p.placement <= 4) s.top4 = (s.top4 || 0) + 1;
      for (const it of new Set(its)) add(s.items, it, p.placement);
      add(s.builds, its.slice().sort().join(' + '), p.placement);
      for (const main of traitsHere) {
        const t = s.byTrait.get(main) || { n: 0, sum: 0, items: new Map(), builds: new Map() };
        t.n++; t.sum += p.placement;
        for (const it of new Set(its)) add(t.items, it, p.placement);
        add(t.builds, its.slice().sort().join(' + '), p.placement);
        s.byTrait.set(main, t);
      }
    }
  }
}

const r2 = (x) => Math.round(x * 100) / 100;
const itemsOut = (m) => Object.fromEntries([...m].map(([k, [n, sum, t4]]) => [k, [n, r2(sum / n), t4]]));
const buildsOut = (m, min = 2) => [...m].filter(([, [n]]) => n >= min).sort((a, b) => b[1][0] - a[1][0]).map(([k, [n, sum, t4]]) => [k.split(' + '), n, r2(sum / n), t4]);
const out = {
  meta: { generated: new Date().toISOString(), lobbies, versions, note: 'Copies of each champion with exactly 3 completed items (Thief\'s Gloves excluded); items: [count, average placement, top-4 count].' },
  units: {},
};
for (const [name, s] of acc) {
  if (s.n < 5) continue;
  out.units[name] = {
    n: s.n, avg: r2(s.sum / s.n), top4: s.top4 || 0,
    items: itemsOut(s.items),
    // Every exact build seen at least twice: used for the most played builds and for "what if I miss an item" answers.
    builds: buildsOut(s.builds),
    byTrait: Object.fromEntries([...s.byTrait].filter(([, t]) => t.n >= 40).map(([k, t]) => [k, { n: t.n, avg: r2(t.sum / t.n), items: itemsOut(t.items), builds: buildsOut(t.builds, 3) }])),
  };
}
writeFileSync(OUT, JSON.stringify(out));
console.log(`item stats: ${lobbies} lobbies (${JSON.stringify(versions)}), ${Object.keys(out.units).length} champions -> ${OUT}`);
