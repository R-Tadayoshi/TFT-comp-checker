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

const normal = {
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

// ---- Radiant items: the normal item with the numbers from the radiant's text (MetaTFT, config/special-items.json). Flat stats come from the data. ----
const sticky = (f, u, tgt, stat, pct) => f.status(tgt, stat, 999, { pct });
const radiant = {
  "Radiant Deathblade": (f, u) => f.mod(u, { stat: 'ad', mult: 0.30 }),
  "Radiant Edge of Night": (f, u) => f.onHealthBelow(u, 0.4, () => { f.status(u, 'untargetable', 1); for (const s of NEGATIVE) delete u.statuses[s]; f.heal(u, u, u.maxHp - u.hp); }),
  "Radiant Sterak's Gage": (f, u) => f.onHealthBelow(u, 0.6, () => f.shield(u, u, u.maxHp * 0.8, 6, { decay: true })),
  "Radiant Hextech Gunblade": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => {
    const allies = f.allies(u); if (!allies.length) return;
    f.heal(u, allies.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a)), info.amount * 0.4);
  }),
  "Radiant Bloodthirster": (f, u) => f.onHealthBelow(u, 0.5, () => { f.shield(u, u, u.maxHp * 0.5, 5); f.mod(u, { stat: 'omni', add: 0.30 }); }),
  "Radiant Giant Slayer": (f, u) => f.on(u, 'ampVs', (f, u, tgt) => (/Tank/.test(tgt.role || '') ? 0.30 : 0)),
  "Radiant Infinity Edge": (f, u) => f.mod(u, { stat: 'precision', add: 1 }),
  "Radiant Jeweled Gauntlet": (f, u) => f.mod(u, { stat: 'precision', add: 1 }),
  "Radiant Spear of Shojin": (f, u) => f.mod(u, { stat: 'manaPerAttack', add: 10 }),
  "Radiant Bramble Vest": (f, u) => {
    f.addMaxHp(u, u.maxHp * 0.12);
    f.mod(u, { stat: 'attackReduction', add: 0.10 });
    let ready = 0;
    f.on(u, 'damaged', (f, u, src, info) => {
      if (!info.attack || f.time < ready) return;
      ready = f.time + 2;
      for (const e of f.within(u, 1, f.enemies(u))) f.damage(u, e, 200, 'magic', { noAmp: true });
    });
  },
  "Radiant Sunfire Cape": (f, u) => {
    f.addMaxHp(u, u.maxHp * 0.16);
    f.every(u, 2, () => { const e = f.nearest(u, f.within(u, 2, f.enemies(u))); if (e) burnWound(f, u, e, 10); }, { start: 0 });
  },
  "Prismatic Crownguard": (f, u) => { f.mod(u, { stat: 'healAmp', add: 0.5 }); f.on(u, 'combatStart', () => f.shield(u, u, u.maxHp * 0.3, 8)); },
  "Radiant Gargoyle Stoneplate": (f, u) => {
    const n = (f, u) => 20 * f.units.filter((v) => v.alive && v.team !== u.team && v.target === u).length;
    live(f, u, 'armor', n); live(f, u, 'mr', n);
  },
  "Radiant Titan's Resolve": (f, u) => {
    let stacks = 0;
    const add = () => {
      if (stacks >= 25) return;
      stacks++;
      f.mod(u, { stat: 'ad', add: 0.04 }); f.mod(u, { stat: 'ap', add: 4 });
      if (stacks === 25) { f.addMaxHp(u, u.maxHp * 0.30); f.status(u, 'unstoppable', 999); }
    };
    f.on(u, 'attack', add); f.on(u, 'damaged', add);
  },
  "Radiant Steadfast Heart": (f, u) => live(f, u, 'dur', (f, u) => (u.hp > u.maxHp * 0.5 ? 0.30 : 0.10), 0.1),
  "Radiant Protector's Vow": (f, u) => {
    f.on(u, 'combatStart', () => f.gainMana(u, 40));
    f.onHealthBelow(u, 0.4, () => { f.gainMana(u, 30); f.shield(u, u, u.maxHp * 0.5, 5); });
  },
  "Radiant Warmog's Armor": (f, u) => f.addMaxHp(u, u.maxHp * 0.36),
  "Radiant Morellonomicon": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack || info.ability) burnWound(f, u, tgt, 10); }),
  "Radiant Evenshroud": (f, u) => {
    f.mod(u, { stat: 'armor', add: 50, until: 20 }); f.mod(u, { stat: 'mr', add: 50, until: 20 });
    f.every(u, 0.5, () => { for (const e of f.within(u, 3, f.enemies(u))) f.status(e, 'sunder', 1, { pct: 0.3 }); }, { start: 0 });
  },
  "Radiant Nashor's Tooth": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack) f.gainMana(u, info.crit ? 6 : 4); }),
  "Radiant Striker's Flail": (f, u) => {
    const active = [];
    f.on(u, 'dealDamage', (f, u, tgt, info) => {
      if (!info.crit) return;
      const live = active.filter((m) => m.until > f.time);
      if (live.length >= 4) { live.sort((a, b) => a.until - b.until)[0].until = f.time + 5; return; }
      const m = { stat: 'amp', add: 0.10, mult: 0, until: f.time + 5 };
      u.mods.push(m); active.push(m);
    });
  },
  "Radiant Spirit Visage": (f, u) => f.every(u, 0.5, () => f.heal(u, u, (u.maxHp - u.hp) * 0.04 * 0.5)),
  "Radiant Rabadon's Deathcap": (f, u) => f.mod(u, { stat: 'ap', mult: 0.30 }),
  "Radiant Ionic Spark": (f, u) => {
    f.every(u, 0.5, () => { for (const e of f.within(u, 2, f.enemies(u))) f.status(e, 'shred', 1, { pct: 0.3 }); }, { start: 0 });
    f.on(u, 'anyCast', (f, u, caster, mana) => { if (caster.team !== u.team && f.dist(u, caster) <= 2) f.damage(u, caster, 3 * mana, 'magic', { noAmp: true }); });
  },
  "Radiant Guinsoo's Rageblade": (f, u) => f.every(u, 1, () => f.mod(u, { stat: 'as', add: 0.16 })),
  "Radiant Archangel's Staff": (f, u) => f.every(u, 5, () => f.mod(u, { stat: 'ap', add: 40 })),
  "Radiant Dragon's Claw": (f, u) => { f.addMaxHp(u, u.maxHp * 0.28); f.every(u, 2, () => f.heal(u, u, u.maxHp * 0.05)); },
  "Radiant Kraken's Fury": (f, u) => {
    let n = 0;
    f.on(u, 'attack', () => { if (n >= 15) return; n++; f.mod(u, { stat: 'ad', add: 0.07 }); if (n === 15) f.mod(u, { stat: 'as', add: 0.30 }); });
  },
  "Radiant Quicksilver": (f, u) => { f.on(u, 'combatStart', () => f.status(u, 'unstoppable', 45)); f.every(u, 1, () => f.mod(u, { stat: 'as', add: 0.06 })); },
  "Radiant Adaptive Helm": (f, u) => {
    f.mod(u, { stat: 'manaMult', add: 0.30 });
    if (isFrontline(u)) { f.mod(u, { stat: 'armor', add: 80 }); f.mod(u, { stat: 'mr', add: 80 }); }
    else { f.mod(u, { stat: 'ad', add: 0.35 }); f.mod(u, { stat: 'ap', add: 35 }); }
  },
  "Radiant Red Buff": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack || info.ability) burnWound(f, u, tgt, 5); }),
  "Radiant Last Whisper": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if ((info.attack || info.ability) && !tgt.__sunder) { tgt.__sunder = true; sticky(f, u, tgt, 'sunder', 0.30); } }),
  "Radiant Void Staff": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if ((info.attack || info.ability) && !tgt.__shred) { tgt.__shred = true; sticky(f, u, tgt, 'shred', 0.30); } }),
  "Radiant Thief's Gloves": () => {},
  "Radiant Hand Of Justice": (f, u) => {
    live(f, u, 'ad', (f, u) => (u.hp > u.maxHp * 0.5 ? 0.70 : 0.35), 0.1);
    live(f, u, 'ap', (f, u) => (u.hp > u.maxHp * 0.5 ? 70 : 35), 0.1);
    live(f, u, 'omni', (f, u) => (u.hp > u.maxHp * 0.5 ? 0.25 : 0.50), 0.1);
  },
  "Radiant Blue Buff": (f, u) => f.on(u, 'combatStart', () => f.gainMana(u, 20)),
};

