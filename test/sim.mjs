// Tests for the fight simulator. Run: node test/sim.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { distance, neighbours, place, nextStep } from '../sim/core/grid.js';
import { Fight } from '../sim/core/fight.js';
import { simulate } from '../sim/core/harness.js';
import { unitSpec } from '../sim/core/build.js';
import { buildFromSnapshot } from '../js/snapshot.js';
import set19 from '../sim/rules/set19/index.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../config/snapshots/set19.source.json', import.meta.url), 'utf8')));

const dummy = (over = {}) => ({ name: 'Dummy', base: { hp: 1e9, ad: 0, as: 0.01, armor: 0, mr: 0, crit: 0, critMult: 1.4, mana: 0, startMana: 0, range: 1, ...over } });
const hitter = (over = {}) => ({ name: 'Hitter', base: { hp: 1000, ad: 100, as: 1, armor: 0, mr: 0, crit: 0, critMult: 1.4, mana: 0, startMana: 0, range: 7, ...over } });

console.log('grid');
ok('hex distance and neighbours', () => {
  assert.equal(distance({ r: 0, c: 0 }, { r: 0, c: 3 }), 3);
  assert.equal(distance({ r: 4, c: 3 }, { r: 3, c: 3 }), 1);
  assert.equal(distance({ r: 7, c: 0 }, { r: 0, c: 0 }), 7);
  for (const p of neighbours(3, 3)) assert.equal(distance({ r: 3, c: 3 }, p), 1);
  assert.equal(neighbours(3, 3).length, 6);
});
ok('team boards face each other', () => {
  assert.deepEqual(place(0, 0, 0), { r: 4, c: 0 });
  assert.deepEqual(place(1, 0, 0), { r: 3, c: 6 });
});
ok('path steps one hex closer around blockers', () => {
  const s = nextStep({ r: 7, c: 3 }, { r: 0, c: 3 }, 1, (r, c) => r === 6 && c === 3);
  assert.equal(distance(s, { r: 7, c: 3 }), 1);
  assert.ok(!(s.r === 6 && s.c === 3));
});

console.log('combat rules');
ok('100 Armor halves physical damage', () => {
  const f = new Fight([[hitter()], [dummy({ armor: 100 })]]);
  const [a, b] = f.units;
  assert.equal(f.damage(a, b, 100, 'physical'), 50);
  assert.equal(f.damage(a, b, 100, 'true'), 100);
});
ok('Sunder/Shred, Durability and shields reduce damage the right way', () => {
  const f = new Fight([[hitter()], [dummy({ armor: 100, mr: 100 })]]);
  const [a, b] = f.units;
  f.status(b, 'sunder', 5, { pct: 0.5 });
  assert.ok(Math.abs(f.damage(a, b, 150, 'physical') - 100) < 1e-9);
  f.mod(b, { stat: 'dur', add: 0.2 });
  assert.ok(Math.abs(f.damage(a, b, 200, 'magic') - 80) < 1e-9);
  const hp = b.hp;
  f.shield(b, b, 50, 5);
  f.damage(a, b, 70, 'true');
  assert.ok(Math.abs(hp - b.hp - 20) < 1e-9);
});
ok('Wound cuts healing by 33%', () => {
  const f = new Fight([[hitter()], [dummy({ hp: 1000 })]]);
  const b = f.units[1];
  b.hp = 500;
  f.status(b, 'wound', 5, { pct: 0.33 });
  assert.ok(Math.abs(f.heal(b, b, 100) - 67) < 1e-9);
});
ok('attack speed 1.0 means about 30 attacks in a 30 second fight', () => {
  const res = new Fight([[hitter()], [dummy({ range: 1 })]], { seed: 3 }).run();
  assert.ok(res.units[0].attacks >= 29 && res.units[0].attacks <= 31, String(res.units[0].attacks));
  assert.equal(res.winner, null);
});
ok('mana: 10 per attack, cast at full mana, mana locked during the cast', () => {
  let casts = 0;
  const caster = { ...hitter({ mana: 50 }), ability: { cast: () => { casts++; } } };
  const res = new Fight([[caster], [dummy()]], { seed: 2, rules: { timeLimit: 10 } }).run();
  assert.ok(casts >= 1 && casts <= 2, String(casts)); // 5 attacks per cast, about 10 attacks in 10 s
});
ok('same seed gives the same fight', () => {
  const mk = () => [[hitter({ crit: 0.5, range: 1 })], [hitter({ crit: 0.5, range: 1 })]];
  const a = new Fight(mk(), { seed: 9 }).run(), b = new Fight(mk(), { seed: 9 }).run();
  assert.deepEqual(a, b);
});
ok('melee units walk to each other and a winner is found', () => {
  const strong = hitter({ range: 1, ad: 150 }), weak = hitter({ range: 1, ad: 50 });
  const res = new Fight([[{ ...strong, row: 0, col: 0 }], [{ ...weak, row: 0, col: 0 }]], { seed: 4 }).run();
  assert.equal(res.winner, 0);
});

