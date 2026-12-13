// Turns the site's dataset (data/set.json shape) plus a set's rules into unit specs the Fight engine runs.
//
// rules = {
//   units: { [championName]: ability },          // scripted abilities (tier A/B)
//   items: { [itemName]: (fight, unit) => void },  // item effect hooks; flat stats come from the item's components
//   fallback(champ, star) => ability,              // tier C: used when a unit has no script
// }

const FLAT_KEYS = new Set(['hp', 'armor', 'mr', 'ap', 'ad', 'as', 'crit', 'manaRegen', 'critDmg', 'omni', 'amp', 'dur']);
function addParts(parts) { const o = {}; for (const p of parts) for (const [k, v] of Object.entries(p.stats || {})) o[k] = (o[k] || 0) + v; return o; }
export function pushFlat(mods, flat, source) {
  for (const [k, v] of Object.entries(flat || {})) if (FLAT_KEYS.has(k)) mods.push({ stat: k === 'critDmg' ? 'critMult' : k, add: v, source });
}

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
    const it = data.items.find((x) => x.name === itName || x.id === itName) || (data.specialItems || []).find((x) => x.name === itName || x.id === itName) || data.components.find((x) => x.name === itName || x.id === itName);
    if (!it) throw new Error(`Unknown item: ${itName}`);
    // Official flat stats when the data has them (it.flat), otherwise the components' stats added together.
    const flat = it.flat || (it.components ? addParts(it.components.map((id) => comps.get(id))) : it.stats);
    const k = rules.itemStatScale ?? 1; // experiment knob: scales an item's flat stats (not its effect)
    pushFlat(mods, k === 1 ? flat : Object.fromEntries(Object.entries(flat || {}).map(([a, b]) => [a, typeof b === 'number' ? b * k : b])), it.name);
    if (it.components) { // components is [] for radiant and artifact items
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
