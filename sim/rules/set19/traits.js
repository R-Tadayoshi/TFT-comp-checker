// Set 19 trait effects. Text from METAsrc 19.1. Values shown as ◆ in the source (hidden numbers) are GUESSES,
// listed in sim/ASSUMPTIONS.md. Traits not in this file are not simulated yet.

import { place, neighbours, distance } from '../../core/grid.js';
import { activeTraits, applyTraitsWith } from '../../core/traits.js';
export { activeTraits };

// The strongest copy of a unit on its team: most stars, then most items.
const strongest = (f, u) => f.units.filter((x) => x.team === u.team && x.name === u.name && !x.summon).sort((a, b) => (b.star - a.star) || ((b.itemCount || 0) - (a.itemCount || 0)) || a.id - b.id)[0] === u;
const has = (data, name, trait) => ((data.champions.find((x) => x.name === name) || {}).traits || []).includes(trait);
const pick = (lvl, list) => list[Math.min(list.length, lvl) - 1];

// Each entry: (f, u, level, ctx) => void, run for every unit of the team when the trait is active.
const JAZZ_SKIPS = new Set(['8-Bit', 'Beat Master', 'Boy Band', 'Composer', 'Country', 'Disco', 'Emo', 'Freestyle', 'Goth', 'Hype Man', 'Indie', 'Mariachi', 'Melodic Heart', 'One Monster Band', 'Producer', 'Record Mogul', 'Synthwave', 'Tango', 'Windblessed']);
export const traits = {
  Arcanist(f, u, lvl, { data }) {
    const team = pick(lvl, [0.12, 0.18, 0.30]), own = pick(lvl, [0.25, 0.50, 0.75]);
    f.mod(u, { stat: 'ap', mult: has(data, u.name, 'Arcanist') ? own : team });
  },
  Frontman(f, u, lvl, { data }) {
    // wiki TFT:Frontman: the team gains 100 Health; Frontmen gain more (15 / 22 / 35% Health), raised to 25 / 40 / 60% after their first cast
    const team = pick(lvl, [0.15, 0.22, 0.35]), own = pick(lvl, [0.25, 0.40, 0.60]);
    f.addMaxHp(u, 100);
    if (!has(data, u.name, 'Frontman')) return;
    const base = u.maxHp;
    f.addMaxHp(u, base * team);
    let raised = false;
    f.on(u, 'cast', () => { if (!raised) { raised = true; f.addMaxHp(u, base * (own - team)); } });
  },
  Juggernaut(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Juggernaut')) return;
    const lo = pick(lvl, [0.18, 0.28, 0.35]), hi = pick(lvl, [0.25, 0.35, 0.48]);
    const m = { stat: 'dur', add: lo, mult: 0, until: Infinity };
    u.mods.push(m);
    f.every(u, 0.1, () => { m.add = lo + (hi - lo) * (1 - u.hp / u.maxHp); });
  },
  Jazz(f, u, lvl, { active }) {
    // wiki TFT:Jazz: every active trait counts except the unique ones below (Jazz itself counts)
    const n = [...active.keys()].filter((k) => !JAZZ_SKIPS.has(k)).length;
    f.addMaxHp(u, u.maxHp * pick(lvl, [0.015, 0.025, 0.03]) * n);
    f.mod(u, { stat: 'amp', add: pick(lvl, [0.01, 0.015, 0.02]) * n });
  },
  Swiftstriker(f, u, lvl, { data }) {
    // wiki TFT:Swiftstriker: the team gains 10% Attack Speed; Swiftstrikers gain more every 2 s, up to 5 times
    const per = pick(lvl, [0.05, 0.08, 0.15, 0.22]);
    f.mod(u, { stat: 'as', add: 0.10 });
    if (!has(data, u.name, 'Swiftstriker')) return;
    let n = 0;
    f.every(u, 2, () => { if (n < 5) { n++; f.mod(u, { stat: 'as', add: per }); } });
  },
  'R&B'(f, u, lvl) {
    f.mod(u, { stat: 'abilityReduction', add: 0.06 }); // soul link (level 2, Mel + Rell) not simulated
  },
  Pentakill(f, u, lvl, { data }) {
    // Mobalytics: 15% / 30% / 35% AD and AP; the first 2 / 3 / 4 enemies below 10% Health are executed. Ghouls and Iron Maiden are not simulated.
    if (has(data, u.name, 'Pentakill')) { const v = pick(lvl, [0.15, 0.30, 0.35]); f.mod(u, { stat: 'ad', add: v }); f.mod(u, { stat: 'ap', add: v * 100 }); }
    f.on(u, 'dealDamage', (f, u, tgt) => {
      const st = (f.pentakill ||= {});
      st[u.team] ??= pick(lvl, [2, 3, 4]);
      if (st[u.team] > 0 && tgt.alive && tgt.hp > 0 && tgt.hp < tgt.maxHp * 0.1) { st[u.team]--; f.kill(tgt, u); }
    });
  },

  // ---- added with the full-roster pass; ◆ (hidden) numbers are GUESSES, see sim/ASSUMPTIONS.md ----
  Bodyguard(f, u, lvl, { data }) {
    const v = has(data, u.name, 'Bodyguard') ? pick(lvl, [22, 55, 105]) : 15; // wiki TFT:Bodyguard: the team gets 15 Armor and Magic Resist, Bodyguards gain more (22 / 55 / 105)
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
    // wiki TFT:Hitmaker: Hitmakers gain 12% AD; the Hitmakers with the most items become Big Shots (1 at 2 Hitmakers: +20%, 2 at 4: +40%)
    f.mod(u, { stat: 'ad', add: 0.12 });
    const hm = f.units.filter((x) => x.team === u.team && !x.summon && has(data, x.name, 'Hitmaker')).sort((a, b) => (b.itemCount || 0) - (a.itemCount || 0) || a.id - b.id);
    if (hm.slice(0, pick(lvl, [1, 2])).includes(u)) f.mod(u, { stat: 'ad', add: pick(lvl, [0.20, 0.40]) });
  },
  'K/DA'(f, u, lvl, { data, active }) {
    if (!has(data, u.name, 'K/DA')) return;
    const stars = active.get('K/DA').stars || 0;
    const boost = stars >= 10 ? 1.25 : 1;
    if (stars >= 3) u.maxMana = Math.round(u.maxMana * (1 - 0.08 * boost)); // wiki TFT:K/DA: 8% (the launch snapshot said 10%)
    const pulse = () => {
      if (stars >= 5) f.shield(u, u, u.maxHp * 0.12 * boost, 8);
      if (stars >= 7) f.mod(u, { stat: 'as', add: 0.45 * boost * 0.5, until: f.time + 8 });
      if (stars >= 13 && u === f.allies(u).find((x) => has(data, x.name, 'K/DA'))) for (const e of f.enemies(u)) f.status(e, 'stun', 0.8);
      if (stars >= 15 && u === f.allies(u).find((x) => has(data, x.name, 'K/DA'))) for (const e of f.enemies(u)) for (let s = 1; s <= 8; s++) f.after(s, () => f.damage(u, e, e.maxHp * 0.1 / 8, 'magic', { noAmp: true }));
    };
    f.on(u, 'combatStart', pulse);
    f.after(8, pulse, u); // wiki TFT:K/DA: at combat start and after 8 seconds
  },
  Manager(f, u, lvl, { data }) {
    if (!u.spotlight) return; // the ally on the spotlight hex: the one with the most items (GUESS)
    const give = () => { f.mod(u, { stat: 'ad', add: 0.06 }); f.mod(u, { stat: 'ap', add: 6 }); if (lvl >= 2) f.gainMana(u, 8); };
    f.on(u, 'combatStart', give); f.every(u, 5, give); // wiki TFT:Manager: at combat start and every 5 seconds
  },
  'Ionic Spark'(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Ionic Spark')) return;
    f.addMaxHp(u, pick(lvl, [100, 225, 400, 400]));
    f.every(u, 4, () => { f.heal(u, u, u.maxHp * 0.02); f.mod(u, { stat: 'as', add: 0.07 }); }); // wiki TFT:Ionic Spark: gifts every 4 s, letters restore 2% Health and grant 7% Attack Speed
    if (lvl >= 2) { if (u.base.ad >= 40) f.mod(u, { stat: 'ad', add: 0.25 }); else f.mod(u, { stat: 'ap', add: 25 }); } // 5+: personalized gifts, 25% AD or AP (GUESS: once, not every 4 s)
  },
  Slayer(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Slayer')) return;
    const as = pick(lvl, [0.2, 0.35, 0.55]), om = pick(lvl, [0.08, 0.10, 0.12]);
    const a = { stat: 'as', add: as, mult: 0, until: Infinity }, o = { stat: 'omni', add: om, mult: 0, until: Infinity };
    u.mods.push(a, o);
    f.every(u, 0.25, () => { const k = 1 + (1 - u.hp / u.maxHp); a.add = as * k; o.add = om * k; }); // GUESS: up to double at 0 Health
  },
  Mariachi(f, u) { u.mariachi = true; },
  Disco(f, u) {
    f.every(u, 1, () => f.heal(u, u, u.maxHp * 0.008));
    let casts = 0, fever = false; // Disco Fever after 6 casts: +125% Attack Speed (Mobalytics)
    f.on(u, 'cast', () => { if (++casts >= 6 && !fever) { fever = true; f.mod(u, { stat: 'as', add: 1.25 }); } });
  },
  Prodigy(f, u, lvl, { data }) {
    // wiki TFT:Prodigy (Set 19): the team gains 1 Mana Regen, Prodigies gain 2 / 3 / 5 / 6; at 5 the lowest Health ally heals for 10% of the damage Prodigies' abilities deal
    const mine = has(data, u.name, 'Prodigy');
    f.mod(u, { stat: 'manaRegen', add: mine ? pick(lvl, [2, 3, 5, 6]) : 1 });
    if (mine && lvl >= 4) f.on(u, 'dealDamage', (f, u, tgt, info) => {
      if (!info.ability) return;
      const al = f.allies(u); if (al.length) f.heal(u, al.reduce((x, y) => (y.hp / y.maxHp < x.hp / x.maxHp ? y : x)), info.amount * 0.1);
    });
  },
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
  // ---- field objects and the last set-specific traits. Hidden numbers are GUESSES, see sim/ASSUMPTIONS.md ----
  'Beach Pop'(f, u, lvl, { data, props }) {
    // Mobalytics: allies touching an instrument regenerate 2% Health every 3 s; touching Beach Pop champions also gain
    // 25% (5 units: 45%) Attack Speed and 5 (8) Mana every 3 s. At 7: every 10 s Beach Pop champions heal 20% Health and gain 30 Mana.
    const touching = (props || []).some((p) => p.kind === 'instrument' && distance(u, place(u.team, p.row, p.col)) === 1);
    const bp = has(data, u.name, 'Beach Pop');
    if (touching) {
      f.every(u, 3, () => { f.heal(u, u, u.maxHp * 0.02); if (bp) f.gainMana(u, pick(lvl, [5, 8, 8])); });
      if (bp) f.mod(u, { stat: 'as', add: pick(lvl, [0.25, 0.45, 0.45]) });
    }
    if (bp && lvl >= 3) f.every(u, 10, () => { f.heal(u, u, u.maxHp * 0.20); f.gainMana(u, 30); });
  },
  Rock(f, u, lvl, { data }) {
    if (!has(data, u.name, 'Rock')) return;
    // The Infernal Idol heals for 10% of Rock damage (level 2) and fires bolts that repeat 18% of it (level 4).
    f.on(u, 'dealDamage', (f, u, tgt, info) => {
      const st = (f.rock ||= {});
      st[u.team] = (st[u.team] || 0) + info.amount;
      const idol = (f.idol || {})[u.team];
      if (lvl >= 2 && idol && idol.alive) f.heal(idol, idol, info.amount * 0.1);
    });
  },
  Emo(f, u, lvl) {
    if (u.name !== 'Amumu') return;
    if (f.allies(u, false).some((a) => f.dist(u, a) === 1)) return; // needs no adjacent allies at the start
    const v = [25, 40, 55][Math.min(3, u.star || 1) - 1];
    f.mod(u, { stat: 'armor', add: v }); f.mod(u, { stat: 'mr', add: v });
  },
  Country(f, u) {
    if (u.name !== 'Alistar') return;
    const bonus = u.mods.filter((m) => m.stat === 'hp').reduce((a, m) => a + (m.add || 0), 0);
    if (bonus > 500 && strongest(f, u)) f.mod(u, { stat: 'dur', add: 0.15 });
  },
  Windblessed(f, u) {
    if (u.name !== 'Janna' || !strongest(f, u)) return;
    const secs = [1.25, 1.75, 99][Math.min(3, u.star || 1) - 1];
    f.on(u, 'combatStart', () => { for (const e of f.enemies(u)) if (Math.abs(e.c - u.c) <= 1) f.status(e, 'stun', secs); }); // GUESS: the tornado hits the 3 columns ahead
  },
  'Melodic Heart'(f, u) {
    if (u.name === 'Gwen' && strongest(f, u)) f.status(u, 'untargetable', 12);
    // GUESS: allies within 2 hexes of Gwen's start hex gain 10% Durability for the 12 s
    const gwen = f.units.find((x) => x.team === u.team && x.name === 'Gwen');
    if (gwen && f.dist(u, gwen) <= 2) f.mod(u, { stat: 'dur', add: 0.10, until: f.time + 12 });
  },
  Goth(f, u) {
    if (u.name !== 'Zeri' || !strongest(f, u)) return;
    let done = false;
    f.on(u, 'dealDamage', (f, u, tgt) => { if (done) return; done = true; f.mod(tgt, { stat: 'ad', add: -0.08 }); f.mod(u, { stat: 'ad', add: 0.08 }); });
  },
  // ---- the rest of Set 19. Numbers from Mobalytics (synergies/origins) where it gives them; the rest are labelled GUESS ----
  Heartsteel(f, u, lvl, { data }) {
    // Every Heartsteel champion on the board gives the whole team its own bonus (wiki, Prismatic Tour: Sett +75 Health, Kayn +7% AD, Ezreal +10% Crit,
    // K'Sante +8 Armor/MR, Alune +7 AP, Yone +5% Omnivamp, Aphelios +6% AS). At 7 Heartsteels the Heartsteel champions get an extra 150% of them.
    // Biases (3 and 5 Heartsteels) are not modelled; GUESS: from 3 Heartsteels each Heartsteel champion has its "Heartsteel Upgrade" (MetaTFT unit text).
    const per = { Sett: ['hp', 75], Kayn: ['ad', 0.07], Ezreal: ['crit', 0.10], "K'Sante": ['armor', 8], Alune: ['ap', 7], Yone: ['omni', 0.05], Aphelios: ['as', 0.06] };
    const mine = has(data, u.name, 'Heartsteel');
    const k = mine && lvl >= 4 ? 2.5 : 1;
    for (const m of f.units.filter((x) => x.team === u.team && !x.summon && per[x.name])) {
      const [stat, v] = per[m.name];
      if (stat === 'hp') f.addMaxHp(u, v * k);
      else if (stat === 'armor') { f.mod(u, { stat: 'armor', add: v * k }); f.mod(u, { stat: 'mr', add: v * k }); }
      else f.mod(u, { stat, add: v * k });
    }
    if (!mine || lvl < 2) return;
    const star = (list) => list[Math.min(3, u.star) - 1];
    const extra = (frac, only) => f.on(u, 'dealDamage', (f, u, tgt, info) => { if (only(info)) f.damage(u, tgt, info.amount * frac, info.type === 'true' ? 'true' : info.type, { noAmp: true }); });
    switch (u.name) {
      case "K'Sante": f.mod(u, { stat: 'armor', add: 25 }); f.mod(u, { stat: 'mr', add: 25 }); extra(0.12, (i) => i.attack); break; // +25 Armor/MR and bonus damage on attack (about 50/75/120 per attack, GUESS 12% of an attack)
      case 'Sett': f.every(u, 4, (f, u) => { if (u.alive) f.heal(u, u, u.maxHp * 0.04 * (1 + (1 - u.hp / u.maxHp))); }); break;
      case 'Kayn': f.onHealthBelow(u, 0.7, () => extra(0.35, (i) => i.attack || i.ability)); break;
      case 'Ezreal': extra(0.25, (i) => i.ability); break; // the full ability is a close stand-in for the Detonation part
      case 'Yone': extra(0.2, (i) => i.ability); break; // 2 extra strikes out of 10 (armour ignore not modelled)
      case 'Alune': f.on(u, 'cast', (f, u) => { const t = f.nearest(u); if (t) f.damage(u, t, 5 * star([35, 52, 72]) * (1 + f.stat(u, 'ap') / 100), 'magic', { ability: true }); }); break;
      case 'Aphelios': f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.attack) f.damage(u, tgt, 5 * star([8, 12, 200]), 'physical', { noAmp: false }); }); break; // starts with 5 Chakrams
      default:
    }
  },
  Illbeats(f, u, lvl, { data }) {
    // Decibels: 10 / 16 / 18 for 2 / 3 / 4 Illbeats (wiki Prismatic Tour); at 4 the mix is 50% stronger. Illbeats champions get the whole mix, the rest of the team 50%.
    // Per-Decibel table (HP % max Health, AD % Attack Damage, AP points), max 10 Decibels per stat: wiki TFT:ILLBEATS. Gold chance is ignored.
    // GUESS: the Mixer is set to the team's main damage type first (10), then Health, then the other stat.
    const HP = [0, 1.8, 3.6, 5.2, 6.8, 8.4, 10, 11.6, 13.2, 14.6, 16], AD = [0, 3.5, 7, 10.2, 13.4, 16.2, 19, 21.5, 24, 26, 28], AP = [0, 3.2, 6.4, 9.4, 12.4, 14.9, 17.4, 19.7, 22, 24, 26];
    const db = pick(lvl, [10, 16, 18]);
    const team = f.units.filter((x) => x.team === u.team && !x.summon).map((x) => data.champions.find((c) => c.name === x.name) || {});
    const ad = team.reduce((a, c) => a + (c.adShare || 0), 0), ap = team.reduce((a, c) => a + (c.apShare || 0), 0);
    const first = ad >= ap ? 'ad' : 'ap';
    const alloc = { hp: 0, ad: 0, ap: 0 };
    let left = db;
    for (const k of [first, 'hp', first === 'ad' ? 'ap' : 'ad']) { const n = Math.min(10, left); alloc[k] = n; left -= n; }
    const share = (has(data, u.name, 'Illbeats') ? 1 : 0.5) * (lvl >= 3 ? 1.5 : 1);
    f.addMaxHp(u, u.maxHp * (HP[alloc.hp] / 100) * share);
    f.mod(u, { stat: 'ad', add: (AD[alloc.ad] / 100) * share });
    f.mod(u, { stat: 'ap', add: AP[alloc.ap] * share });
  },
  EDM(f, u, lvl, { data }) {
    // EDM champions (Vi, Jax) get the upgrade written in their ability text (MetaTFT): Vi slams 6 instead of 5 times and heals 15% of that ability's damage; Jax fires beams at the 2 nearest enemies.
    if (!has(data, u.name, 'EDM')) return;
    if (u.name === 'Vi') {
      f.on(u, 'dealDamage', (f, u, tgt, info) => { if (info.ability) { f.damage(u, tgt, info.amount * 0.2, 'physical', { noAmp: true }); f.heal(u, u, info.amount * 0.15); } });
    } else if (u.name === 'Jax') {
      f.on(u, 'cast', (f, u) => { const es = f.enemies(u).sort((a, b) => f.dist(u, a) - f.dist(u, b)).slice(0, 2); const v = [50, 75, 115][Math.min(3, u.star) - 1]; es.forEach((e, i) => f.damage(u, e, v * (1 + f.stat(u, 'ap') / 100), 'magic', { ability: true })); });
    } else f.mod(u, { stat: 'amp', add: 0.1 }); // other EDM champions in a later set: GUESS +10% damage
  },
  Synthwave(f, u) {
    if (u.name !== 'Garen') return;
    f.onHealthBelow(u, 0.35, (f, u) => f.shield(u, u, (u.received || 0) * 0.5, 6)); // at 35% Health: 50% of healing and shielding received
  },
  Producer(f, u) {
    if (u.name !== 'Sona') return;
    // converts bonus Attack Damage and Attack Speed into Ability Power (rate not published. GUESS: 1% of either = 1 AP)
    let ap = 0;
    for (const m of u.mods) if ((m.stat === 'ad' || m.stat === 'as') && m.until === Infinity && m.add > 0) { ap += m.add * 100; m.add = 0; }
    if (ap) f.mod(u, { stat: 'ap', add: ap });
  },
  'True Damage'(f, u, lvl, { data }) {
    if (!has(data, u.name, 'True Damage')) return;
    const pct = pick(lvl, [0.18, 0.30]); // A-Side: bonus true damage (Mobalytics). B-Side has no combat effect.
    f.on(u, 'dealDamage', (f, u, tgt, info) => { if ((info.attack || info.ability) && info.type !== 'true') f.damage(u, tgt, info.amount * pct, 'true', { noAmp: true }); });
  },
  'One Monster Band'(f, u) {
    if (u.name !== 'Baron Nashor') return;
    let done = false;
    f.on(u, 'cast', () => { if (done) return; done = true; for (const e of f.enemies(u)) { f.mod(e, { stat: 'ad', add: -0.05 }); f.mod(e, { stat: 'ap', add: -5 }); f.mod(e, { stat: 'as', add: -0.05 }); f.mod(e, { stat: 'crit', add: -0.05 }); f.mod(u, { stat: 'ad', add: 0.05 }); f.mod(u, { stat: 'ap', add: 5 }); f.mod(u, { stat: 'as', add: 0.05 }); f.mod(u, { stat: 'crit', add: 0.05 }); } });
  },
  'Record Mogul'(f, u) {
    // the contracted champion (GUESS: the ally with the most items) gains 5% Damage Amp; its kills give Dr. Mundo 25 permanent Health
    const holder = f.units.filter((x) => x.team === u.team && !x.summon && x.name !== 'Dr. Mundo').sort((a, b) => (b.itemCount || 0) - (a.itemCount || 0))[0];
    if (holder !== u) return;
    f.mod(u, { stat: 'amp', add: 0.05 });
    f.on(u, 'kill', () => { const m = f.units.find((x) => x.team === u.team && x.name === 'Dr. Mundo' && x.alive); if (m) f.addMaxHp(m, 25); });
  },
  'Boy Band'() { /* the clones come from the field objects (see propUnits) */ },
  'Hype Man'() { /* Hype rewards are not published; no combat effect modelled */ },
  '8-Bit'() { /* the score prize is outside combat */ },
  Composer() { /* instruments come from the shop, not the board */ },
  Indie() { /* after-combat rewards only */ },
  Freestyle() { /* gold and player Health, outside combat */ },
  Classical(f, u, lvl, { data }) {
    if (has(data, u.name, 'Classical')) f.mod(u, { stat: 'amp', add: pick(lvl, [0.08, 0.20, 0.35]) * 0.75 }); // GUESS: enemies Captivated most of the fight
  },
};