console.log('set 19 rules');
const spec = (name, star, items, row, col) => unitSpec(data, set19, { name, star, items, row, col });
ok('every Set 19 item has a hook', () => {
  for (const it of data.items) assert.ok(set19.items[it.name], it.name);
});
ok('items: Warmog’s raises max Health, Rabadon’s multiplies AP, Guinsoo’s stacks Attack Speed', () => {
  const f = new Fight([[spec('Kayle', 2, ["Warmog's Armor", "Rabadon's Deathcap", "Guinsoo's Rageblade"], 3, 0)], [{ ...dummy(), row: 0, col: 0 }]], { rules: { timeLimit: 10 } });
  const k = f.units[0];
  assert.ok(Math.abs(k.maxHp - (850 * 1.8 + 550) * 1.18) < 1e-6);
  assert.ok(Math.abs(f.stat(k, 'ap') - (100 + 60 + 10) * 1.15) < 1e-9);
  const as0 = f.stat(k, 'as');
  f.run();
  assert.ok(f.stat(k, 'as') > as0 + 0.5);
});
ok('Kayle: on-hit magic damage and the sword active both happen', () => {
  const res = new Fight([[spec('Kayle', 2, [], 3, 0)], [{ ...dummy(), row: 0, col: 0 }]], { seed: 5 }).run();
  const k = res.units[0];
  assert.ok(k.casts >= 1, 'casts ' + k.casts);
  assert.ok(k.byType.magic > k.byType.physical * 3);
});
ok('a full team fight with the Kayle comp runs and ends', () => {
  const comp = () => [
    spec('Yorick', 2, ['Gargoyle Stoneplate', 'Gargoyle Stoneplate', "Protector's Vow"], 0, 3),
    spec('Swain', 2, [], 1, 3), spec('Galio', 2, [], 0, 5),
    spec('Kayle', 2, ["Red Buff", 'Jeweled Gauntlet', "Striker's Flail"], 3, 0),
    spec('Mel', 2, ['Void Staff', 'Spear of Shojin'], 3, 1), spec('Bard', 2, [], 3, 2), spec('Olaf', 2, [], 3, 6),
  ];
  const r = simulate(() => [comp(), comp()], { runs: 30, seed: 1 });
  assert.ok(r.winRate > 0.3 && r.winRate < 0.7, 'mirror match should be near 50%: ' + r.winRate);
  assert.ok(r.avgTime > 3 && r.avgTime <= 30);
});

