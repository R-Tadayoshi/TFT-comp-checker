// Ranks single items on Kayle inside the user's comp against a fixed enemy board, by Kayle's damage and win rate.
import { readFileSync } from 'node:fs';
import { unitSpec } from '../core/build.js';
import { simulate } from '../core/harness.js';
import { buildFromSnapshot } from '../../js/snapshot.js';
import set19 from '../rules/set19/index.js';

const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const S = (name, star, items, row, col) => unitSpec(data, set19, { name, star, items, row, col });
const RUNS = Number(process.argv[2] || 150);

const mine = (kItems) => [
  S('Yorick', 2, ['Gargoyle Stoneplate', 'Gargoyle Stoneplate', "Protector's Vow"], 0, 3),
  S('Swain', 2, [], 1, 3), S('Galio', 2, [], 2, 6),
  S('Kayle', 2, kItems, 3, 0), S('Mel', 2, ['Void Staff', 'Spear of Shojin'], 3, 1), S('Bard', 2, [], 3, 2), S('Olaf', 2, [], 3, 6),
];
// Mirror match: the same comp, Kayle with the ladder's most common build.
const enemy = () => mine(["Guinsoo's Rageblade", 'Jeweled Gauntlet', 'Void Staff']);
const enemyOld = () => [
  S('Garen', 2, ["Warmog's Armor", 'Bramble Vest', 'Dragon\'s Claw'], 0, 3), S('Swain', 2, [], 0, 2), S('Galio', 2, [], 0, 4),
  S('Jinx', 2, ["Guinsoo's Rageblade", 'Infinity Edge', 'Last Whisper'], 3, 0), S('Ahri', 2, ['Jeweled Gauntlet', "Archangel's Staff", 'Blue Buff'], 3, 6),
  S('Bard', 2, [], 3, 3), S('Olaf', 2, [], 1, 3),
];

const t0 = Date.now();
const run = (k) => simulate(() => { const a = mine(k), b = enemy(); set19.applyTraits(data, a); set19.applyTraits(data, b); return [a, b]; }, { runs: RUNS });
const base = run([]);
const kayle = (r) => r.units.find((u) => u.team === 0 && u.name === 'Kayle');
const b = kayle(base);
const rows = data.items.map((it) => {
  const r = run([it.name]);
  return { item: it.name, dmg: kayle(r).dealt / b.dealt - 1, win: r.winRate };
}).sort((a, c) => c.win - a.win);
console.log(`no items: Kayle dmg ${b.dealt.toFixed(0)}, casts ${b.casts.toFixed(2)}, win ${(base.winRate * 100).toFixed(0)}%  (${RUNS} fights each, ${((Date.now() - t0) / 1000).toFixed(1)}s so far)`);
for (const r of rows) console.log(`${r.item.padEnd(22)} dmg ${(r.dmg * 100).toFixed(0).padStart(4)}%   win ${(r.win * 100).toFixed(0)}%`);
console.log(`total ${((Date.now() - t0) / 1000).toFixed(1)}s`);
