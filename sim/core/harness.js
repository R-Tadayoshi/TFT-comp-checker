// Runs many seeded fights and averages them.
import { Fight } from './fight.js';

// makeTeams(seed) must return fresh specs each time ([teamA, teamB]); install hooks run per fight.
export function simulate(makeTeams, { runs = 200, seed = 1, rules } = {}) {
  let wins = 0, losses = 0, draws = 0, drawScore = 0, time = 0;
  const per = new Map();
  for (let i = 0; i < runs; i++) {
    const res = new Fight(makeTeams(seed + i), { seed: seed + i, rules }).run();
    if (res.winner === 0) wins++; else if (res.winner === 1) losses++; else { draws++; drawScore += 0.5 + (res.hpShare[0] - res.hpShare[1]) / 2; }
    time += res.time;
    for (const u of res.units) {
      const k = `${u.team}:${u.name}`;
      const p = per.get(k) || { name: u.name, team: u.team, dealt: 0, taken: 0, healed: 0, casts: 0, attacks: 0, survived: 0, byType: { physical: 0, magic: 0, true: 0 }, bySource: { attack: 0, ability: 0, other: 0 } };
      p.dealt += u.dealt; p.taken += u.taken; p.healed += u.healed; p.casts += u.casts; p.attacks += u.attacks; p.survived += u.alive ? 1 : 0;
      for (const k of Object.keys(p.byType)) p.byType[k] += u.byType[k]; for (const k of Object.keys(p.bySource)) p.bySource[k] += u.bySource[k];
      per.set(k, p);
    }
  }
  const units = [...per.values()].map((p) => ({
    ...p, dealt: p.dealt / runs, taken: p.taken / runs, healed: p.healed / runs, casts: p.casts / runs, attacks: p.attacks / runs, survived: p.survived / runs,
    byType: Object.fromEntries(Object.entries(p.byType).map(([k, v]) => [k, v / runs])), bySource: Object.fromEntries(Object.entries(p.bySource).map(([k, v]) => [k, v / runs])),
  }));
  // A fight that hits the time limit counts by remaining Health share (0.5 = even).
  const winRate = (wins + drawScore) / runs;
  return { runs, winRate, wins, losses, draws, avgTime: time / runs, ci95: 1.96 * Math.sqrt((winRate * (1 - winRate)) / runs), units };
}