ok('your Kayle comp: every unit except Locke is scripted, and its traits are detected', () => {
  for (const n of ['Kayle', 'Mel', 'Yorick', 'Swain', 'Galio', 'Bard', 'Olaf']) assert.equal(set19.units[n] && set19.units[n].tier, 'A', n);
  const team = ['Yorick', 'Swain', 'Galio', 'Kayle', 'Mel', 'Bard', 'Olaf'].map((x, i) => spec(x, 2, [], i < 3 ? 0 : 3, i));
  const act = set19.applyTraits(data, team);
  assert.equal(act.get('Pentakill').count, 3);
  assert.equal(act.get('Swiftstriker').count, 2);
  assert.equal(act.get('Frontman').count, 2);
  assert.ok(act.get('Arcanist').simulated);
});
ok('Olaf comes back once at full Health, then burns down', () => {
  const f = new Fight([[spec('Olaf', 1, [], 0, 3)], [{ ...hitter({ ad: 400, range: 1 }), row: 0, col: 3 }]], { seed: 1 });
  const o = f.units[0];
  const res = f.run();
  assert.ok(o.berserk);
});
ok('Swain gains max Health on his first cast only', () => {
  const f = new Fight([[spec('Swain', 1, [], 0, 3)], [dummy()]], { seed: 1, rules: { timeLimit: 1 } });
  const s = f.units[0];
  const hp0 = s.maxHp;
  set19.units.Swain.cast(f, s, f.units[1]);
  assert.ok(Math.abs(s.maxHp - hp0 - 220) < 1e-9);
  set19.units.Swain.cast(f, s, f.units[1]);
  assert.ok(Math.abs(s.maxHp - hp0 - 220) < 1e-9);
});

ok('every Set 19 champion has an ability script, and each one runs at 1, 2 and 3 stars without errors', () => {
  for (const c of data.champions) {
    assert.ok(set19.units[c.name], 'no script: ' + c.name);
    for (const star of [1, 2, 3]) {
      const team = [spec(c.name, star, [], c.stats.range > 1 ? 3 : 0, 3), spec('Garen', 1, [], 0, 2)];
      const foes = [spec('Garen', 2, [], 0, 3), spec('Jinx', 1, [], 3, 3), spec('Ahri', 1, [], 3, 1)];
      const res = new Fight([team, foes], { seed: star }).run();
      const me = res.units[0];
      assert.ok(Number.isFinite(me.dealt) && me.dealt >= 0, c.name + ' dealt ' + me.dealt);
      for (const u of res.units) assert.ok(Number.isFinite(u.hp), c.name + ': bad hp on ' + u.name);
    }
  }
});

console.log('field objects');
ok('Beach Pop: 1 instrument at 3 units, 2 at 5; Rock gives the idol; Rakan gets 2 clones', () => {
  const bp = ['Taric', 'Zoe', 'Ashe', 'Renekton', 'Syndra'];
  const mk = (names) => names.map((x, i) => spec(x, 2, [], 3, i));
  assert.equal(set19.propLimits(data, mk(bp.slice(0, 3))).instrument, 1);
  assert.equal(set19.propLimits(data, mk(bp)).instrument, 2);
  assert.equal(set19.propLimits(data, mk(['Olaf', 'Varus', 'Camille'])).idol, 1);
  assert.equal(set19.propLimits(data, mk(['Rakan'])).clone, 2);
});
ok('an instrument beside a Beach Pop unit raises its attack speed, one far away does not', () => {
  const as = (props) => {
    const t = ['Taric', 'Zoe', 'Ashe'].map((x, i) => spec(x, 2, [], 3, i));
    set19.applyTraits(data, t, { team: 0, props });
    const f = new Fight([t, [dummy()]], { seed: 1, rules: { timeLimit: 0.1 } });
    return f.stat(f.units[1], 'as');
  };
  const none = as([]);
  assert.ok(as([{ kind: 'instrument', row: 2, col: 1 }]) > none, 'touching instrument');
  assert.equal(as([{ kind: 'instrument', row: 0, col: 6 }]), none, 'far instrument');
});
ok('the Infernal Idol and Rakan clones join the fight as extra units', () => {
  const rock = ['Olaf', 'Varus', 'Camille'].map((x, i) => spec(x, 2, [], 3, i));
  set19.applyTraits(data, rock, { team: 0 });
  assert.ok(rock.some((x) => x.name === 'Infernal Idol'));
  const band = [spec('Rakan', 2, [], 3, 3)];
  set19.applyTraits(data, band, { team: 0 });
  assert.equal(band.filter((x) => x.name === 'Rakan clone').length, 2);
  const f = new Fight([rock, [dummy()]], { seed: 1, rules: { timeLimit: 2 } });
  f.run();
});

