// Turns a hand-checked snapshot (config/snapshots/setNN.source.json) into the same dataset
// shape that slim.js builds from CommunityDragon. No DOM, no imports, runs in Node and the browser.
//
// Why it exists: since Set 19, TFT runs on its own Unreal client and CommunityDragon's TFT file has
// no Set 19 data. Until it does, the site falls back to a snapshot when that snapshot is a newer set.

const TIER_STYLE = { bronze: 1, silver: 3, gold: 5, prismatic: 6, unique: 4 };
const round = (v, p = 4) => Math.round(v * 10 ** p) / 10 ** p;

function addStats(list) {
  const out = {};
  for (const s of list) for (const [k, v] of Object.entries(s || {})) out[k] = round((out[k] || 0) + v);
  return out;
}

export function buildFromSnapshot(src) {
  const ic = src.icons || {};
  const comp = src.components || {};

  // Official flat stats per item id (src.itemStats); falls back to the component sum when an item is missing there.
  const official = src.itemStats || {};
  const components = Object.values(comp)
    .map((c) => ({ id: c.id, name: c.name, icon: ic.item ? `${ic.item}${c.id}.png` : null, stats: { ...(official[c.id] || c.stats) }, flat: { ...(official[c.id] || c.stats) } }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // A completed item here is its two components' flat stats plus an effect text.
  const fx = src.effects || {};
  const items = (src.items || [])
    .map(([id, name, a, b, desc]) => {
      const ca = comp[a], cb = comp[b];
      if (!ca || !cb) throw new Error(`Snapshot item ${name} uses an unknown component (${a}, ${b}).`);
      return {
        id, name, icon: ic.item ? `${ic.item}${id}.png` : null,
        components: [ca.id, cb.id],
        // flat: the item's own stats. stats: flat + the averaged effect model the Item lab uses.
        flat: { ...(official[id] || addStats([ca.stats, cb.stats])) },
        stats: addStats([official[id] || addStats([ca.stats, cb.stats]), (fx[name] || {}).stats]),
        desc,
        // What the numbers include and leave out, for the UI. roleStats depends on the unit's role.
        model: fx[name] ? { counted: fx[name].counted || '', ignored: fx[name].ignored || '' } : null,
        stack: fx[name] && fx[name].stack ? fx[name].stack : null,
        roleStats: fx[name] && fx[name].roles ? fx[name].roles : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // Radiant and artifact items: they cannot be crafted (no components). Radiants replace a normal item (baseName), artifacts stand alone.
  const special = [];
  for (const kind of ['radiant', 'artifact']) {
    for (const [id, [base, desc]] of Object.entries((src.specialItems || {})[kind] || {})) {
      const flat = { ...(official[id] || {}) };
      special.push({
        id, name: kind === 'radiant' ? `Radiant ${base}` : base, kind, baseName: kind === 'radiant' ? base : null,
        icon: ic.specialItem ? `${ic.specialItem}${id.toLowerCase()}.png` : null,
        components: [], flat, stats: flat, desc, model: null, stack: null, roleStats: null,
      });
    }
  }
  special.sort((a, b) => a.name.localeCompare(b.name));
  for (const it of items) it.kind = 'normal';

  const champions = [];
  const excluded = [];
  const guesses = src.statGuesses || {};
  const guessed = [];
  for (const r0 of src.champions || []) {
    const r = r0.slice();
    if (!(r[7] > 10) && guesses[r[1]] && guesses[r[1]].hp) { r[7] = guesses[r[1]].hp; guessed.push(r[1]); }
    const [id, name, cost, role, unlock, traits, icon, hp, armor, mr, ad, as, range, mana, startMana, abilityName, adShare, apShare] = r;
    // A unit with no published Health can't be compared, so it is left out (and listed in meta.excluded).
    if (!(hp > 10)) { excluded.push(name); continue; }
    champions.push({
      id, name, cost, traits,
      icon: ic.champion ? `${ic.champion}${icon}` : null,
      role,
      unlock: unlock || null,
      stats: { hp, armor, mr, ad, as, crit: 0.25, critMult: 1.4, mana, startMana, range },
      // The snapshot keeps the ability's name and its AD/AP split, not its full text.
      ability: {
        name: abilityName,
        desc: `Role: ${role}.` + (unlock ? ` Unlock: ${unlock}` : '') + ' (Full ability text is not in the Set 19 snapshot.)',
        adShare, apShare,
        // Per-champion damage model for units whose damage comes from attacks (see engine.js).
        ...((src.abilityModels || {})[name] ? { model: src.abilityModels[name] } : {}),
      },
    });
  }
  champions.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));

  const used = new Set(champions.flatMap((c) => c.traits));
  const traits = (src.traits || [])
    .filter(([, name]) => used.has(name))
    .map(([id, name, icon, intro, tiers]) => ({
      id, name,
      icon: ic.trait ? `${ic.trait}${icon}` : null,
      desc: [intro, ...tiers.map(([min, , text]) => ` • (${min}) ${text}`)].join(''),
      tiers: tiers.map(([min, style]) => ({ min, style: TIER_STYLE[style] ?? 1, vars: {} })),
    }));

  return {
    meta: {
      set: src.set,
      setName: src.setName || '',
      generatedAt: new Date().toISOString(),
      source: `${src.source} snapshot, build ${src.build}, fetched ${src.fetchedAt}`,
      extraItemStats: Object.fromEntries(Object.entries(official).filter(([k]) => !k.startsWith('_'))),
      snapshot: true,
      excluded,
      guessedStats: guessed,
      assumptions: src.assumptions || '',
      counts: { champions: champions.length, traits: traits.length, items: items.length, special: special.length },
    },
    champions,
    traits,
    components,
    items,
    specialItems: special, // radiant and artifact items, kept apart from the 36 craftable ones
  };
}

// Picks the dataset with the highest set number (ties: the first one wins, so list the preferred source first).
export function newestDataset(list) {
  let best = null;
  for (const d of list) if (d && d.meta && (!best || (d.meta.set || 0) > (best.meta.set || 0))) best = d;
  return best;
}
