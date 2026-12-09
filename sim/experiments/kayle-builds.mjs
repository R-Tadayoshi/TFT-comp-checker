// Compares full 3-item Kayle builds inside the user's comp against a fixed enemy board.
import { readFileSync } from 'node:fs';
import { unitSpec } from '../core/build.js';
import { simulate } from '../core/harness.js';
import { buildFromSnapshot } from '../../js/snapshot.js';
import set19 from '../rules/set19/index.js';
const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const S = (name, star, items, row, col) => unitSpec(data, set19, { name, star, items, row, col });
const RUNS = Number(process.argv[2] || 300);
const mine = (k) => [S('Yorick', 2, ['Gargoyle Stoneplate', 'Gargoyle Stoneplate', "Protector's Vow"], 0, 3), S('Swain', 2, [], 0, 2), S('Galio', 2, [], 0, 4),
  S('Kayle', 2, k, 3, 0), S('Mel', 2, ['Void Staff', 'Spear of Shojin'], 3, 1), S('Bard', 2, [], 3, 2), S('Olaf', 2, [], 1, 3)];
const enemy = () => [S('Garen', 2, ["Warmog's Armor", 'Bramble Vest', "Dragon's Claw"], 0, 3), S('Swain', 2, [], 0, 2), S('Galio', 2, [], 0, 4),
  S('Jinx', 2, ["Guinsoo's Rageblade", 'Infinity Edge', 'Last Whisper'], 3, 0), S('Ahri', 2, ['Jeweled Gauntlet', "Archangel's Staff", 'Blue Buff'], 3, 6), S('Bard', 2, [], 3, 3), S('Olaf', 2, [], 1, 3)];
const builds = [
  ['Your build', ['Red Buff', 'Jeweled Gauntlet', "Striker's Flail"]],
  ['Ladder core', ["Guinsoo's Rageblade", 'Jeweled Gauntlet', 'Void Staff']],
  ['Guinsoo + JG + Striker', ["Guinsoo's Rageblade", 'Jeweled Gauntlet', "Striker's Flail"]],
  ['Guinsoo + Rabadon + Archangel', ["Guinsoo's Rageblade", "Rabadon's Deathcap", "Archangel's Staff"]],
  ['Guinsoo + HoJ + Titan', ["Guinsoo's Rageblade", 'Hand Of Justice', "Titan's Resolve"]],
  ['Guinsoo + JG + HoJ', ["Guinsoo's Rageblade", 'Jeweled Gauntlet', 'Hand Of Justice']],
  ['Tank items (control)', ["Warmog's Armor", 'Bramble Vest', "Dragon's Claw"]],
];
for (const [label, items] of builds) {
  const r = simulate(() => [mine(items), enemy()], { runs: RUNS, seed: 100 });
  const k = r.units.find((u) => u.team === 0 && u.name === 'Kayle');
  console.log(`${label.padEnd(32)} win ${(r.winRate * 100).toFixed(1)}% ±${(r.ci95 * 100).toFixed(1)}  Kayle dmg ${k.dealt.toFixed(0)}  fight ${r.avgTime.toFixed(1)}s`);
}
