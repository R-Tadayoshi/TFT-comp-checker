// Set-agnostic TFT fight engine. No DOM, no set data: units, items and abilities come in as plain objects
// with hooks (see unit.js for the shape). Every rule that is a guess about the game lives in RULES and is
// listed in sim/ASSUMPTIONS.md.

import { distance, nextStep, place } from './grid.js';
import { rng } from './rng.js';

export const RULES = {
  dt: 0.05,                 // seconds per step
  timeLimit: 30,            // a fight that lasts longer ends as a draw (judged by remaining Health)
  moveSecondsPerHex: 0.45,
  manaPerAttack: 10,
  manaFromDamagePre: 0.01,  // mana gained when hit: 1% of damage before mitigation...
  manaFromDamagePost: 0.015, // ...plus 1.5% after mitigation (calibrated on real lobbies; 3% fit worse)
  manaFromDamageCap: 42.5,  // ...capped per hit
  castSeconds: 0.5,         // default mana lock / cast time
  asCap: 5,
  durabilityCap: 0.9,
};

const FRACTION_OF_BASE = new Set(['ad', 'as']); // "+10% AD" means 10% of the unit's own base AD

export class Fight {
  constructor(teams, { seed = 1, rules = {} } = {}) {
    this.rules = { ...RULES, ...rules };
    this.random = rng(seed);
    this.time = 0;
    this.units = [];
    this.timers = [];
    this.log = [];
    teams.forEach((list, team) => list.forEach((spec) => this.add(spec, team)));
  }

  // ---------- setup ----------
  add(spec, team) {
    const pos = spec.r != null ? { r: spec.r, c: spec.c } : place(team, spec.row ?? 0, spec.col ?? 3);
    const b = spec.base;
    const u = {
      id: this.units.length, name: spec.name, team, star: spec.star || 1, r: pos.r, c: pos.c,
      base: { ...b }, mods: [], statuses: {}, shields: [], hooks: {}, stacks: {}, tags: new Set(spec.tags || []),
      hp: 0, maxHp: 0, mana: b.startMana || 0, maxMana: b.mana || 0, alive: true,
      target: null, nextAttack: 0, moveUntil: 0, castUntil: 0, manaLockUntil: 0,
      ability: spec.ability || null, dealt: { physical: 0, magic: 0, true: 0 }, bySource: { attack: 0, ability: 0, other: 0 }, taken: 0, healed: 0,
      casts: 0, attacks: 0, summon: !!spec.summon, role: spec.role || '', tier: spec.tier || null, itemCount: spec.itemCount || 0, spotlight: !!spec.spotlight,
    };
    u.maxHp = b.hp;
    this.units.push(u);
    for (const m of spec.mods || []) this.mod(u, m);
    u.maxHp = this.stat(u, 'hp');
    u.hp = u.maxHp;
    for (const install of spec.install || []) install(this, u);
    if (u.ability && u.ability.install) u.ability.install(this, u);
    return u;
  }

  // Adds a unit during the fight (summons). The new unit acts from the next step.
  summon(spec, team) {
    const u = this.add({ ...spec, summon: true }, team);
    this.emit(u, 'combatStart');
    return u;
  }

  // ---------- stats ----------
  // A mod is { stat, add?, mult?, until? }. add on ad/as is a fraction of base, otherwise flat; mult multiplies the total.
  mod(u, m) { u.mods.push({ add: 0, mult: 0, until: Infinity, ...m }); }

  stat(u, k) {
    let add = 0, mult = 1;
    for (const m of u.mods) if (m.stat === k && m.until > this.time) { add += m.add; mult *= 1 + m.mult; }
    const b = u.base[k] || 0;
    let v;
    if (FRACTION_OF_BASE.has(k)) v = b * (1 + add) * mult;
    else if (k === 'ap') v = (100 + add) * mult;
    else v = (b + add) * mult;
    if (k === 'as') v = Math.min(this.rules.asCap, v * (1 - this.statusPct(u, 'slow')));
    if (k === 'crit') v = Math.min(1, v);
    if (k === 'dur') v = Math.min(this.rules.durabilityCap, v);
    return v;
  }

