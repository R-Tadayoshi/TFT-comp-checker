import { items } from './items.js';
import { units as tierA, fallback } from './units.js';
import { unitsAll } from './units-all.js';
import { traits, applyTraits, activeTraits, propLimits, defaultProps } from './traits.js';

// Hand-checked (tier A) scripts win over the template-based (tier B) ones.
export const units = { ...unitsAll, ...tierA };
export default { set: 19, items, units, fallback, traits, applyTraits, activeTraits, propLimits, defaultProps };
