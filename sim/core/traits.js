// Trait handling that does not depend on a set: which traits are active, a fallback that reads simple stat bonuses from the
// trait text, and the installer that rules files use (sim/rules/<set>/). A set's own rules override the fallback trait by trait.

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


// The text of one tier of a trait, from its description ("... • (2) 12% AP • (4) 18% AP").
export function tierText(trait, min) {
  for (const part of String(trait.desc || '').split('•')) {
    const m = /^\s*\((\d+)\)\s*(.*)$/.exec(part);
    if (m && Number(m[1]) === min) return m[2];
  }
  return '';
}

const STAT = [
  [/attack damage|\bAD\b/i, 'ad'], [/ability power|\bAP\b/i, 'ap'], [/attack speed|\bAS\b/i, 'as'], [/armor/i, 'armor'], [/magic resist|\bMR\b/i, 'mr'],
  [/health/i, 'hp'], [/damage amp/i, 'amp'], [/durability/i, 'dur'], [/crit(ical strike)? chance/i, 'crit'], [/omnivamp/i, 'omni'],
];

// Reads "12% AP", "40 Armor", "5% Health" style bonuses out of a tier text. Anything else in the text is ignored, so this is a rough
// stand-in until a set has its own rule for the trait. Returns [{ stat, value, pct }].
export function parseBonuses(text) {
  const out = [];
  for (const m of String(text).matchAll(/(\d+(?:\.\d+)?)\s*(%?)\s*(?:bonus\s+|additional\s+|extra\s+)?([A-Za-z][A-Za-z ]{1,24})/g)) {
    const hit = STAT.find(([re]) => re.test(m[3]));
    if (hit) out.push({ stat: hit[1], value: Number(m[1]), pct: m[2] === '%' });
  }
  return out;
}

// A rule for a trait with no hand-written one: members get the stat bonuses of the active tier (everyone when the text says team or allies).
export function parsedTrait(trait) {
  return (f, u, lvl, { data, tier }) => {
    const text = tierText(trait, tier);
    const all = /your team|all allies|allies gain/i.test(trait.desc || '');
    const member = ((data.champions.find((x) => x.name === u.name) || {}).traits || []).includes(trait.name);
    if (!all && !member) return;
    for (const b of parseBonuses(text)) {
      if (b.stat === 'hp') f.addMaxHp(u, b.pct ? u.maxHp * b.value / 100 : b.value);
      else if (b.stat === 'ap') f.mod(u, { stat: 'ap', add: b.value });
      else if (['armor', 'mr'].includes(b.stat)) f.mod(u, { stat: b.stat, add: b.value });
      else f.mod(u, { stat: b.stat, add: b.value / 100 });
    }
  };
}

// Installs the active traits on a team's specs. `rules` = { traits, prepare?, defaultProps?, propUnits? } from a set's rules.
// Returns the active traits; `simulated` is true (own rule), 'parsed' (read from the text) or false (nothing modelled).
export function applyTraitsWith(rules, data, specs, ctx = {}) {
  const active = activeTraits(data, specs);
  if (rules.prepare) rules.prepare(data, specs, active);
  for (const sp of specs) sp._itemInstall = [...(sp.install || [])];
  const team = ctx.team ?? 0;
  const props = ctx.props || (rules.defaultProps ? rules.defaultProps(data, specs, team) : []);
  for (const [name, a] of active) {
    const t = data.traits.find((x) => x.name === name);
    if (t && t.tiers.length === 1 && t.tiers[0].min === 1) a.unique = true;
    let fn = (rules.traits || {})[name];
    if (fn) a.simulated = true;
    else if (t && parseBonuses(tierText(t, a.min)).length) { fn = parsedTrait(t); a.simulated = 'parsed'; }
    else { a.simulated = false; continue; }
    for (const s of specs) if (!s.summon) s.install = [...(s.install || []), (f, u) => fn(f, u, a.level, { data, active, level: ctx.level || 8, props, tier: a.min })];
  }
  if (rules.propUnits) for (const u of rules.propUnits(data, specs.filter((x) => !x.summon), props, active)) specs.push(u);
  active.props = props;
  return active;
}
