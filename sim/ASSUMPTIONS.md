# Simulator assumptions

Every rule here is a guess about the game, not taken from Riot data. Change one in `sim/core/fight.js` (RULES) or the
set's rules folder, then re-run `node test/sim.mjs` and the calibration.

## Core (all sets)
| Rule | Value | Where |
|---|---|---|
| Time step | 0.05 s | RULES.dt |
| Fight time limit | 30 s, then judged by remaining Health share | RULES.timeLimit, harness.js |
| Movement | 0.45 s per hex, shortest path, hex taken when the move starts | RULES.moveSecondsPerHex |
| Targeting | nearest enemy, random tie-break, keep target until it dies or becomes untargetable | Fight.act |
| Projectiles | instant (no travel time) | Fight.attack |
| Mana per attack | 10 | RULES.manaPerAttack |
| Mana from damage taken | 1% of pre-mitigation + 1.5% of post-mitigation, max 42.5 per hit (1.5% fit 120 real lobbies better than 3% or 6%) | RULES.manaFromDamage* |
| Cast | default 0.5 s cast and mana lock | RULES.castSeconds |
| Abilities crit | only with Precision (or when a script says so) | Fight.damage |
| Statuses | the same status from several sources does not stack; strongest/longest kept | Fight.status |
| Attack speed cap | 5.0 | RULES.asCap |

## Set 19 items (`sim/rules/set19/items.js`)
| Item | Guess |
|---|---|
| Edge of Night | "briefly untargetable" = 1 s |
| Bloodthirster, Protector's Vow | shield lasts 5 s |
| Gargoyle Stoneplate | "enemies targeting the holder" = enemies whose current target is the holder |
| Titan's Resolve | a stack per attack and per hit taken, no internal cooldown |
| Thief's Gloves | random items not simulated, components' stats only |

## Set 19 units (`sim/rules/set19/units.js`)
| Unit | Tier | Guess |
|---|---|---|
| Kayle | A | no mana during her 4 s active; she keeps attacking while it runs; on-hit damage counts as ability damage (can crit with Precision) |
| Yorick | A | the solo lasts 4 s; the zone stays where he cast it; no channel (he keeps acting) |
| Bard | A | "attacks grant bonus Mana" = +5 per attack; the wave hits enemies roughly on the line through the target |
| Mel, Swain, Galio, Olaf | A | written from the text; no extra guesses beyond the core rules |
| every other unit | B | scripted from the ability text in `units-all.js`; simplifications noted per unit. Captivate, Fame, Hype, gold and loot are not simulated |

## Set 19 traits (`sim/rules/set19/traits.js`)
| Trait | Guess |
|---|---|
| Swiftstriker | wiki TFT:Swiftstriker: the team gets 10% Attack Speed, Swiftstrikers gain the per-stack bonus every 2 s up to 5 times |
| Pentakill | "execute" = enemies below 10% Health die when hit; 1 execution at 3, 3 at 5+; ghouls and Iron Maiden not simulated |
| Jazz | wiki TFT:Jazz: every active trait counts except the unique ones the wiki lists (Jazz itself counts) |
| R&B | only the 6% ability damage reduction; the Mel/Rell soul link is not simulated |
| Hitmaker, Frontman, Bodyguard, K/DA | numbers from the wiki (Prismatic Tour): Hitmakers 12% AD plus Big Shots (+20% / +40% for the 1 / 2 Hitmakers with the most items); Frontman team +100 Health, Frontmen 15 / 22 / 35% rising to 25 / 40 / 60% after their first cast; Bodyguard team 15 Armor/MR, Bodyguards 22 / 55 / 105; K/DA 8% cheaper abilities, second pulse after 8 s, stun 0.8 s |
| Lee Sin | Celestial Punch on a marked target: the text says 400% bonus true damage but not of what. GUESS: 100% of the punch. Each combo move holds him 0.5 s |
| Prodigy | wiki (screenshot from the user): the team gets 1 Mana Regen, Prodigies 2 / 3 / 5 / 6, at 5 the lowest Health ally heals for 10% of Prodigies' ability damage. Prodigy comps are still rated well below their real results (see the comp test), so something else about them is missing |
| Beach Pop | numbers from Mobalytics: instruments are field objects (1 at 3 units, 2 at 5+); allies touching one regenerate 2% Health every 3 s; touching Beach Pop champions also gain 25% (5 units: 45%) Attack Speed and 5 (8) Mana every 3 s; at 7 every 10 s Beach Pop champions heal 20% Health and gain 30 Mana |
| Pentakill | Mobalytics: 15 / 30 / 35% AD and AP for Pentakills; the first 2 / 3 / 4 enemies below 10% Health are executed (ghouls and Iron Maiden not simulated) |
| Rock | the Infernal Idol is a unit with 300 + 200 Health per Rock star level (GUESS), 40 armor and magic resist, no attack; at level 2 it heals for 10% of Rock damage; at level 4 every 3 s two bolts repeat 18% of Rock damage. Its cast blast (level 3) is not simulated |
| Boy Band | 2 Rakan clones with 50% Health, 30% damage, the same items and ability |
| Heartsteel | member bonuses (wiki Prismatic Tour: Sett 75 Health, Kayn 7% AD, Ezreal 10% Crit, K'Sante 8 Armor/MR, Alune 7 AP, Yone 5% Omnivamp, Aphelios 6% Attack Speed) given to the team for every member fielded; 150% extra for Heartsteels at 7. Biases are not modelled. GUESS: from 3 Heartsteels every Heartsteel champion has its "Heartsteel Upgrade" (text from MetaTFT; K'Sante armour/MR and bonus damage, Sett heal, Kayn 35% bonus damage under 70% Health, Ezreal +25% ability damage, Yone +20%, Alune 5 blasts, Aphelios 5 Chakrams) |
| Illbeats | 10 / 16 / 18 Decibels for 2 / 3 / 4 Illbeats, the mix 50% stronger at 4, team gets 50% of the mix (wiki TFT:ILLBEATS; the launch snapshot says 15 and 65%). Per-Decibel table HP/AD/AP from the wiki (max 10 per stat); gold chance ignored. GUESS: the Mixer is set to the team's main damage type, then Health, then the other |
| True Damage | A-Side only: 18% / 30% of ability and attack damage dealt again as true damage |
| Synthwave | at 35% Health a 6 s shield of 50% of healing and shielding received |
| One Monster Band | Baron Nashor unstoppable; first cast steals 5% AD, AP, Attack Speed, Crit Chance from every enemy |
| Disco, Ionic Spark, Country, Emo, Windblessed, Melodic Heart, Goth | numbers from Mobalytics (Disco Fever after 6 casts +125% AS; Ionic Spark gifts every 4 s; Country needs 500 bonus Health) |
| EDM | Vi and Jax get the upgrade from their ability text (MetaTFT): Vi 6 slams instead of 5 (+20% ability damage) and heals 15% of the ability's damage; Jax beams at the 2 nearest enemies |
| Producer, Record Mogul | numbers not published. GUESS: Producer turns 1% AD or AS into 1 AP, Record Mogul's contract goes to the ally with the most items |
| 8-Bit, Hype Man, Composer, Indie, Freestyle | no combat effect modelled (prizes, gold, shop) |

