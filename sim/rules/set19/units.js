// Set 19 ability scripts. Tier A: written by hand from the ability text (METAsrc, build 19.1.0.6018196).
// Values are per star [1, 2, 3]. "AP" values scale with Ability Power / 100.

const byStar = (u, list) => list[Math.min(2, u.star - 1)];
const apScale = (f, u) => f.stat(u, 'ap') / 100;

export const units = {
  // Passive: attacks deal 40/60/500 AP bonus magic damage.
  // Active: for 4 s gain 80% Attack Speed, infinite range, and summon a sword with each attack. Afterwards, rain swords on
  // the target: 180/270/2000 AP to all enemies within 2 hexes, plus 42/63/480 AP magic damage to the target per sword.
  Kayle: {
    tier: 'A',
    lock: 4,        // no mana while the active runs (GUESS: standard for timed actives)
    castTime: 0,    // she keeps attacking during the active
    install(f, u) {
      f.on(u, 'hit', (f, u, tgt) => { if (tgt.alive) f.damage(u, tgt, byStar(u, [40, 60, 500]) * apScale(f, u), 'magic', { ability: true }); });
    },
    cast(f, u, tgt) {
      let swords = 0;
      const until = f.time + 4;
      f.mod(u, { stat: 'as', add: 0.8, until });
      f.status(u, 'infiniteRange', 4);
      const count = () => { if (f.time < until) swords++; };
      f.on(u, 'attack', count);
      f.after(4, () => {
        u.hooks.attack = u.hooks.attack.filter((fn) => fn !== count);
        const t = tgt.alive ? tgt : u.target || f.nearest(u);
        if (!t) return;
        for (const e of f.within(t, 2, f.enemies(u))) f.damage(u, e, byStar(u, [180, 270, 2000]) * apScale(f, u), 'magic', { ability: true });
        if (t.alive) f.damage(u, t, swords * byStar(u, [42, 63, 480]) * apScale(f, u), 'magic', { ability: true });
      }, u);
    },
  },

  // Fire 30/30/60 missiles split between the 3 closest enemies, each 19/29/200 AP magic damage and a stack of Blues.
  // For every 3 stacks of Blues, enemies take 5% more damage from this ability.
  Mel: {
    tier: 'A',
    cast(f, u) {
      const blues = (u.blues ||= new Map());
      const targets = f.enemies(u).sort((a, b) => f.dist(u, a) - f.dist(u, b)).slice(0, 3);
      if (!targets.length) return;
      const n = byStar(u, [30, 30, 60]);
      for (let i = 0; i < n; i++) {
        const t = targets[i % targets.length];
        if (!t.alive) continue;
        const s = blues.get(t) || 0;
        f.damage(u, t, byStar(u, [19, 29, 200]) * apScale(f, u), 'magic', { ability: true, amp: 0.05 * Math.floor(s / 3) });
        blues.set(t, s + 1);
      }
    },
  },

  // Restore 440/525/2000 AP (+8% max Health) Health and create a 2 hex zone dealing 25/40/1250 AP magic damage each second.
  // The final note deals 100/150/2400 AP to enemies within and Slows them by 20% for 4 s.
  Yorick: {
    tier: 'A',
    cast(f, u) {
      f.heal(u, u, byStar(u, [440, 525, 2000]) * apScale(f, u) + u.maxHp * 0.08);
      const center = { r: u.r, c: u.c };
      const SECONDS = 4; // GUESS: the solo lasts 4 s
      for (let s = 1; s <= SECONDS; s++) {
        f.after(s, () => {
          for (const e of f.within(center, 2, f.enemies(u))) f.damage(u, e, byStar(u, [25, 40, 1250]) * apScale(f, u), 'magic', { ability: true });
          if (s === SECONDS) for (const e of f.within(center, 2, f.enemies(u))) {
            f.damage(u, e, byStar(u, [100, 150, 2400]) * apScale(f, u), 'magic', { ability: true });
            f.status(e, 'slow', 4, { pct: 0.2 });
          }
        }, u);
      }
    },
  },

  // First cast: Demon Form, +220/275/400 AP max Health, 20/30/48 AP magic damage per second to adjacent enemies.
  // Later casts heal 275/350/475 AP and raise that damage by 5/8/12 AP.
  Swain: {
    tier: 'A',
    cast(f, u) {
      if (!u.demon) {
        u.demon = { bonus: 0 };
        f.addMaxHp(u, byStar(u, [220, 275, 400]) * apScale(f, u));
        f.every(u, 1, () => {
          for (const e of f.within(u, 1, f.enemies(u))) f.damage(u, e, (byStar(u, [20, 30, 48]) + u.demon.bonus) * apScale(f, u), 'magic', { ability: true });
        });
      } else {
        f.heal(u, u, byStar(u, [275, 350, 475]) * apScale(f, u));
        u.demon.bonus += byStar(u, [5, 8, 12]);
      }
    },
  },

  // Shield 325/400/550 AP (+10% max Health) for 4 s. Stun for 1 s and deal 120/180/300 AP magic damage to the enemy
  // that has dealt the most damage this combat.
  Galio: {
    tier: 'A',
    cast(f, u) {
      f.shield(u, u, byStar(u, [325, 400, 550]) * apScale(f, u) + u.maxHp * 0.1, 4);
      const list = f.enemies(u);
      if (!list.length) return;
      const top = list.reduce((a, b) => (b.dealt.physical + b.dealt.magic + b.dealt.true > a.dealt.physical + a.dealt.magic + a.dealt.true ? b : a));
      f.status(top, 'stun', 1);
      f.damage(u, top, byStar(u, [120, 180, 300]) * apScale(f, u), 'magic', { ability: true });
    },
  },

  // Passive: attacks grant bonus Mana (XP part ignored). Active: a wave of meeps, 245/365/590 AP magic damage to enemies hit,
  // reduced by 30% for each enemy it passes through (minimum 30%).
  Bard: {
    tier: 'A',
    install(f, u) { f.mod(u, { stat: 'manaPerAttack', add: 5 }); }, // GUESS: "bonus Mana" = +5 per attack
    cast(f, u, tgt) {
      const d = f.dist(u, tgt);
      // Enemies roughly on the line from Bard through the target (and 2 hexes beyond).
      const line = f.enemies(u).filter((e) => f.dist(u, e) + f.dist(e, tgt) <= d + 1 || (f.dist(tgt, e) <= 2 && f.dist(u, e) > d))
        .sort((a, b) => f.dist(u, a) - f.dist(u, b));
      line.forEach((e, i) => f.damage(u, e, byStar(u, [245, 365, 590]) * apScale(f, u) * Math.max(0.3, 1 - 0.3 * i), 'magic', { ability: true }));
    },
  },

  // No mana. Passive: on attack, heal 12/16/25 AP (+1% max Health). On death, instead heal to full and gain 100% Attack Speed,
  // but lose 22% max Health each second.
  Olaf: {
    tier: 'A',
    install(f, u) {
      f.on(u, 'attack', (f, u) => f.heal(u, u, byStar(u, [12, 16, 25]) * apScale(f, u) + u.maxHp * 0.01));
      f.on(u, 'preventDeath', (f, u) => {
        if (u.berserk) return false;
        u.berserk = true;
        u.hp = u.maxHp;
        f.mod(u, { stat: 'as', add: 1 });
        f.every(u, 0.25, () => { u.hp -= u.maxHp * 0.22 * 0.25; if (u.hp <= 0) f.kill(u, u); });
        return true;
      });
    },
  },
};

// Tier C: a unit with no script gets a generic ability sized by cost and role. Flagged "approximate" in results.
export function fallback(champ) {
  const tank = /Tank/.test(champ.role || '');
  const physical = /^Attack/.test(champ.role || '') || (champ.ability && champ.ability.adShare > champ.ability.apShare);
  const base = 150 + 70 * champ.cost;
  return {
    tier: 'C',
    cast(f, u, tgt) {
      const star = [1, 1.5, 2.25][Math.min(2, u.star - 1)];
      if (tank) {
        f.shield(u, u, (200 + 100 * champ.cost) * star * (f.stat(u, 'ap') / 100), 4);
        f.damage(u, tgt, base * 0.5 * star * (f.stat(u, 'ap') / 100), 'magic', { ability: true });
      } else if (physical) {
        f.damage(u, tgt, base * star * (f.stat(u, 'ad') / Math.max(1, u.base.ad)) * 0.6, 'physical', { ability: true });
      } else {
        f.damage(u, tgt, base * star * (f.stat(u, 'ap') / 100), 'magic', { ability: true });
      }
    },
  };
}
