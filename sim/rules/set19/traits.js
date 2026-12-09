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

  // ---- added with the full-roster pass; ◆ (hidden) numbers are GUESSES, see sim/ASSUMPTIONS.md ----
  Bodyguard(f, u, lvl, { data }) {
    const v = pick(lvl, [22, 55, 105]) * (has(data, u.name, 'Bodyguard') ? 1.5 : 1); // GUESS: Bodyguards get 1.5x
    f.mod(u, { stat: 'armor', add: v }); f.mod(u, { stat: 'mr', add: v });
  },
  Choreographer(f, u, lvl, { data }) {
    const k = has(data, u.name, 'Choreographer') ? 2 : 1;
    const front = u.team === 0 ? u.r <= 5 : u.r >= 2; // starts in the front 2 rows
    if (front) f.on(u, 'combatStart', () => f.shield(u, u, pick(lvl, [150, 225, 375, 550]) * k, 15)); // GUESS: 15 s
    else f.mod(u, { stat: 'amp', add: pick(lvl, [0.06, 0.10, 0.15, 0.20]) * k });
  },
  Collab(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Collab')) return;
    let n = 0; const v = pick(lvl, [0.12, 0.22]);
    const tick = () => { if (++n === 10) { f.mod(u, { stat: 'ad', add: v }); f.mod(u, { stat: 'ap', add: v * 100 }); } }; // GUESS: 10 hits
    f.on(u, 'damaged', tick); f.on(u, 'dealDamage', tick);
  },
  Hyperpop(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Hyperpop')) return;
    f.addMaxHp(u, pick(lvl, [100, 150, 200, 350])); f.mod(u, { stat: 'as', add: pick(lvl, [0.10, 0.15, 0.20, 0.33]) });
  },
  Encore(f, u, lvl, { data }) {
    if (has(data, u.name, 'Encore')) f.mod(u, { stat: 'amp', add: pick(lvl, [0.25, 0.5]) * 0.5 }); // GUESS: half of abilities fire projectiles
  },
  'Gu Feng'(f, u, lvl, { data, level = 8 }) {
    if (!has(data, u.name, 'Gu Feng')) return;
    f.mod(u, { stat: 'ad', add: 0.02 * level }); f.mod(u, { stat: 'ap', add: 2 * level });
    f.mod(u, { stat: 'armor', add: 2 * level }); f.mod(u, { stat: 'mr', add: 2 * level });
    if (lvl >= 2) f.addMaxHp(u, u.maxHp * 0.02 * level);
  },
  Hitmaker(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Hitmaker')) return;
    f.mod(u, { stat: 'ad', add: pick(lvl, [0.2, 0.4]) + ((u.itemCount || 0) >= 2 ? 0.2 : 0) }); // GUESS: Big Shot = +20% more for units with 2+ items
  },
  'K/DA'(f, u, lvl, { data, active }) {
    if (!has(data, u.name, 'K/DA')) return;
    const stars = active.get('K/DA').stars || 0;
    const boost = stars >= 10 ? 1.25 : 1;
    if (stars >= 3) u.maxMana = Math.round(u.maxMana * (1 - 0.1 * boost));
    const pulse = () => {
      if (stars >= 5) f.shield(u, u, u.maxHp * 0.12 * boost, 8);
      if (stars >= 7) f.mod(u, { stat: 'as', add: 0.45 * boost * 0.5, until: f.time + 8 });
      if (stars >= 13 && u === f.allies(u).find((x) => has(data, x.name, 'K/DA'))) for (const e of f.enemies(u)) f.status(e, 'stun', 1);
      if (stars >= 15 && u === f.allies(u).find((x) => has(data, x.name, 'K/DA'))) for (const e of f.enemies(u)) for (let s = 1; s <= 8; s++) f.after(s, () => f.damage(u, e, e.maxHp * 0.1 / 8, 'magic', { noAmp: true }));
    };
    f.on(u, 'combatStart', pulse);
    f.after(15, pulse, u); // GUESS: second pulse after 15 s
  },
  Manager(f, u, lvl, { data }) {
    if (!u.spotlight) return; // the ally on the spotlight hex: the one with the most items (GUESS)
    const give = () => { f.mod(u, { stat: 'ad', add: 0.06 }); f.mod(u, { stat: 'ap', add: 6 }); if (lvl >= 2) f.gainMana(u, 8); };
    f.on(u, 'combatStart', give); f.every(u, 6, give); // GUESS: every 6 s
  },
  'Ionic Spark'(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Ionic Spark')) return;
    f.addMaxHp(u, pick(lvl, [100, 225, 400, 400]));
    f.every(u, 5, () => { f.heal(u, u, u.maxHp * 0.02); f.mod(u, { stat: 'as', add: 0.07 }); }); // GUESS: every 5 s
    if (lvl >= 2) { if (u.base.ad >= 40) f.mod(u, { stat: 'ad', add: 0.22 }); else f.mod(u, { stat: 'ap', add: 22 }); }
  },
  Slayer(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Slayer')) return;
    const as = pick(lvl, [0.2, 0.35, 0.55]), om = pick(lvl, [0.08, 0.10, 0.12]);
    const a = { stat: 'as', add: as, mult: 0, until: Infinity }, o = { stat: 'omni', add: om, mult: 0, until: Infinity };
    u.mods.push(a, o);
    f.every(u, 0.25, () => { const k = 1 + (1 - u.hp / u.maxHp); a.add = as * k; o.add = om * k; }); // GUESS: up to double at 0 Health
  },
  Mariachi(f, u) { u.mariachi = true; },
  Disco(f, u) { f.every(u, 1, () => f.heal(u, u, u.maxHp * 0.008)); },
  Prodigy(f, u, lvl, { data }) { f.mod(u, { stat: 'manaRegen', add: pick(lvl, [2, 3, 5, 6]) * (has(data, u.name, 'Prodigy') ? 2 : 1) }); }, // GUESS: Prodigies get 2x
  'Beat Master'(f, u) { u.beatMaster = true; },
  Renegade(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Renegade')) return;
    f.mod(u, { stat: 'precision', add: 1 });
    f.mod(u, { stat: 'crit', add: pick(lvl, [0.15, 0.2, 0.25, 0.35]) });
    f.mod(u, { stat: 'critMult', add: pick(lvl, [0.12, 0.16, 0.20, 0.22]) });
    if (lvl >= 4) f.mod(u, { stat: 'dur', add: 0.1 });
  },
  Tango(f, u) {
    if (u.name !== 'Twisted Fate') return;
    f.on(u, 'combatStart', () => {
      const p = f.allies(u, false).sort((a, b) => f.dist(u, a) - f.dist(u, b))[0]; if (!p) return;
      f.mod(p, { stat: 'as', add: 0.15 });
      f.on(p, 'dealDamage', (f, p, tgt, info) => { if (info.attack || info.ability) { f.status(tgt, 'burn', 3, { pct: 0.01, source: p }); f.status(tgt, 'wound', 3, { pct: 0.33 }); } });
    });
  },
  Trickshot(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Trickshot')) return;
    const pct = pick(lvl, [0.22, 0.33, 0.33]), bounces = pick(lvl, [1, 1, 2]);
    f.on(u, 'dealDamage', (f, u, tgt, info) => {
      if (u.bouncing || !(info.attack || info.ability)) return;
      u.bouncing = true;
      let from = tgt, amount = info.amount;
      for (let i = 0; i < bounces; i++) {
        const next = f.enemies(u).filter((e) => e !== from).sort((a, b) => f.dist(from, a) - f.dist(from, b))[0];
        if (!next) break;
        amount *= pct; f.damage(u, next, amount, info.type, { noAmp: true }); from = next;
      }
      u.bouncing = false;
    });
  },
  Classical(f, u, lvl, { data }) {
    if (has(data, u.name, 'Classical')) f.mod(u, { stat: 'amp', add: pick(lvl, [0.08, 0.20, 0.35]) * 0.75 }); // GUESS: enemies Captivated most of the fight
  },
};

// Install the active traits on a team's specs (adds a hook to each spec). Returns the list of active traits.
// ctx.level: the player's level (Gu Feng). Defaults to 8.
export function applyTraits(data, specs, ctx = {}) {
  const active = activeTraits(data, specs);
  if (active.has('K/DA')) active.get('K/DA').stars = specs.filter((s) => has(data, s.name, 'K/DA')).reduce((a, s) => a + (s.star || 1), 0);
  const carry = specs.filter((s) => !s.summon).sort((a, b) => (b.itemCount || 0) - (a.itemCount || 0))[0];
  if (carry && active.has('Manager')) carry.spotlight = true;
  for (const [name, a] of active) {
    const t = data.traits.find((x) => x.name === name);
    if (t && t.tiers.length === 1 && t.tiers[0].min === 1) a.unique = true;
    const fn = traits[name];
    if (!fn) { a.simulated = false; continue; }
    a.simulated = true;
    for (const s of specs) if (!s.summon) s.install = [...(s.install || []), (f, u) => fn(f, u, a.level, { data, active, level: ctx.level || 8 })];
  }
  return active;
}