  // Raises max Health (and current Health by the same amount), e.g. "+15% max Health at full stacks".
  addMaxHp(u, amount) { u.maxHp += amount; u.hp += amount; }

  // ---------- statuses ----------
  // status(u, 'stun', 1.5), status(u, 'burn', 10, { pct: 0.01, source }), status(u, 'sunder', 3, { pct: 0.3 })
  status(u, name, seconds, data = {}) {
    if (!u.alive) return;
    if (name === 'stun' && this.has(u, 'unstoppable')) return;
    const cur = u.statuses[name];
    const until = this.time + seconds;
    // Same status from several sources does not stack: the strongest/longest one is kept.
    if (!cur || cur.until < until || (data.pct || 0) > (cur.pct || 0)) u.statuses[name] = { ...cur, ...data, until: Math.max(until, cur ? cur.until : 0) };
  }
  has(u, name) { const s = u.statuses[name]; return !!s && s.until > this.time; }
  statusPct(u, name) { return this.has(u, name) ? u.statuses[name].pct || 0 : 0; }

  // ---------- hooks ----------
  on(u, event, fn) { (u.hooks[event] ||= []).push(fn); }
  emit(u, event, ...args) { for (const fn of u.hooks[event] || []) fn(this, u, ...args); }
  every(u, seconds, fn, { start = seconds } = {}) { this.timers.push({ u, at: this.time + start, period: seconds, fn }); }
  after(seconds, fn, u = null) { this.timers.push({ u, at: this.time + seconds, period: 0, fn }); }
  // Fires once the first time Health drops to `frac` of max Health or below.
  onHealthBelow(u, frac, fn) { (u.thresholds ||= []).push({ frac, fn, done: false }); }