// ---- Artifacts. Only effects the text gives in numbers are modelled; stage-based numbers are GUESSES (listed in sim/ASSUMPTIONS.md). The rest are stats only. ----
const ownAd = (f, u) => f.stat(u, 'ad');
const artifact = {
  "Blighting Jewel": (f, u) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.type === 'magic') f.mod(tgt, { stat: 'mr', add: -3 }); }),
  "Titanic Hydra": (f, u) => f.on(u, 'attack', (f, u, tgt) => {
    const amt = u.maxHp * 0.02 + 0.04 * ownAd(f, u);
    for (const e of [tgt, ...f.within(tgt, 1, f.enemies(u)).filter((x) => x !== tgt)]) f.damage(u, e, amt, 'physical', { noAmp: false });
  }),
  "Gold Collector": (f, u) => f.on(u, 'dealDamage', (f, u, tgt) => { if (tgt.alive && tgt.hp < tgt.maxHp * 0.12) f.damage(u, tgt, tgt.hp + 1, 'true', { noAmp: true }); }),
  "Gambler's Blade": (f, u) => f.mod(u, { stat: 'as', add: 0.20 }), // 1% per gold in the bank (max 30). GUESS: 20 gold
  "Lich Bane": (f, u) => {
    let armed = false;
    f.on(u, 'cast', () => { armed = true; });
    f.on(u, 'attack', (f, u, tgt) => { if (armed) { armed = false; f.damage(u, tgt, 150 * (1 + f.stat(u, 'ap') / 100), 'magic', { noAmp: false }); } }); // stage-based. GUESS: 150
  },
  "Statikk Shiv": (f, u) => {
    let n = 0;
    f.on(u, 'attack', () => { if (++n % 3) return; for (const e of f.enemies(u).sort((a, b) => f.dist(u, a) - f.dist(u, b)).slice(0, 6)) f.damage(u, e, 15 + 0.35 * f.stat(u, 'ap'), 'magic', { noAmp: false }); });
  },
  "Hellfire Hatchet": (f, u) => {
    f.on(u, 'attack', (f, u, tgt) => f.damage(u, tgt, u.maxHp * 0.03, 'physical', { noAmp: false }));
    live(f, u, 'as', (f, u) => 1.5 * (1 - u.hp / u.maxHp), 0.25);
  },
  "Wit's End": (f, u) => f.on(u, 'attack', (f, u, tgt) => { const d = f.damage(u, tgt, 60, 'magic', { noAmp: false }); f.heal(u, u, 0.25 * (d || 60)); }), // stage-based. GUESS: 60
  "Lightshield Crest": (f, u) => f.every(u, 3, () => {
    const al = f.allies(u); if (!al.length) return;
    const low = al.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a));
    f.shield(u, low, 0.7 * (f.stat(u, 'armor') + f.stat(u, 'mr')), 5);
  }),
  "Dawncore": (f, u) => f.on(u, 'combatStart', () => f.gainMana(u, 10)), // abilities cost 10 less: about 10 mana earlier
  "Zhonya's Paradox": (f, u) => f.onHealthBelow(u, 0.4, () => { f.status(u, 'untargetable', 3); f.status(u, 'unstoppable', 3); }),
  "Mogul's Mail": (f, u) => {
    let n = 0;
    f.on(u, 'damaged', () => { if (n >= 35) return; n++; f.mod(u, { stat: 'armor', add: 1 }); f.mod(u, { stat: 'mr', add: 1 }); f.addMaxHp(u, 3); });
  },
  "Flickerblades": (f, u) => {
    let n = 0;
    f.on(u, 'attack', () => { f.mod(u, { stat: 'as', add: 0.04 }); if (++n % 3 === 0) { f.mod(u, { stat: 'ad', add: 0.02 }); f.mod(u, { stat: 'ap', add: 2 }); } });
  },
  "Manazane": (f, u) => {
    let done = false;
    f.on(u, 'cast', () => { if (done) return; done = true; for (let i = 1; i <= 5; i++) f.after(i, () => f.gainMana(u, 22), u); });
  },
  "Talisman of Ascension": (f, u) => f.after(22, () => { f.addMaxHp(u, u.maxHp); f.mod(u, { stat: 'amp', add: 1.2 }); }, u),
  "Hullcrusher": (f, u) => f.on(u, 'combatStart', () => {
    if (f.within(u, 1, f.allies(u, false)).length) return;
    f.addMaxHp(u, 500); f.mod(u, { stat: 'ad', add: 0.15 }); f.mod(u, { stat: 'ap', add: 15 });
  }),
  "Silvermere Dawn": (f, u) => f.on(u, 'attack', (f, u, tgt) => f.status(tgt, 'stun', 0.8)), // the Attack Speed lock at 0.5 is not modelled
  "The Indomitable": (f, u) => { f.addMaxHp(u, u.maxHp * 0.15); f.status(u, 'unstoppable', 999); }, // slow movement and the pull are not modelled
  "Death's Defiance": (f, u) => f.mod(u, { stat: 'dur', add: 0.25 }), // half of all damage is spread over 4 s. GUESS: about 25% less damage in a fight
  "Seeker's Armguard": (f, u) => f.on(u, 'kill', () => { f.mod(u, { stat: 'armor', add: 20 }); f.mod(u, { stat: 'mr', add: 20 }); f.mod(u, { stat: 'ap', add: 20 }); }),
  "Cappa Juice": (f, u) => f.on(u, 'kill', () => { f.mod(u, { stat: 'ad', add: 0.01 }); f.mod(u, { stat: 'ap', add: 1 }); }),
  "Rapid Firecannon": (f, u) => { f.mod(u, { stat: 'range', add: 1 }); f.on(u, 'kill', () => f.mod(u, { stat: 'range', add: 1 })); },
  "Fishbones": (f, u) => f.mod(u, { stat: 'range', add: 2 }), // random targets are not modelled
  "Infinity Force": () => {}, // stats only
  "Mittens": () => {},
};
export const items = { ...normal, ...radiant, ...artifact };