// How many placeable field objects a team's active traits give: instruments (Beach Pop), the Infernal Idol (Rock) and Rakan's clones (Boy Band).
export function propLimits(data, specs) {
  const active = activeTraits(data, specs);
  const out = { instrument: 0, idol: 0, clone: 0 };
  if (active.has('Beach Pop')) out.instrument = active.get('Beach Pop').level >= 2 ? 2 : 1;
  if (active.has('Rock')) out.idol = 1;
  if (active.has('Boy Band') && specs.some((s) => s.name === 'Rakan' && !s.summon)) out.clone = 2;
  return out;
}

// Default places for those objects when the player has not chosen: instruments touch as many Beach Pop units as possible,
// the idol goes in the front, clones beside Rakan. `team` is 0 or 1 (it decides how board hexes map onto the fight grid).
export function defaultProps(data, specs, team = 0) {
  const lim = propLimits(data, specs);
  const taken = new Set(specs.filter((s) => !s.summon).map((s) => `${s.row},${s.col}`));
  const free = () => { const out = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) if (!taken.has(`${r},${c}`)) out.push({ row: r, col: c }); return out; };
  const out = [];
  const put = (kind, spot) => { taken.add(`${spot.row},${spot.col}`); out.push({ kind, row: spot.row, col: spot.col }); };
  const bp = specs.filter((s) => !s.summon && has(data, s.name, 'Beach Pop')).map((s) => place(team, s.row ?? 0, s.col ?? 3));
  for (let i = 0; i < lim.instrument; i++) {
    const best = free().map((h) => ({ h, n: bp.filter((u) => distance(u, place(team, h.row, h.col)) === 1).length })).sort((a, b) => b.n - a.n || a.h.row - b.h.row)[0];
    if (best) put('instrument', best.h);
  }
  if (lim.idol) { const best = free().filter((h) => h.row <= 1).sort((a, b) => Math.abs(a.col - 3) - Math.abs(b.col - 3) || a.row - b.row)[0]; if (best) put('idol', best); }
  if (lim.clone) {
    const rk = specs.find((s) => s.name === 'Rakan' && !s.summon);
    const at = place(team, rk.row ?? 0, rk.col ?? 3);
    for (let i = 0; i < lim.clone; i++) { const best = free().sort((a, b) => distance(at, place(team, a.row, a.col)) - distance(at, place(team, b.row, b.col)))[0]; if (best) put('clone', best); }
  }
  return out;
}

