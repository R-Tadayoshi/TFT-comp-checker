# TFT Comp Lab: fight simulator, design plan

Status: proposal, no code written yet. Decisions you already made are marked **[decided]**.

## 1. Why

The Item lab ranks items with a closed-form formula (stats, casts in 20 seconds, a few weights).
That formula breaks whenever a unit's damage does not look like "cast, then deal AP damage"
(Kayle: on-hit damage, an Attack Speed active, swords per attack). Every such unit needs a hand-made patch,
and item effects (Burn, Wound, Shred, stacking, shields, triggers) are weighed by guesses.

A fight simulator replaces the guesses with mechanics: units attack, gain mana, cast, take damage and die,
and the Item lab reads the result of many simulated fights.

## 2. Scope

- **[decided] First fight setup:** one unit under test (plus a standard frontline) against a fixed enemy board,
  repeated many times. The engine itself is built for team-vs-team (8v8) from the start, so full-board fights are
  a later switch of the input, not a rewrite. That is the "option 2" you found interesting.
- **[decided] Coverage target:** every unit in the set. Reached in tiers (section 5), not all at once.
- **[decided] Plan first:** no code until you review this.
- Out of scope for now: augments, positioning AI beyond simple rules, carousel/economy, anything outside combat.

## 3. Architecture

```
sim/
  core/        set-agnostic engine (the part reused for every set)
    world.js     grid of hexes, units, teams, seeded random numbers
    loop.js      fixed time step (e.g. 50 ms), event queue
    targeting.js nearest enemy, "furthest", "lowest Health", "most units in line", ...
    combat.js    attack timing, mana, crit, armor/MR, amp, durability, shields, healing, omnivamp, death
    status.js    Burn, Wound, Sunder, Shred, stun, untargetable, unstoppable, Attack Speed buffs, ...
    stats.js     stat stack rules ("additional AD from all sources", stacking, caps)
  rules/       per-set rules and data (rewritten or extended per set)
    set19/
      units/*.js    ability scripts
      items/*.js    item hooks
      traits/*.js   trait effects
      mechanics.js  set-specific rules (e.g. Set 19's musical mechanics)
  boards/      the standard enemy boards and frontline presets
  harness/     run N fights, average, confidence interval, compare builds
  calibrate/   compares sim output with ladder data (METAsrc, SeeMeta), reports disagreements
```

The site's current dataset (champions, traits, items) stays the source of base stats. The simulator reads it and
adds behaviour on top.

**Items as hooks.** Every item is a short object: flat stats, plus handlers for events
(`onAttack`, `onCast`, `onDamaged`, `onHealthBelow(0.5)`, `everySeconds(2)`, `combatStart`). Most Set 19 items are 1 to 5 lines.
Burn, Wound, Sunder and Shred become real statuses on enemies instead of a percentage guess.

**Abilities as scripts.** A small data format for the common case, plus plain JavaScript for the rest:

```js
// Kayle: Stairway to Hell
export default {
  passive: { onAttack: (u, t) => magic(u, t, 40, 60, 500, 'ap') },       // values per star, scaling
  cast: (u, t) => {
    buff(u, { attackSpeed: 0.8, range: Infinity }, 4);
    const swords = [];
    during(u, 4, () => u.onAttack((_, tgt) => swords.push(tgt)));
    after(4, () => aoe(t, 2, 180, 270, 2000, 'ap') && swords.forEach(s => magic(u, s, 42, 63, 480, 'ap')));
  },
};
```

**Determinism and speed.** Seeded randomness (so a result can be reproduced), no DOM, runs in Node and in the browser.
A 20 to 30 second fight is a few thousand steps, so thousands of fights per item test are realistic.
The 3-item brute force (about 7,000 combinations) will use a cheap approximate pre-filter, then simulate only the top candidates.

## 4. How accuracy gets checked

A simulator can be wrong in convincing ways, so it is tested against reality:

1. **Mechanics tests** from the game's own wording: "Rabadon's gives 15% additional AP from all sources",
   "Bramble Vest: 5% reduced damage from attacks". Each rule has a unit test with a hand-computed answer.
2. **Ladder calibration.** For each scripted unit, compare the sim's item ranking with real data
   (pick rate and average placement from METAsrc and SeeMeta). Metric: rank correlation and the top 3 items.
   Example target: for Kayle, Guinsoo's, Jeweled Gauntlet and Void Staff must come out near the top, Hand of Justice must not.
3. **Disagreement log.** When the sim and the ladder disagree, we record which is more likely wrong (a script bug,
   a missing mechanic, or selection bias in ladder data) instead of silently tuning numbers to match.

Known limit: ladder data is confounded (strong comps take certain items), so it can reveal bugs but cannot be the only judge.

### 4b. Replaying real games (the main accuracy test)

Two levels, from cheap to expensive:

**Level 1: final boards from the Riot match API (main test).** `tft-match-v1` returns, for every player in a lobby,
the final board (units, star level, items, traits) and the final placement. It does not return round-by-round fights,
opponents per round, or positions. Test: for each lobby, simulate every final board against every other one (round robin,
default positioning), rank the 8 boards by win rate, and compare with the real placements.
Metric: rank correlation per lobby, averaged over thousands of lobbies. A good sim must clearly beat a naive baseline
(e.g. "more gold spent on the board wins"). This also gives per-unit and per-item error reports: if lobbies with
Kayle + Hand of Justice are predicted too high, the Kayle script or the HoJ hook is wrong.
Needs: a Riot API key (free development key, or a personal key for automated runs). Runs in GitHub Actions, not in the browser.

**Level 2: real round-by-round fights (later, optional).** Only live game data has every fight: your board, the opponent's
board and the round result. That needs a small desktop companion (e.g. an Overwolf app) that records boards and outcomes
while you play. Then each recorded fight is simulated and compared one to one. Highest fidelity, most work, and only covers
games recorded with it.

**To verify first:** whether `tft-match-v1` and live game data still work for Set 19 on the new Unreal client.
This is the first task of phase 1, because if the API has no Set 19 boards, Level 1 waits until it does.

## 5. Covering every unit

About 90 ability scripts is the largest cost. Plan:

| Tier | Fidelity | How it is made | Target |
|---|---|---|---|
| A | full script, tested, calibrated | written by hand from the ability text | carries and comps you play first (Kayle comp), then all 4 and 5 cost carries |
| B | scripted from a template | ability text matched to templates (single-target nuke, AoE, shield, heal, summon, buff) with the numbers filled in automatically | most remaining units |
| C | generic fallback | the current closed-form model, flagged "approximate" in the UI | anything not scripted yet |

Every unit always has an answer, and the UI shows which tier it is. Ability text for a new set is parsed and
template-matched by a script; a human (or I, with review) only writes Tier A scripts and fixes mismatches.

## 6. Reuse for the next sets

- `core/` does not change between sets, only grows (new status effects, new damage types).
- A new set adds a `rules/setNN/` folder: units, items, traits, mechanics.
- Items and traits are the bulk of per-set work, and they are short hooks. Set-specific systems (Set 19's music mechanics, for example)
  live in `mechanics.js` so they cannot leak into the core.
- A `new-set` checklist in the repo: fetch data, generate Tier B drafts, write Tier A scripts for the top units, run calibration, publish.

## 6b. Your Kayle comp (Tier A, first standard board)

From your screenshot: Kayle (3 items, carry), Mel (2 items), Yorick (3 items, tank), Locke (1 item), Swain, Galio, Bard,
plus Infernal Idol and Olaf on grey hexes. Notes:
- Locke is currently excluded from the dataset (no published Health), so he needs stats before the sim can use him.
- Infernal Idol and Olaf need checking: summon, trait unit or normal champion.
- The exact items on Yorick, Locke and Mel will be read from the icons or confirmed with you.

## 7. Phases

| Phase | Result | Rough effort |
|---|---|---|
| 0. Data check | confirm Set 19 boards in the Riot match API, get a key, download a first batch of lobbies | under 1 session |
| 1. Core engine | 1v1 and team-vs-team fights, attack/mana/cast loop, damage rules, statuses, harness, tests | 1 to 2 sessions |
| 2. Items and traits | all 36 Set 19 items as hooks, trait effects, standard enemy board | 1 to 2 sessions |
| 3. Kayle comp (Tier A) | Kayle and her teammates scripted, first calibration against ladder data | 1 session |
| 4. Item lab integration | Item lab runs the sim for scripted units, closed-form for the rest, with a tier badge | 1 session |
| 5. Breadth | Tier B templates for the rest of the units, all 4 and 5 cost carries as Tier A | 3 or more sessions |
| 6. Next-set kit | the `new-set` checklist, tested on Set 18 data as a dry run | 1 session |

"Session" means one long working stretch like the ones so far. Phases 1 to 4 give you a usable Kayle-accurate lab; phase 5 is the long tail.

## 8. Risks

- **Ability data is text only.** No API exposes real mechanics for Set 19. Scripts are a human reading of text,
  so some will be wrong. The calibration step exists to catch that.
- **Hidden rules.** Targeting, pathing, cast times and some stacking rules are not documented. We will start with
  the community-known rules and mark every assumption in one place (`rules/ASSUMPTIONS.md`).
- **Simulating a board is not simulating the game.** Positioning, opponent augments and item holders vary. Results are
  "how strong is this item on this unit in a typical fight", not a prediction of a match.
- **Maintenance per patch.** Numbers change each patch; scripts read numbers from data where possible so most patches are data updates.

## 9. What I need from you before building

1. OK with the section 3 layout and the tiered coverage in section 5.
2. ~~Your usual Kayle comp~~ received (section 6b).
4. A Riot API key for Level 1 testing (section 4b).
3. Model: the bigger model is worth using for phases 3 and 5 (script writing and calibration). Switching is done on your side in the app.
