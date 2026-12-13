// Runs many seeded fights and averages them.
import { Fight } from './fight.js';

// makeTeams(seed) must return fresh specs each time ([teamA, teamB]); install hooks run per fight.
export function simulate(makeTeams, { runs = 200, seed = 1, rules } = {}) {
  let wins = 0, losses = 0, draws = 0, drawScore = 0, time = 0;
  const per = new Map();
  // survivors per side (summons and field objects not counted), overall and in the fights each side won
  const alive = [0, 0], aliveWon = [0, 0];
  for (let i = 0; i < runs; i++) {
    const res = new Fight(makeTeams(seed + i), { seed: seed + i, rules }).run();
    if (res.winner === 0) wins++; else if (res.winner === 1) losses++; else { draws++; drawScore += 0.5 + (res.hpShare[0] - res.hpShare[1]) / 2; }
    time += res.time;
    const left = [0, 1].map((t) => res.units.filter((u) => u.team === t && u.alive && !u.summon).length);
    alive[0] += left[0]; alive[1] += left[1];
    if (res.winner === 0) aliveWon[0] += left[0]; else if (res.winner === 1) aliveWon[1] += left[1];
    for (const u of res.units) {
      const k = `${u.team}:${u.name}`;
      const p = per.get(k) || { name: u.name, team: u.team, dealt: 0, taken: 0, healed: 0, casts: 0, attacks: 0, survived: 0, byType: { physical: 0, magic: 0, true: 0 }, bySource: { attack: 0, ability: 0, other: 0 } };
      p.dealt += u.dealt; p.taken += u.taken; p.healed += u.healed; p.casts += u.casts; p.attacks += u.attacks; p.survived += u.alive ? 1 : 0; p.diedAt = (p.diedAt || 0) + (u.diedAt ?? res.time); p.summon = u.summon;
      for (const k of Object.keys(p.byType)) p.byType[k] += u.byType[k]; for (const k of Object.keys(p.bySource)) p.bySource[k] += u.bySource[k];
      per.set(k, p);
    }
  }
  const units = [...per.values()].map((p) => ({
    ...p, dealt: p.dealt / runs, taken: p.taken / runs, healed: p.healed / runs, casts: p.casts / runs, attacks: p.attacks / runs, survived: p.survived / runs, diedAt: p.diedAt / runs,
    byType: Object.fromEntries(Object.entries(p.byType).map(([k, v]) => [k, v / runs])), bySource: Object.fromEntries(Object.entries(p.bySource).map(([k, v]) => [k, v / runs])),
  }));
  // A fight that hits the time limit counts by remaining Health share (0.5 = even).
  const winRate = (wins + drawScore) / runs;
  return { runs, winRate, wins, losses, draws, avgTime: time / runs, ci95: 1.96 * Math.sqrt((winRate * (1 - winRate)) / runs), units,
    survivors: alive.map((v) => v / runs), survivorsWhenWon: [wins ? aliveWon[0] / wins : 0, losses ? aliveWon[1] / losses : 0] };
}