// Extra units from the field objects: the Infernal Idol and Rakan's clones (50% Health, 30% damage, same items).
function propUnits(data, specs, props, active) {
  const out = [];
  const rock = active.get('Rock');
  const idol = props.find((p) => p.kind === 'idol');
  if (rock && idol) {
    const stars = specs.filter((s) => !s.summon && has(data, s.name, 'Rock')).reduce((a, s) => a + (s.star || 1), 0);
    out.push({
      name: 'Infernal Idol', star: 1, summon: true, row: idol.row, col: idol.col, role: 'summon', itemCount: 0, mods: [],
      base: { hp: 300 + 200 * stars, ad: 0, as: 0.01, armor: 40, mr: 40, crit: 0, critMult: 1.4, mana: 0, startMana: 0, range: 1 }, // GUESS: Health grows with Rock star levels
      install: [(f, u) => {
        (f.idol ||= {})[u.team] = u;
        if (rock.level >= 4) f.every(u, 3, () => {
          const share = ((f.rock || {})[u.team] || 0) * 0.18;
          f.rock = { ...(f.rock || {}), [u.team]: 0 };
          const near = f.enemies(u).sort((a, b) => f.dist(u, a) - f.dist(u, b)).slice(0, 2);
          for (const e of near) f.damage(u, e, share / Math.max(1, near.length) * 2, 'magic', { noAmp: true });
        });
      }],
    });
  }
  const rakan = specs.find((s) => s.name === 'Rakan' && !s.summon);
  if (active.has('Boy Band') && rakan) {
    for (const p of props.filter((x) => x.kind === 'clone')) {
      out.push({ ...rakan, name: 'Rakan clone', summon: true, row: p.row, col: p.col, r: undefined, c: undefined,
        base: { ...rakan.base, hp: rakan.base.hp * 0.5 }, mods: [...rakan.mods, { stat: 'amp', add: -0.7, mult: 0, until: Infinity }], install: rakan._itemInstall || [] });
    }
  }
  return out;
}


