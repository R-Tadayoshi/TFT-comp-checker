// Rules for a set that has no rules folder yet: stats and items from the data, units by the role template, traits read from their text.
// Copy this folder to sim/rules/set<N>/ and replace pieces as they are written; see sim/ASSUMPTIONS.md.
import { fallback } from '../../core/fallback.js';
import { activeTraits, applyTraitsWith } from '../../core/traits.js';

export default {
  set: 0,
  items: {},
  units: {},
  fallback,
  traits: {},
  activeTraits,
  applyTraits: (data, specs, ctx = {}) => applyTraitsWith({ traits: {} }, data, specs, ctx),
  propLimits: () => ({ instrument: 0, idol: 0, clone: 0 }),
  defaultProps: () => [],
};