Field objects (instruments, the idol, clones): the player places them on the board (the site gives defaults), opponent boards get default places.

## Data guesses
| What | Guess |
|---|---|
| Champion stats | Mobalytics (live 19.1 values; 10 units differ slightly from METAsrc preview values) |
| Completed items' flat stats | official values from Mobalytics (e.g. Rabadon's 60 AP, Deathblade 60% AD, Warmog's 550 Health) |
| Board positions in the lobby test | frontline middle-out on row 1, backline middle-out on row 4 (carries in corners fit worse) |

## Not modelled yet
- Most Set 19 traits (see the table above), set mechanics, augments.
- Infernal Idol (Rock summon) and other summons, Rakan clones (Boy Band).
- Support items, Tactician's items, a few emblems (about 1% of items in real lobbies). Radiant items use the normal item's effect with the radiant's numbers (MetaTFT text). Artifacts: numbers from the text are modelled; stage-based numbers are GUESSES (Lich Bane 150, Wit's End 60, Gambler's Blade at 20 gold, Death's Defiance about 25% less damage); Horizon Focus, Eternal Pact, Aegis of Dawn/Dusk, Void Gauntlet, Luden's Tempest, Forbidden Idol, Mittens and Infinity Force are stats only; Silvermere Dawn's Attack Speed lock and Fishbones' random targets are not modelled.
- Augments (not in the match data).

## Item advice check (Dec 2026)

`node sim/experiments/item-agreement.mjs <item-stats.json> 40` simulates adding each single item to 47 units (generic
board vs generic enemy) and compares the ranking with real high-elo item popularity. Result: mean Spearman 0.28,
top-6 overlap 1.3 of 6 (Kayle 3/6, Zeri 1/6, Seraphine 4/6, Alune 4/6; most tanks and carries with conditional items near 0).
Decision: simulated item advice is NOT shown on the site. It would disagree with real games more often than it helps.
Revisit when the simulator beats the board-value baseline in sim/validate/lobbies.mjs.

## Other sets
`sim/rules/index.js` picks the rules by set number. A set with no rules folder runs the generic rules: stats and items from the data,
units by the role template (tier C), and traits whose tier text holds simple stat bonuses ("12% AP", "40 Armor") applied from that text
(the panel lists them as "roughly modelled"). To support a new set properly, copy `sim/rules/set19/`, register it in `sim/rules/index.js`,
and replace the scripts and trait rules as numbers become known. Tests: `node test/sim.mjs`.

| Akali (K/DA) | Skateboard 70/105 % AD + 10/15 % AP, paint tracks damage per enemy, every 3rd cast ignites for 325% of it (wiki). |
| Evelynn | Untargetable for 15 s at combat start when 3+ other allies are alive (wiki). |
| Gragas | +12% heal and bonus damage per 3-star K/DA ally (wiki). |
| K/DA GIRLS | At 21 star levels, 3-star K/DA members ascend to 4-star. GUESS: which units ascend (wiki and snapshot do not say). 4-star ability numbers are 1.75x the 3-star ones (matches Neeko and Lillia on the wiki). |

