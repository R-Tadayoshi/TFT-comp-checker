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
