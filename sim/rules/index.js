// Picks the rules for a set. A new set only needs sim/rules/set<N>/index.js and one line here; until then the generic rules run.
import set19 from './set19/index.js';
import generic from './generic/index.js';

const SETS = { 19: set19 };

export const rulesFor = (set) => SETS[set] || generic;
export const hasOwnRules = (set) => !!SETS[set];