Placement test (validator only, real positions are not in the lobby data), 150 lobbies, rank correlation / pairs right: range rows 0.773 / 81.9%, random columns 0.763 / 81.2%, middle-out 0.755 / 80.9%, tank-centred 0.753 / 80.5%. Comp-level: range 0.596, middle-out 0.593, random 0.575. Range rows (range 1 front, 2 second, 3 third, 4+ back) is the default.

AD scaling fix (wiki, Dec 12): "X% AD" now means X% of the unit's total attack damage (AD/100). It was X times AD divided by base AD, which overstated AD abilities by 100/base AD (1.2-3x). "X% AD + Y% AP" is now a sum, not a product (helpers adap/hitAA). Test: 150 lobbies 0.773 -> 0.790 rank correlation, pairs 81.9% -> 82.9%; comp-level 0.596 -> 0.624. The old behaviour is kept behind ADMODE=base. Units set to exact wiki numbers: Senna, Xayah, Jinx, Kai'Sa, Varus, Miss Fortune, Lee Sin, Syndra, Wukong heal, Yasuo slam, Annie.

Wiki numbers applied Dec 12 (second batch): Garen, Samira, Ezreal, Jhin, Kayn, Yunara, Yone, Gwen, Seraphine (Rising Star = ally 3-star, Superstar = 3 allies 3-star: GUESS), Lillia heal.

Wiki numbers applied Dec 12 (third batch): Zeri, Camille, Lucian, Qiyana, Tristana, Draven, Graves, Viego, Mordekaiser, Aphelios. Result: 150 lobbies 0.785 / 82.5%; comp-level 0.642.

Dec 13: Gu Feng, Hitmaker and True Damage trait texts re-read on the wiki, the code already matches (Gu Feng 2% AD/AP + 2 armor/MR per level, 2% HP at 3; True Damage 18/30%). Not modelled: Gu Feng scrolls at 4, True Damage Bling rewards. Manager now every 5 s (wiki). Thresh, Illaoi numbers corrected. Fresh lobbies (300, never used for tuning): 0.788 vs baseline 0.748.

Dec 13: Scroll of The Beast (Heavenscale19_DangerousItem) modelled as stats: +20% AD, +20 AP, 15% omnivamp, +3 mana regen (wiki; the XP and level-11 risk is not simulated). Scroll of Heavenly Prayer (a random recommended item each round) is not modelled. Check on real boards: Gu Feng boards at level 9 have 14.2 items against 12.9 for other level-9 boards, but fewer stars (1.66 against 1.79) and the same average placement (3.69 against 3.64), so the simulator's strong rating of these comps is not borne out.

Dec 13: item stat scaling tested (ITEM_SCALE, now wired in build.js, default 1). 150 unseen lobbies: 1.0 -> 0.784, 0.8 -> 0.787, 0.65 -> 0.785. Comp-level (126 comps): 1.0 -> 0.578, 0.8 -> 0.570. Gu Feng + Heartsteel stays at sim rank 5-7 against real rank 46. Item strength is not what makes those comps look too strong, so the default stays 1.

Dec 13: knowledge base moved to Notion ('TFT Set 19 Sim Knowledge Base'): every unit, trait, item and open question with its source and sim status. Check it before asking for info. Fixed today to the wiki: Yorick, Galio, Bard, Locke, Smeech, Twisted Fate, Nidalee, Briar, Baron minions, Shyvana, Vayne, Amumu, Alistar (3 hexes), Akali True Damage, Janna gale. 300 unseen lobbies: 0.793 / 83.0% (was 0.788 / 82.5%).

Dec 13: Riot game data (MetaTFT lookup file, PBE Dec 1) saved as config/snapshots/set19.gamedata-pbe.json. Formulas are exact; numbers can lag the live wiki. From it: Akali K/DA ignite = 325% of her skateboard damage value on every painted enemy (fixed); Lee Sin bonus true damage = 400% of the punch on an already-marked target (set; no effect on accuracy, it rarely happens); Producer converts bonus AD and AS to AP (rate not in the data); Record Mogul 5% amp and 25 HP per kill (matches).

## Dec 15 download (new personal-use dev key)
- Run 49498673653: 11,675 lobbies total on match-data (about 2,400 not used before). Site rebuilt from them (pages run 49505194454).
- Benchmark on 300 of the never-used lobbies: rank correlation 0.786 (gold baseline 0.741), pairs ordered 82.5% (80.6%), right half 82.0% (79.8%), strongest board 1st in 171/300, top 4 in 290/300. Same overrated/underrated units as before (Akali TD, Ashe, Syndra, Senna, Lulu; Ezreal, Jhin, Thresh, Kai'Sa, Alistar).
- Not modelled items seen: Tactician's Crown/Cape/Shield, Chalice of Power, Heavenscale Heavenly Prayer, Zeke's Herald, Randuin's Omen.
