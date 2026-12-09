// Set 19 trait effects. Text from METAsrc 19.1. Values shown as ◆ in the source (hidden numbers) are GUESSES,
// listed in sim/ASSUMPTIONS.md. Traits not in this file are not simulated yet.

// Active tier of each trait for one team: counts unique champions (summons do not count).
export function activeTraits(data, specs) {
  const count = new Map();
  const seen = new Set();
  for (const s of specs) {
    if (s.summon) continue;
    const c = data.champions.find((x) => x.name === s.name);
    const own = seen.has(s.name) ? [] : (c && c.traits) || [];
    seen.add(s.name);
    // Emblems add their trait to the holder (if the holder does not have it already).
    const extra = (s.extraTraits || []).filter((t) => !((c && c.traits) || []).includes(t));
    for (const t of [...own, ...extra]) count.set(t, (count.get(t) || 0) + 1);
  }
  const active = new Map();
  for (const t of data.traits) {
    const k = count.get(t.name) || 0;
    const tiers = t.tiers.filter((x) => k >= x.min);
    if (tiers.length) active.set(t.name, { count: k, level: tiers.length, min: tiers[tiers.length - 1].min });
  }
  return active;
}

const has = (data, name, trait) => ((data.champions.find((x) => x.name === name) || {}).traits || []).includes(trait);
const pick = (lvl, list) => list[Math.min(list.length, lvl) - 1];

// Each entry: (f, u, level, ctx) => void, run for every unit of the team when the trait is active.
export const traits = {
  Arcanist(f, u, lvl, { data }) {
    const team = pick(lvl, [0.12, 0.18, 0.30]), own = pick(lvl, [0.25, 0.50, 0.75]);
    f.mod(u, { stat: 'ap', mult: has(data, u.name, 'Arcanist') ? own : team });
  },
  Frontman(f, u, lvl, { data }) {
    const team = pick(lvl, [0.15, 0.22, 0.35]), own = pick(lvl, [0.25, 0.40, 0.60]);
    if (!has(data, u.name, 'Frontman')) { f.addMaxHp(u, u.maxHp * team); return; }
    f.addMaxHp(u, u.maxHp * team);
    let raised = false;
    f.on(u, 'cast', () => { if (!raised) { raised = true; f.addMaxHp(u, (u.maxHp / (1 + team)) * (own - team)); } });
  },
  Juggernaut(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Juggernaut')) return;
    const lo = pick(lvl, [0.18, 0.28, 0.35]), hi = pick(lvl, [0.25, 0.35, 0.48]);
    const m = { stat: 'dur', add: lo, mult: 0, until: Infinity };
    u.mods.push(m);
    f.every(u, 0.1, () => { m.add = lo + (hi - lo) * (1 - u.hp / u.maxHp); });
  },
  Jazz(f, u, lvl, { active }) {
    const n = [...active.values()].filter((t) => t.unique !== true).length; // GUESS: every active trait counts
    f.addMaxHp(u, u.maxHp * pick(lvl, [0.015, 0.025, 0.03]) * n);
    f.mod(u, { stat: 'amp', add: pick(lvl, [0.01, 0.015, 0.02]) * n });
  },
  Swiftstriker(f, u, lvl, { data }) {
    const per = pick(lvl, [0.05, 0.08, 0.15, 0.22]);
    f.mod(u, { stat: 'as', add: per }); // GUESS: the team gets one stack
    if (!has(data, u.name, 'Swiftstriker')) return;
    let n = 0;
    f.every(u, 3, () => { if (n < 4) { n++; f.mod(u, { stat: 'as', add: per }); } }); // GUESS: +1 stack every 3 s, up to 4 more
  },
  'R&B'(f, u, lvl) {
    f.mod(u, { stat: 'abilityReduction', add: 0.06 }); // soul link (level 2, Mel + Rell) not simulated
  },
  Pentakill(f, u, lvl) {
    // GUESS: "execute" = enemies hit below 10% Health die; 1 execution at 3, 3 at 5+. Ghouls and Iron Maiden not simulated.
    f.on(u, 'dealDamage', (f, u, tgt) => {
      const st = (f.pentakill ||= {});
      st[u.team] ??= pick(lvl, [1, 3, 3]);
      if (st[u.team] > 0 && tgt.alive && tgt.hp > 0 && tgt.hp < tgt.maxHp * 0.1) { st[u.team]--; f.kill(tgt, u); }
    });
  },
};

// Install the active traits on a team's specs (adds a hook to each spec). Returns the list of active traits.
export function applyTraits(data, specs) {
  const active = activeTraits(data, specs);
  for (const [name, a] of active) {
    const t = data.traits.find((x) => x.name === name);
    if (t && t.tiers.length === 1 && t.tiers[0].min === 1) a.unique = true;
    const fn = traits[name];
    if (!fn) { a.simulated = false; continue; }
    a.simulated = true;
    for (const s of specs) if (!s.summon) s.install = [...(s.install || []), (f, u) => fn(f, u, a.level, { data, active })];
  }
  return active;
}
