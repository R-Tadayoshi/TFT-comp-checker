// Ability for a unit with no script: a template by role (tank: shield and small damage; attack: physical; otherwise magic).
// Rough on purpose. Used for any set until its units are scripted.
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