  // ---------- queries ----------
  enemies(u) { return this.units.filter((v) => v.alive && v.team !== u.team && !this.has(v, 'untargetable')); }
  allies(u, withSelf = true) { return this.units.filter((v) => v.alive && v.team === u.team && (withSelf || v !== u)); }
  within(center, radius, list) { return list.filter((v) => distance(center, v) <= radius); }
  dist(a, b) { return distance(a, b); }
  nearest(u, list = this.enemies(u)) {
    let best = null, bd = Infinity;
    for (const v of list) {
      const d = distance(u, v) + this.random() * 0.01; // random tie-break
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  range(u) { return this.stat(u, 'range') + (this.has(u, 'infiniteRange') ? 99 : 0); }

  // ---------- damage and healing ----------
  // opts: { attack, ability, canCrit, noAmp }
  damage(src, tgt, amount, type, opts = {}) {
    if (!tgt.alive || amount <= 0) return 0;
    if (opts.attack && this.random() < this.stat(tgt, 'dodge')) return 0;
    let dmg = amount;
    const canCrit = opts.attack || (opts.ability && (opts.canCrit || this.stat(src, 'precision') > 0));
    let crit = false;
    if (canCrit && type !== 'true' && this.random() < this.stat(src, 'crit')) {
      crit = true;
      dmg *= this.stat(src, 'critMult') + Math.max(0, this.stat(src, 'precision') - 1) * 0.1;
    }
    if (!opts.noAmp) {
      let extra = opts.amp || 0;
      for (const fn of src.hooks.ampVs || []) extra += fn(this, src, tgt) || 0; // e.g. Giant Slayer vs Tanks
      dmg *= 1 + this.stat(src, 'amp') + extra;
    }
    dmg *= (1 - this.statusPct(src, 'weaken')) * (1 + this.statusPct(tgt, 'vulnerable'));
    const pre = dmg;
    if (type === 'physical') dmg *= 100 / (100 + Math.max(0, this.stat(tgt, 'armor') * (1 - this.statusPct(tgt, 'sunder')) * (1 - (opts.armorPen || 0))));
    if (type === 'magic') dmg *= 100 / (100 + Math.max(0, this.stat(tgt, 'mr') * (1 - this.statusPct(tgt, 'shred')) * (1 - (opts.mrPen || 0))));
    if (type !== 'true') dmg *= 1 - this.stat(tgt, 'dur');
    if (opts.attack) dmg *= 1 - this.stat(tgt, 'attackReduction');
    if (opts.ability) dmg *= 1 - this.stat(tgt, 'abilityReduction');
    const flat = this.stat(tgt, 'flatReduction');
    if (flat > 0 && type !== 'true') dmg = Math.max(0, dmg - flat);

    let rest = dmg;
    for (const s of tgt.shields) {
      if (s.until <= this.time || s.amount <= 0) continue;
      const take = Math.min(s.amount, rest);
      s.amount -= take; rest -= take;
      if (rest <= 0) break;
    }
    tgt.hp -= rest;
    tgt.taken += dmg;
    src.dealt[type] += dmg;
    src.bySource[opts.attack ? 'attack' : opts.ability ? 'ability' : 'other'] += dmg;

    if (tgt.manaLockUntil <= this.time && tgt.maxMana > 0) {
      this.gainMana(tgt, Math.min(this.rules.manaFromDamageCap, pre * this.rules.manaFromDamagePre + dmg * this.rules.manaFromDamagePost));
    }
    const omni = this.stat(src, 'omni');
    if (omni > 0 && src.alive) this.heal(src, src, dmg * omni);

    const info = { amount: dmg, type, crit, attack: !!opts.attack, ability: !!opts.ability };
    this.emit(src, 'dealDamage', tgt, info);
    this.emit(tgt, 'damaged', src, info);
    this.checkThresholds(tgt);
    if (tgt.hp <= 0.0001) this.kill(tgt, src);
    return dmg;
  }

  heal(src, tgt, amount) {
    if (!tgt.alive || amount <= 0) return 0;
    let h = amount * (1 + this.stat(tgt, 'healAmp'));
    if (this.has(tgt, 'wound')) h *= 1 - (tgt.statuses.wound.pct || 0.33);
    const real = Math.min(h, tgt.maxHp - tgt.hp);
    tgt.hp += real;
    src.healed += real;
    tgt.received = (tgt.received || 0) + real; // healing taken (Synthwave)
    return real;
  }

  // decay: the shield loses its value evenly over its duration (e.g. Sterak's Gage).
  shield(src, tgt, amount, seconds, { decay = false } = {}) {
    if (!tgt.alive) return;
    const a = amount * (1 + this.stat(tgt, 'healAmp'));
    tgt.shields.push({ amount: a, until: this.time + seconds, decay: decay ? a / seconds : 0 });
    tgt.received = (tgt.received || 0) + a; // shielding taken (Synthwave)
  }

  gainMana(u, amount) {
    if (!u.alive || u.maxMana <= 0 || u.manaLockUntil > this.time) return;
    u.mana = Math.min(u.maxMana, u.mana + amount * (1 + this.stat(u, 'manaMult')));
  }

  checkThresholds(u) {
    if (!u.thresholds || !u.alive) return;
    for (const t of u.thresholds) if (!t.done && u.hp <= t.frac * u.maxHp && u.hp > 0) { t.done = true; t.fn(this, u); }
  }

  kill(u, by) {
    if (!u.alive) return;
    if (u.hooks.preventDeath && u.hooks.preventDeath.some((fn) => fn(this, u, by))) { u.hp = Math.max(u.hp, 1); return; }
    u.alive = false;
    u.hp = 0;
    u.diedAt = this.time;
    this.emit(by, 'kill', u);
    for (const v of this.units) if (v.target === u) v.target = null;
  }

  // ---------- one unit's turn ----------
  act(u) {
    const t = this.time;
    if (this.has(u, 'stun') || u.castUntil > t || u.moveUntil > t) return;

    if (u.target && (!u.target.alive || this.has(u.target, 'untargetable'))) u.target = null;
    if (!u.target) u.target = this.nearest(u);
    const tgt = u.target;
    if (!tgt) return;

    // Cast when mana is full (units with no mana bar never cast).
    if (u.maxMana > 0 && u.mana >= u.maxMana && u.ability && u.ability.cast && distance(u, tgt) <= this.range(u)) {
      u.mana = 0;
      u.casts++;
      const lock = u.ability.lock ?? this.rules.castSeconds;
      u.manaLockUntil = t + lock;
      u.castUntil = t + (u.ability.castTime ?? this.rules.castSeconds);
      u.ability.cast(this, u, tgt);
      this.emit(u, 'cast', tgt);
      for (const v of this.units) if (v.alive && v !== u) this.emit(v, 'anyCast', u, u.maxMana); // e.g. Ionic Spark
      return;
    }

    if (distance(u, tgt) <= this.range(u)) {
      if (t >= u.nextAttack) this.attack(u, tgt);
      return;
    }

    // Move one hex towards the closest hex in range of the target (the hex is taken immediately).
    const step = nextStep(u, tgt, this.range(u), (r, c) => this.units.some((v) => v.alive && v !== u && v.r === r && v.c === c));
    if (step) { u.r = step.r; u.c = step.c; u.moveUntil = t + this.rules.moveSecondsPerHex; }
    else u.target = null; // blocked: pick again next step
  }

  attack(u, tgt) {
    u.attacks++;
    u.nextAttack = this.time + 1 / Math.max(0.01, this.stat(u, 'as'));
    const ad = this.stat(u, 'ad');
    this.emit(u, 'attack', tgt);
    this.damage(u, tgt, ad, 'physical', { attack: true });
    this.emit(u, 'hit', tgt);
    this.gainMana(u, this.rules.manaPerAttack + this.stat(u, 'manaPerAttack'));
  }

  // ---------- main loop ----------
  run() {
    for (const u of this.units) {
      this.emit(u, 'combatStart');
      u.nextAttack = this.random() * 0.2;
    }
    const { dt, timeLimit } = this.rules;
    while (this.time < timeLimit) {
      // timers (item ticks, delayed ability parts)
      for (const tm of this.timers) {
        if (tm.at > this.time || tm.done) continue;
        if (tm.u && !tm.u.alive) { tm.done = true; continue; }
        tm.fn(this, tm.u);
        if (tm.period > 0) tm.at += tm.period; else tm.done = true;
      }
      this.timers = this.timers.filter((tm) => !tm.done);
      // statuses that tick: burn and regen
      for (const u of this.units) {
        if (!u.alive) continue;
        if (this.has(u, 'burn')) {
          const b = u.statuses.burn;
          this.damage(b.source || u, u, u.maxHp * b.pct * dt, 'true', { noAmp: true });
        }
        for (const s of u.shields) if (s.decay) s.amount = Math.max(0, s.amount - s.decay * dt);
        u.shields = u.shields.filter((s) => s.amount > 0 && s.until > this.time);
        const regen = this.stat(u, 'manaRegen');
        if (regen) this.gainMana(u, regen * dt);
      }
      const order = this.units.filter((u) => u.alive);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const u of order) if (u.alive) this.act(u);

      this.time += dt;
      const aliveTeams = new Set(this.units.filter((u) => u.alive && !u.summon).map((u) => u.team));
      if (aliveTeams.size < 2) break;
    }
    return this.result();
  }

  result() {
    const alive = (team) => this.units.filter((u) => u.team === team && u.alive && !u.summon);
    const hpShare = (team) => {
      const all = this.units.filter((u) => u.team === team && !u.summon);
      return all.reduce((s, u) => s + Math.max(0, u.hp), 0) / Math.max(1, all.reduce((s, u) => s + u.maxHp, 0));
    };
    const a = alive(0).length, b = alive(1).length;
    let winner = null;
    if (a && !b) winner = 0;
    else if (b && !a) winner = 1;
    return {
      winner, time: Math.round(this.time * 100) / 100, survivors: [a, b], hpShare: [hpShare(0), hpShare(1)],
      units: this.units.map((u) => ({
        name: u.name, team: u.team, alive: u.alive, hp: Math.round(u.hp), maxHp: Math.round(u.maxHp),
        dealt: u.dealt.physical + u.dealt.magic + u.dealt.true, byType: { ...u.dealt }, bySource: { ...u.bySource },
        taken: u.taken, healed: u.healed, casts: u.casts, attacks: u.attacks, diedAt: u.diedAt ?? null,
        summon: !!u.summon || u.name === 'Infernal Idol' || / clone$/.test(u.name),
      })),
    };
  }
}