// Set 19 specifics run before the traits are installed: K/DA star count and the Manager's spotlight unit.
function prepare(data, specs, active) {
  if (active.has('K/DA')) {
    const kda = specs.filter((s) => has(data, s.name, 'K/DA'));
    const stars = kda.reduce((a, s) => a + (s.star || 1), 0);
    active.get('K/DA').stars = stars;
    // GIRLS (21 star levels): K/DA members ascend to 4-star. GUESS: the 3-star ones (wiki and snapshot do not say which)
    if (stars >= 21) for (const s of kda) if (s.star === 3) { s.star = 4; s.base = { ...s.base, hp: s.base.hp * 1.8, ad: s.base.ad * 1.5 }; }
    for (const s of kda) s.tags = [...(s.tags || []), 'K/DA'];
  }
  const carry = specs.filter((s) => !s.summon).sort((a, b) => (b.itemCount || 0) - (a.itemCount || 0))[0];
  if (carry && active.has('Manager')) carry.spotlight = true;
}

// Install the active traits on a team's specs. ctx.level: the player's level (Gu Feng, default 8). ctx.team: 0 or 1. ctx.props: placed field objects.
export const applyTraits = (data, specs, ctx = {}) => applyTraitsWith({ traits, prepare, defaultProps, propUnits }, data, specs, ctx);
