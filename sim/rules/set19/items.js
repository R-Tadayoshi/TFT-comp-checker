// Set 19 item effects as hooks. Flat stats come from the components (see sim/core/build.js); these add the text effects.
// Source: item text from METAsrc, build 19.1.0.6018196 (config/snapshots/set19.source.json). Durations that the text
// does not give are marked GUESS and listed in sim/ASSUMPTIONS.md.

const isFrontline = (u) => /Tank|Fighter/.test(u.role || '');
const NEGATIVE = ['stun', 'burn', 'wound', 'sunder', 'shred'];

// Keeps a mod whose value is recomputed every `period` seconds (Gargoyle, Steadfast, Hand of Justice…).
function live(f, u, stat, compute, period = 0.25) {
  const m = { stat, add: 0, mult: 0, until: Infinity };
  u.mods.push(m);
  const upd = () => { m.add = compute(f, u); };
  f.on(u, 'combatStart', upd);
  f.every(u, period, upd);
  return m;
}
const burnWound = (f, src, tgt, seconds) => {
  f.status(tgt, 'burn', seconds, { pct: 0.01, source: src });
  f.status(tgt, 'wound', seconds, { pct: 0.33 });
};

export const items = {
  "Deathblade": (f, u) => f.mod(u, { stat: 'ad', mult: 0.15 }),

  "Edge of Night": (f, u) => f.onHealthBelow(u, 0.4, () => {
    f.status(u, 'untargetable', 1); // GUESS: "briefly" = 1 s
    for (const s of NEGATIVE) delete u.statuses[s];
    f.heal(u, u, (u.maxHp - u.hp) * 0.15);
  }),

  "Sterak's Gage": (f, u) => f.onHealthBelow(u, 0.6, () => f.shield(u, u, u.maxHp * 0.4, 4, { decay: true })),

  "Hextech Gunblade": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => {
    const allies = f.allies(u);
    if (!allies.length) return;
    const low = allies.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a));
    f.heal(u, low, info.amount * 0.2);
  }),

  "Bloodthirster": (f, u) => f.onHealthBelow(u, 0.5, () => {
    f.shield(u, u, u.maxHp * 0.25, 5); // GUESS: 5 s shield
    f.mod(u, { stat: 'omni', add: 0.15 });
  }),

  "Giant Slayer": (f, u) => f.on(u, 'ampVs', (f, u, tgt) => (/Tank/.test(tgt.role || '') ? 0.15 : 0)),

  "Infinity Edge": (f, u) => f.mod(u, { stat: 'precision', add: 1 }),
  "Jeweled Gauntlet": (f, u) => f.mod(u, { stat: 'precision', add: 1 }),

  "Spear of Shojin": (f, u) => f.mod(u, { stat: 'manaPerAttack', add: 5 }),

  "Bramble Vest": (f, u) => {
    f.addMaxHp(u, u.maxHp * 0.06);
    f.mod(u, { stat: 'attackReduction', add: 0.05 });
    let ready = 0;
    f.on(u, 'damaged', (f, u, src, info) => {
      if (!info.attack || f.time < ready) return;
      ready = f.time + 2;
      for (const e of f.within(u, 1, f.enemies(u))) f.damage(u, e, 100, 'magic', { noAmp: true });
    });
  },

  "Sunfire Cape": (f, u) => {
    f.addMaxHp(u, u.maxHp * 0.08);
    f.every(u, 2, () => {
      const e = f.nearest(u, f.within(u, 2, f.enemies(u)));
      if (e) burnWound(f, u, e, 10);
    }, { start: 0 });
  },

  "Crownguard": (f, u) => {
    f.mod(u, { stat: 'healAmp', add: 0.2 });
    f.on(u, 'combatStart', () => f.shield(u, u, u.maxHp * 0.2, 8));
  },

  "Gargoyle Stoneplate": (f, u) => {
    const n = (f, u) => 10 * f.units.filter((v) => v.alive && v.team !== u.team && v.target === u).length;
    live(f, u, 'armor', n);
    live(f, u, 'mr', n);
  },

  "Titan's Resolve": (f, u) => {
    let stacks = 0;
    const add = () => {
      if (stacks >= 25) return;
      stacks++;
      f.mod(u, { stat: 'ad', add: 0.02 });
      f.mod(u, { stat: 'ap', add: 2 });
      if (stacks === 25) { f.addMaxHp(u, u.maxHp * 0.15); f.status(u, 'unstoppable', 999); }
    };
    f.on(u, 'attack', add);
    f.on(u, 'damaged', add);
  },

  "Steadfast Heart": (f, u) => live(f, u, 'dur', (f, u) => (u.hp > u.maxHp * 0.5 ? 0.15 : 0.05), 0.1),

  "Protector's Vow": (f, u) => {
    f.on(u, 'combatStart', () => f.gainMana(u, 20));
    f.onHealthBelow(u, 0.4, () => { f.gainMana(u, 15); f.shield(u, u, u.maxHp * 0.2, 5); }); // GUESS: 5 s shield
  },

  "Warmog's Armor": (f, u) => f.addMaxHp(u, u.maxHp * 0.18),

  "Morellonomicon": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack || info.ability) burnWound(f, u, tgt, 10); }),

  "Evenshroud": (f, u) => {
    f.mod(u, { stat: 'armor', add: 15, until: 15 });
    f.mod(u, { stat: 'mr', add: 15, until: 15 });
    f.every(u, 0.5, () => { for (const e of f.within(u, 2, f.enemies(u))) f.status(e, 'sunder', 1, { pct: 0.3 }); }, { start: 0 });
  },

  "Nashor's Tooth": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack) f.gainMana(u, info.crit ? 4 : 2); }),

  "Striker's Flail": (f, u) => {
    const active = [];
    f.on(u, 'dealDamage', (f, u, tgt, info) => {
      if (!info.crit) return;
      const live = active.filter((m) => m.until > f.time);
      if (live.length >= 4) { live.sort((a, b) => a.until - b.until)[0].until = f.time + 5; return; }
      const m = { stat: 'amp', add: 0.05, mult: 0, until: f.time + 5 };
      u.mods.push(m); active.push(m);
    });
  },

  "Spirit Visage": (f, u) => f.every(u, 0.5, () => f.heal(u, u, (u.maxHp - u.hp) * 0.02 * 0.5)),

  "Rabadon's Deathcap": (f, u) => f.mod(u, { stat: 'ap', mult: 0.15 }),

  "Ionic Spark": (f, u) => {
    f.every(u, 0.5, () => { for (const e of f.within(u, 2, f.enemies(u))) f.status(e, 'shred', 1, { pct: 0.3 }); }, { start: 0 });
    f.on(u, 'anyCast', (f, u, caster, mana) => {
      if (caster.team !== u.team && f.dist(u, caster) <= 2) f.damage(u, caster, 1.5 * mana, 'magic', { noAmp: true });
    });
  },

  "Guinsoo's Rageblade": (f, u) => f.every(u, 1, () => f.mod(u, { stat: 'as', add: 0.07 })),

  "Archangel's Staff": (f, u) => f.every(u, 5, () => f.mod(u, { stat: 'ap', add: 20 })),

  "Dragon's Claw": (f, u) => {
    f.addMaxHp(u, u.maxHp * 0.06);
    f.every(u, 2, () => f.heal(u, u, u.maxHp * 0.025));
  },

  "Kraken's Fury": (f, u) => {
    let n = 0;
    f.on(u, 'attack', () => {
      if (n >= 15) return;
      n++;
      f.mod(u, { stat: 'ad', add: 0.035 });
      if (n === 15) f.mod(u, { stat: 'as', add: 0.15 });
    });
  },

  "Quicksilver": (f, u) => {
    f.on(u, 'combatStart', () => f.status(u, 'unstoppable', 18));
    f.every(u, 1, () => f.mod(u, { stat: 'as', add: 0.03 }));
  },

  "Adaptive Helm": (f, u) => {
    f.mod(u, { stat: 'manaMult', add: 0.15 });
    if (isFrontline(u)) { f.mod(u, { stat: 'armor', add: 30 }); f.mod(u, { stat: 'mr', add: 30 }); }
    else { f.mod(u, { stat: 'ad', add: 0.1 }); f.mod(u, { stat: 'ap', add: 10 }); }
  },

  "Red Buff": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack || info.ability) burnWound(f, u, tgt, 5); }),

  "Last Whisper": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack || info.ability) f.status(tgt, 'sunder', 3, { pct: 0.3 }); }),

  "Void Staff": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack || info.ability) f.status(tgt, 'shred', 5, { pct: 0.3 }); }),

  // Random items each round: no fixed effect to simulate. Its components' stats still count.
  "Thief's Gloves": () => {},

  "Hand Of Justice": (f, u) => {
    live(f, u, 'ad', (f, u) => (u.hp > u.maxHp * 0.5 ? 0.36 : 0.18), 0.1);
    live(f, u, 'ap', (f, u) => (u.hp > u.maxHp * 0.5 ? 36 : 18), 0.1);
    live(f, u, 'omni', (f, u) => (u.hp > u.maxHp * 0.5 ? 0.12 : 0.24), 0.1);
  },

  "Blue Buff": (f, u) => f.on(u, 'combatStart', () => f.gainMana(u, 10)),
};
