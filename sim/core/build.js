// Turns the site's dataset (data/set.json shape) plus a set's rules into unit specs the Fight engine runs.
//
// rules = {
//   units: { [championName]: ability },          // scripted abilities (tier A/B)
//   items: { [itemName]: (fight, unit) => void },  // item effect hooks; flat stats come from the item's components
//   fallback(champ, star) => ability,              // tier C: used when a unit has no script
// }

export const STAR_HP = 1.8;
export const STAR_AD = 1.5;

export function unitSpec(data, rules, { name, star = 1, items = [], row, col, r, c }) {
  const champ = data.champions.find((x) => x.name === name || x.id === name);
  if (!champ) throw new Error(`Unknown champion: ${name}`);
  const s = champ.stats;
  const base = {
    hp: s.hp * Math.pow(STAR_HP, star - 1), ad: s.ad * Math.pow(STAR_AD, star - 1), as: s.as,
    armor: s.armor, mr: s.mr, crit: s.crit ?? 0.25, critMult: s.critMult ?? 1.4,
    mana: s.mana, startMana: s.startMana, range: s.range,
  };
  const comps = new Map(data.components.map((x) => [x.id, x]));
  const mods = [];
  const install = [];
  const missing = [];
  for (const itName of items) {
    const it = data.items.find((x) => x.name === itName || x.id === itName) || data.components.find((x) => x.name === itName || x.id === itName);
    if (!it) throw new Error(`Unknown item: ${itName}`);
    const parts = it.components ? it.components.map((id) => comps.get(id)) : [it];
    // rules.itemStatScale: completed items' flat stats = scale x their components' (1 = plain sum). Calibration knob.
    const k0 = it.components ? (rules.itemStatScale || 1) : 1;
    for (const p of parts) for (const [k, v0] of Object.entries(p.stats || {})) {
      const v = v0 * k0;
      if (k === 'hp' || k === 'armor' || k === 'mr' || k === 'ap' || k === 'ad' || k === 'as' || k === 'crit' || k === 'manaRegen' || k === 'critDmg') {
        mods.push({ stat: k === 'critDmg' ? 'critMult' : k, add: v, source: it.name });
      }
    }
    if (it.components) {
      const hook = rules.items && rules.items[it.name];
      if (hook) install.push(hook); else missing.push(it.name);
    }
  }
  const scripted = rules.units && rules.units[champ.name];
  const ability = scripted || (rules.fallback ? rules.fallback(champ, star) : null);
  return {
    name: champ.name, star, base, mods, install, ability, row, col, r, c,
    tier: scripted ? (scripted.tier || 'A') : 'C', missingItems: missing, itemCount: items.length, role: champ.role || '', cost: champ.cost,
  };
}