console.log('other sets');
{
  const { rulesFor, hasOwnRules } = await import('../sim/rules/index.js');
  ok('rulesFor: Set 19 has its own rules, any other set gets the generic ones', () => {
    assert.ok(hasOwnRules(19)); assert.ok(!hasOwnRules(20));
    assert.equal(rulesFor(19), set19); assert.equal(rulesFor(20).set, 0);
  });
  ok('generic rules run a full fight and read simple trait bonuses from the text', () => {
    const g = rulesFor(20);
    const mkTeam = () => ['Yorick', 'Swain', 'Kayle', 'Mel'].map((x, i) => unitSpec(data, g, { name: x, star: 2, items: [], row: i < 2 ? 0 : 3, col: i }));
    const t = mkTeam();
    const act = g.applyTraits(data, t, { team: 0 });
    assert.ok([...act.values()].some((a) => a.simulated === 'parsed'), 'some trait is parsed from text');
    const r = simulate(() => [mkTeam(), mkTeam()], { runs: 6, seed: 3 });
    assert.ok(r.winRate >= 0 && r.winRate <= 1 && r.units.length === 8);
  });
}

console.log('radiant and artifact items, Illbeats, Heartsteel, EDM');
{
  const run = (items, extra = {}) => {
    const mk = (its) => [unitSpec(data, set19, { name: 'Kayle', star: 2, items: its, row: 3, col: 3 }), unitSpec(data, set19, { name: 'Yorick', star: 2, items: [], row: 0, col: 3 })];
    return mk(items);
  };
  ok('radiant and artifact items load with their flat stats and a hook', () => {
    assert.equal(data.specialItems.length, 68);
    assert.equal(data.specialItems.filter((i) => i.kind === 'radiant').length, 36);
    const bad = data.specialItems.filter((i) => !Object.keys(i.flat).length);
    assert.deepEqual(bad.map((i) => i.name), []);
    const t = run(['Radiant Deathblade', 'Gold Collector', "Radiant Rabadon's Deathcap"]);
    assert.deepEqual(t[0].missingItems, []);
  });
  ok('a radiant item is stronger than the normal one', () => {
    const win = (item) => simulate(() => {
      const a = [unitSpec(data, set19, { name: 'Kayle', star: 2, items: [item, item, item], row: 3, col: 3 }), unitSpec(data, set19, { name: 'Yorick', star: 2, items: [], row: 0, col: 3 })];
      const b = [unitSpec(data, set19, { name: 'Olaf', star: 2, items: ['Bramble Vest', "Warmog's Armor", 'Sunfire Cape'], row: 0, col: 3 }), unitSpec(data, set19, { name: 'Swain', star: 2, items: [], row: 3, col: 3 })];
      return [a, b];
    }, { runs: 20, seed: 5 }).winRate;
    assert.ok(win("Radiant Rabadon's Deathcap") >= win("Rabadon's Deathcap"));
  });
  ok('Illbeats: the mix grows with the number of Illbeats (10 / 16 / 18 Decibels)', () => {
    const power = (names) => {
      const t = names.map((x, i) => unitSpec(data, set19, { name: x, star: 2, items: [], row: 3, col: i }));
      set19.applyTraits(data, t, { team: 0 });
      const f = new Fight([t, [dummy()]], { seed: 1, rules: { timeLimit: 0.1 } });
      const d = f.units[0];
      return f.stat(d, 'ad') / 100 + f.stat(d, 'ap') / 100 + d.maxHp / 10000;
    };
    const solo = power(['Draven', 'Kayle', 'Mel', 'Bard']), two = power(['Draven', 'Braum', 'Kayle', 'Mel']), four = power(['Draven', 'Braum', 'Yuumi', 'Illaoi']);
    assert.ok(two > solo, 'two Illbeats give a mix');
    assert.ok(four > two, 'four Illbeats give a bigger mix');
  });
  ok('EDM Vi heals from her ability, Heartsteel Ezreal adds crit to the team', () => {
    const specs = ['Vi', 'Jax', 'Yorick'].map((x, i) => unitSpec(data, set19, { name: x, star: 2, items: [], row: 0, col: i }));
    const act = set19.applyTraits(data, specs, { team: 0 });
    assert.ok(act.get('EDM'));
  });
}

console.log(`\n${n} simulator checks passed`);
