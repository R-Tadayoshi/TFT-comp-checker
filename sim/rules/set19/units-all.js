// Set 19 abilities, tier B: scripted from the ability text (METAsrc, build 19.1.0.6018196) with the shared helpers below.
// Simplifications are noted per unit; set-specific systems (Captivate, Heartsteel/EDM upgrades, Fame, Hype, gold/loot,
// player damage) are not simulated. Values are per star [1, 2, 3].
//
// Scaling words in the text:  AP -> x AP/100   AD -> x AD / base AD   AD/AP -> both   (nothing) -> flat.

const S = (u, v) => (Array.isArray(v) ? v[Math.min(2, u.star - 1)] * (u.star >= 4 ? 1.75 : 1) : v); // 4-star: about 1.75x the 3-star numbers (Neeko 155 -> 275, Lillia 270 -> 460 on the wiki)
const ap = (f, u) => f.stat(u, 'ap') / 100;
// Test switches for the validators (Node only). In the browser there is no process, so this is empty.
const ENV = (typeof process !== 'undefined' && process.env) || {};
const adr = (f, u) => (ENV.ADMODE === 'base' ? (u.base.ad > 0 ? f.stat(u, 'ad') / u.base.ad : 1) : f.stat(u, 'ad') / 100);
const scale = (f, u, k) => (k === 'AP' ? ap(f, u) : k === 'AD' ? adr(f, u) : k === 'ADAP' ? (ENV.ADMODE === 'base' ? ap(f, u) * adr(f, u) : 0.88 * adr(f, u) + 0.12 * ap(f, u)) : 1);
// Exact "X% AD + Y% AP" damage: the two parts add up (wiki texts).
const adap = (f, u, adVals, apVals) => S(u, adVals) * adr(f, u) + S(u, apVals) * ap(f, u);
const hitAA = (f, u, t, adVals, apVals, type = 'physical', opts = {}) => (t && t.alive ? f.damage(u, t, adap(f, u, adVals, apVals), type, { ability: true, ...opts }) : 0);
const hit = (f, u, t, vals, k, type = 'magic', opts = {}) => (t && t.alive ? f.damage(u, t, S(u, vals) * scale(f, u, k), type, { ability: true, ...opts }) : 0);
const raw = (f, u, t, amount, type = 'magic', opts = {}) => (t && t.alive ? f.damage(u, t, amount, type, { ability: true, ...opts }) : 0);
const near = (f, center, r, u) => f.within(center, r, f.enemies(u));
const others = (f, center, r, u, t) => near(f, center, r, u).filter((e) => e !== t);
const closest = (f, u, n, from = u) => f.enemies(u).sort((a, b) => f.dist(from, a) - f.dist(from, b)).slice(0, n);
const farthest = (f, u, maxR = 99) => f.enemies(u).filter((e) => f.dist(u, e) <= maxR).sort((a, b) => f.dist(u, b) - f.dist(u, a))[0];
const split = (f, u, list, total, type = 'magic', opts) => { const l = list.filter((e) => e.alive); for (const e of l) raw(f, u, e, total / l.length, type, opts); };
const healSelf = (f, u, vals, k = 'AP', pctMax = 0) => f.heal(u, u, S(u, vals) * scale(f, u, k) + u.maxHp * pctMax);
const shieldSelf = (f, u, vals, secs, pctMax = 0) => f.shield(u, u, S(u, vals) * ap(f, u) + u.maxHp * pctMax, secs);
const topDealer = (f, u) => f.enemies(u).reduce((a, b) => (!a || b.dealt.physical + b.dealt.magic + b.dealt.true > a.dealt.physical + a.dealt.magic + a.dealt.true ? b : a), null);
const lowestAlly = (f, u, withSelf = true) => f.allies(u, withSelf).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
const bestAlly = (f, u) => f.allies(u, false).sort((a, b) => (b.dealt.physical + b.dealt.magic) - (a.dealt.physical + a.dealt.magic) || f.stat(b, 'ad') - f.stat(a, 'ad'))[0] || u;
// Damage over time: `total` spread over `secs`, one tick per second.
const dot = (f, u, t, total, secs, type = 'magic') => { for (let s = 1; s <= secs; s++) f.after(s, () => raw(f, u, t, total / secs, type, { noAmp: false }), null); };
const noCast = (f, u) => { u.maxMana = 0; };
// "The next N attacks ..." helper: runs fn on each of the next N attacks.
const nextAttacks = (f, u, n, fn, onEnd) => {
  let left = n;
  const h = (f, u, t) => { if (left <= 0) return; left--; fn(f, u, t); if (left === 0) { u.hooks.attack = u.hooks.attack.filter((x) => x !== h); if (onEnd) onEnd(); } };
  f.on(u, 'attack', h);
};
const B = (o) => ({ tier: 'B', ...o });

export const unitsAll = {
  Karthus: B({ cast(f, u, t) { const d = hit(f, u, t, [440, 660, 1000], 'AP'); if (t && !t.alive) { const n = f.nearest(u); if (n) raw(f, u, n, S(u, [440, 660, 1000]) * ap(f, u) * 0.7); } void d; } }),

  Lulu: B({
    cast(f, u) {
      u.luluFlip = !u.luluFlip;
      if (u.luluFlip) { // Whimsy: decaying AS (counted at half) and on-hit damage on the strongest ally for 5 s
        const a = bestAlly(f, u);
        f.mod(a, { stat: 'as', add: S(u, [0.8, 0.9, 1.0]) * ap(f, u) * 0.5, until: f.time + 5 });
        const until = f.time + 5, dmg = S(u, [20, 30, 45]) * ap(f, u);
        f.on(a, 'hit', (f, a, tgt) => { if (f.time < until) raw(f, u, tgt, dmg); });
      } else { // Wild Growth
        const a = lowestAlly(f, u);
        const add = S(u, [175, 260, 395]) * ap(f, u);
        f.addMaxHp(a, add);
        for (let s = 1; s <= 5; s++) f.after(s, () => { for (const e of near(f, a, 1, u)) raw(f, u, e, S(u, [20, 30, 45]) * ap(f, u)); });
        f.after(5, () => { a.maxHp -= add; a.hp = Math.min(a.hp, a.maxHp); });
      }
    },
  }),

  Lucian: B({ cast(f, u, t) { for (let i = 0; i < 2; i++) hitAA(f, u, t, [90, 135, 205], [8, 12, 18]); } }),

  Elise: B({
    cast(f, u) {
      if (!u.spider) { u.spider = true; f.addMaxHp(u, S(u, [280, 330, 400]) * ap(f, u)); } else healSelf(f, u, [230, 300, 350]);
      const t = topDealer(f, u); if (!t) return;
      f.status(t, 'stun', 1.5); hit(f, u, t, [90, 135, 200], 'AP');
    },
  }),

  Kobuko: B({ cast(f, u) { for (let s = 1; s <= 8; s++) f.after(s, () => healSelf(f, u, [35, 45, 60], 'AP', 0.01), u); } }),

  Sett: B({
    install(f, u) { f.addMaxHp(u, u.maxHp * 0.3); }, // "30% more max Health from all sources" applied to start Health
    cast(f, u, t) { healSelf(f, u, [200, 210, 220], 'AP', 0.04); for (let i = 0; i < 2; i++) raw(f, u, t, u.maxHp * 0.07, 'physical'); },
  }),

  Taric: B({ cast(f, u) { shieldSelf(f, u, [275, 350, 500], 4); const a = f.allies(u, false).filter((x) => x.hp < x.maxHp && f.dist(u, x) <= 2).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (a) f.shield(u, a, S(u, [275, 350, 500]) * ap(f, u), 4); } }),

  Yunara: B({ cast(f, u) { if (u.orbs) return; u.orbs = true; f.on(u, 'hit', (f, u, t) => hitAA(f, u, t, [13, 20, 30], [3, 5, 7])); } }),

  // Simplified: the 3 arrows are added to each of the next 6 attacks instead of replacing them.
  Ashe: B({ cast(f, u) { f.mod(u, { stat: 'as', add: 0.5 * ap(f, u), until: f.time + 6 / Math.max(0.3, f.stat(u, 'as')) }); nextAttacks(f, u, 6, (f, u, t) => { for (let i = 0; i < 3; i++) hit(f, u, t, [35, 53, 80], 'AD', 'physical'); }); } }),

  Ezreal: B({ cast(f, u, t) { hitAA(f, u, t, [190, 285, 440], [30, 45, 70]); for (const e of others(f, t, 1, u, t)) hitAA(f, u, e, [63, 94, 145], [10, 15, 23]); } }),

  Gragas: B({
    cast(f, u) {
      // wiki: heals 2% max HP + 60/66/74% AP per second and deals 6% max HP + 60/66/74% AP bonus magic damage on attack for 5 s; both +12% for every 3-star K/DA ally
      const k = 1 + 0.12 * f.allies(u, false).filter((x) => x.star >= 3 && x.tags.has('K/DA')).length;
      u.gragasK = k;
      for (let s = 1; s <= 5; s++) f.after(s, () => healSelf(f, u, [56, 61, 68], 'AP', 0.02 * k), u);
      if (!u.gragasHook) { u.gragasHook = true; f.on(u, 'hit', (f, u, t) => { if (f.time < u.gragasUntil) raw(f, u, t, (S(u, [60, 80, 100]) * ap(f, u) + u.maxHp * 0.06) * u.gragasK); }); }
      u.gragasUntil = f.time + 5;
    },
  }),

  // Ring colours averaged: about +5% damage and 5% healing of damage dealt.
  Qiyana: B({ cast(f, u, t) { let d = hitAA(f, u, t, [210, 315, 475], [30, 45, 70], 'physical', { amp: 0.05 }); for (const e of others(f, t, 1, u, t)) d += hitAA(f, u, e, [105, 158, 238], [15, 22, 35], 'physical', { amp: 0.05 }); f.heal(u, u, d * 0.05); } }),

  Samira: B({ cast(f, u, t) { for (let i = 0; i < 10; i++) hitAA(f, u, t, [31, 47, 70], [4, 6, 9]); } }),

  'Renata Glasc': B({
    cast(f, u, t) {
      const per = S(u, [160, 240, 580]) * ap(f, u);
      if (t) dot(f, u, t, per * 2, 15);
      for (const e of others(f, t || u, 2, u, t).slice(0, 2)) dot(f, u, e, per, 15);
    },
  }),

  Renekton: B({ cast(f, u) { f.addMaxHp(u, S(u, [180, 230, 325]) * ap(f, u)); for (const e of near(f, u, 1, u)) raw(f, u, e, S(u, [100, 145, 240]) * adr(f, u) + u.maxHp * 0.08, 'physical'); } }),

  Kennen: B({
    install(f, u) {
      noCast(f, u);
      const m = { stat: 'flatReduction', add: 0, mult: 0, until: Infinity }; u.mods.push(m);
      f.every(u, 0.25, () => { m.add = S(u, [13, 16, 21]) * ap(f, u); }, { start: 0 });
      f.every(u, 1, () => { for (const e of near(f, u, 1, u)) hit(f, u, e, [12, 18, 30], 'AP'); });
    },
  }),

  Ziggs: B({
    install(f, u) { f.on(u, 'hit', (f, u, t) => hit(f, u, t, [40, 60, 90], 'AP')); },
    cast(f, u, t) { hit(f, u, t, [155, 235, 355], 'AP'); for (const e of others(f, t, 1, u, t)) hit(f, u, e, [70, 105, 160], 'AP'); },
  }),

  // Every 3rd attack is a rock (added on top of the attack) and grants 9% AP Attack Speed.
  Gnar: B({ install(f, u) { noCast(f, u); let n = 0; f.on(u, 'hit', (f, u, t) => { if (++n % 3) return; hit(f, u, t, [120, 180, 270], 'AD', 'physical'); f.mod(u, { stat: 'as', add: 0.09 * ap(f, u) }); }); } }),

  Tristana: B({ cast(f, u) { const list = closest(f, u, 3); list.forEach((e, i) => hitAA(f, u, e, i === list.length - 1 ? [250, 380, 570] : [125, 190, 285], i === list.length - 1 ? [30, 40, 60] : [15, 20, 30])); } }),

  "K'Sante": B({ cast(f, u, t) { shieldSelf(f, u, [550, 650, 800], 4); for (const e of [t, ...others(f, t, 1, u, t)]) if (e) f.status(e, 'stun', 1.25); hit(f, u, t, [150, 225, 360], 'AD', 'physical'); } }),

  "Kai'Sa": B({
    install(f, u) { let n = 0; f.on(u, 'hit', (f, u, t) => { if (++n % 3) return; for (let i = 0; i < 3; i++) hitAA(f, u, t, [35, 53, 85], [6, 9, 15]); }); },
    cast(f, u) { f.mod(u, { stat: 'as', add: 0.15 }); },
  }),

  Jax: B({ cast(f, u, t) { const d = hit(f, u, t, [200, 300, 480], 'AP'); f.heal(u, u, d * 0.2); f.mod(u, { stat: 'as', add: 0.15 }); } }),

  Malzahar: B({
    castTime: 2,
    cast(f, u, t) {
      for (let i = 1; i <= 4; i++) f.after(i * 0.5, () => {
        if (!t || !t.alive) return;
        raw(f, u, t, S(u, [260, 390, 625]) * ap(f, u) / 4);
        for (const e of near(f, t, 1, u)) { f.status(e, 'shred', 4, { pct: 0.3 }); hit(f, u, e, [36, 54, 86], 'AP'); }
      }, u);
    },
  }),

  Senna: B({
    cast(f, u, t) {
      if (!t) return;
      if (t.sennaMark) { t.sennaMark = false; hitAA(f, u, t, [175 * 1.5, 265 * 1.5, 450 * 1.5], [25 * 1.5, 35 * 1.5, 60 * 1.5]); f.mod(u, { stat: 'amp', add: 0.08 }); }
      else { t.sennaMark = true; hitAA(f, u, t, [175, 265, 450], [25, 35, 60]); }
    },
  }),

  Camille: B({
    install(f, u) { f.on(u, 'kill', (f, u) => { const n = f.nearest(u); if (n) hit(f, u, n, [90, 135, 210], 'AD', 'physical'); }); },
    cast(f, u, t) { hitAA(f, u, t, [180, 270, 450], [60, 90, 135]); for (const e of others(f, t, 1, u, t).slice(0, 2)) hitAA(f, u, e, [180, 270, 450], [60, 90, 135]); },
  }),

  Illaoi: B({ cast(f, u, t) { healSelf(f, u, [300, 350, 550]); hit(f, u, t, [120, 180, 270], 'AP'); for (const e of others(f, t, 1, u, t).slice(0, 1)) hit(f, u, e, [120, 180, 270], 'AP'); } }),

  Lillia: B({ cast(f, u, t) { healSelf(f, u, [305, 375, 575]); for (const e of near(f, t || u, 1, u)) { hit(f, u, e, [120, 180, 270], 'AP'); f.status(e, 'weaken', 5, { pct: 0.1 }); } } }),

  Varus: B({ cast(f, u, t) { hitAA(f, u, t, [245, 370, 590], [30, 45, 70]); for (const e of others(f, t, 1, u, t)) { hitAA(f, u, e, [122, 185, 295], [15, 22, 35]); f.status(e, 'slow', 4, { pct: 0.2 }); } if (t) f.status(t, 'slow', 4, { pct: 0.2 }); } }),

  Neeko: B({ cast(f, u, t) { for (let i = 0; i < 3; i++) { const k = hit(f, u, t, [70, 105, 155], 'AP'); if (t && !t.alive && k) f.mod(u, { stat: 'ap', add: 1 }); } } }),

  Zoe: B({ cast(f, u) { const t = farthest(f, u); hit(f, u, t, [470, 705, 1200], 'AP'); } }),

  Tibbers: B({
    install(f, u) {
      f.onHealthBelow(u, 0.3, () => {
        f.addMaxHp(u, S(u, [300, 500, 800]));
        f.mod(u, { stat: 'ad', add: 1 });
        f.mod(u, { stat: 'as', add: 1, until: f.time + 6 }); // 200% decaying over 6 s, counted as 100% for 6 s
      });
    },
    cast(f, u) { shieldSelf(f, u, [550, 650, 800], 4); },
  }),

  Draven: B({
    cast(f, u, t) {
      if (!t) return;
      hit(f, u, t, [155, 235, 370], 'AD', 'physical');
      const c = { r: t.r, c: t.c };
      for (let s = 1; s <= 3; s++) f.after(s, () => split(f, u, near(f, c, 1, u), adap(f, u, [125, 190, 300], [15, 25, 35]), 'physical'), u);
    },
  }),

  Viego: B({ cast(f, u, t) { f.after(0.5, () => { for (let i = 0; i < 10; i++) hitAA(f, u, t, [26, 40, 63], [3, 5, 7]); }, u); } }),

  Braum: B({ cast(f, u) { shieldSelf(f, u, [275, 325, 375], 4, 0.1); for (const e of near(f, u, 1, u)) { hit(f, u, e, [120, 180, 300], 'AP'); f.status(e, 'stun', 1.5); } } }),

  // The 2 empowered attacks: 5 bullets each; about 3 hit the target and 2 hit enemies next to it.
  Graves: B({
    cast(f, u) {
      f.mod(u, { stat: 'as', add: 1.25, until: f.time + 2 / Math.max(0.3, f.stat(u, 'as')) });
      nextAttacks(f, u, 2, (f, u, t) => {
        for (let i = 0; i < 3; i++) hitAA(f, u, t, [42, 63, 325], [5, 7, 35]);
        for (const e of others(f, t, 1, u, t).slice(0, 2)) hitAA(f, u, e, [42, 63, 325], [5, 7, 35]);
      });
    },
  }),

  Ahri: B({
    install(f, u) { u.foxfires = 6; },
    cast(f, u, t) {
      if (!t) return;
      if (u.flow) {
        hit(f, u, t, [235, 350, 2000], 'AP');
        const list = near(f, t, 2, u);
        for (let i = 0; i < u.foxfires; i++) hit(f, u, list[i % list.length], [28, 42, 400], 'AP');
      } else {
        for (let i = 0; i < u.foxfires; i++) hit(f, u, t, [28, 42, 400], 'AP');
      }
      u.foxfires = Math.min(14, u.foxfires + S(u, [2, 2, 4]));
      if (u.foxfires >= 14) u.flow = true;
    },
  }),

  'Akali (True Damage)': B({
    castTime: 1,
    cast(f, u, t) {
      f.mod(u, { stat: 'dur', add: 0.3, until: f.time + 1 });
      hit(f, u, t, [550, 835, 9999], 'AP', 'magic', { amp: t && /Tank/.test(t.role) ? 0.5 : 0 });
      f.after(1, () => { const c = t && t.alive ? t : f.nearest(u); if (c) split(f, u, near(f, c, 2, u), S(u, [560, 875, 9999]) * ap(f, u)); }, u);
    },
  }),

  Yuumi: B({
    cast(f, u, t) {
      if (!t) return;
      const d = hit(f, u, t, [195, 295, 1500], 'AP');
      t.yuumi = t.yuumi || { n: 0, sum: 0 };
      t.yuumi.n++; t.yuumi.sum += d;
      if (t.yuumi.n >= 5) {
        raw(f, u, t, t.yuumi.sum * 0.4);
        split(f, u, others(f, t, 2, u, t).slice(0, 4), t.yuumi.sum * 0.4);
        t.yuumi = { n: 0, sum: 0 };
      }
    },
  }),

  Shyvana: B({
    install(f, u) {
      f.onHealthBelow(u, u.star >= 3 ? 0.95 : 0.7, () => {
        u.dragon = true;
        f.addMaxHp(u, 250); // wiki: flat 250
        f.mod(u, { stat: 'as', add: S(u, [1.5, 1.5, 2.5]) });
        let n = 0;
        f.on(u, 'hit', (f, u, t) => { if (++n % 3) return; for (const e of near(f, t, 1, u)) hit(f, u, e, [100, 150, 3000], 'AP'); });
      });
    },
    cast(f, u) { shieldSelf(f, u, [350, 400, 1000], 4, 0.1); },
  }),

  Wukong: B({
    cast(f, u) {
      healSelf(f, u, [400, 500, 2000], 'AP', 0.08);
      const hitList = near(f, u, 2, u);
      for (const e of hitList) {
        hit(f, u, e, [30, 45, 2500], 'AD', 'physical');
        f.mod(e, { stat: 'armor', add: -5 }); f.mod(e, { stat: 'mr', add: -5 });
      }
      f.after(1, () => { f.mod(u, { stat: 'armor', add: 5 * hitList.length }); f.mod(u, { stat: 'mr', add: 5 * hitList.length }); }, u);
    },
  }),

  Alune: B({ cast(f, u, t) { if (!t) return; hit(f, u, t, [315, 475, 2250], 'AP'); split(f, u, near(f, t, 2, u), S(u, [340, 510, 2750]) * ap(f, u)); } }),

  Yone: B({
    castTime: 1.5,
    install(f, u) { f.on(u, 'hit', (f, u, t) => raw(f, u, t, f.stat(u, 'ad'), 'physical')); },
    cast(f, u, t) {
      const sc = () => Math.max(adr(f, u), ap(f, u));
      const list = [t, ...others(f, t, 1, u, t).slice(0, 2)].filter(Boolean);
      for (let i = 0; i < S(u, [10, 10, 30]); i++) raw(f, u, list[i % list.length], S(u, [42, 63, 350]) * sc(), 'physical');
      raw(f, u, t, S(u, [235, 350, 1500]) * sc(), 'physical');
    },
  }),

  'Lee Sin': B({
    castTime: 1,
    cast(f, u, t) {
      u.leeLen = (u.leeLen || 1) + 1;
      const moves = Math.min(u.leeLen, S(u, [2, 2, 99]) + (u.casts - 1));
      u.castUntil = f.time + 0.5 * moves; // every move of the combo takes about half a second, during which he cannot act
      // Celestial Punch on a marked target: the text says 400% bonus true damage but not 400% of what. GUESS: 100% of the punch (400% made Gu Feng comps far too strong against real results)
      // game data: PunchBonusPercent 4 = 400% of the punch as true damage when the target is already marked
      for (let i = 0; i < moves; i++) {
        const c = t && t.alive ? t : f.nearest(u); if (!c) return;
        const move = i % 3;
        if (move === 0) { const d = adap(f, u, [200, 320, 9900], [15, 20, 660]); raw(f, u, c, d, 'physical'); for (const e of others(f, c, 2, u, c)) raw(f, u, e, d * 0.4, 'physical'); }
        if (move === 1) { const d = adap(f, u, [200, 320, 9900], [15, 20, 660]) * 1.35; raw(f, u, c, d, 'physical'); f.status(c, 'stun', 1); for (const e of others(f, c, 1, u, c)) raw(f, u, e, d * 0.5, 'physical'); }
        if (move === 2) { const d = adap(f, u, [200, 320, 9900], [15, 20, 660]) * 2.25; const dealt = raw(f, u, c, d, 'physical'); if (c.leeMark) raw(f, u, c, dealt * Number(ENV.LEE_TRUE || 4), 'true'); c.leeMark = true; }
      }
    },
  }),

  'Miss Fortune': B({
    cast(f, u, t) {
      if (!t) return;
      const list = near(f, t, 2, u);
      for (let i = 0; i < 12; i++) { const e = list[i % list.length]; if (e && e.alive) raw(f, u, e, adap(f, u, [150, 225, 1337], [15, 25, 908]) * Math.max(0.2, 1 - 0.3 * i), 'physical'); }
    },
  }),

  Syndra: B({ cast(f, u, t) { hit(f, u, t, [350, 525, 850], 'AP'); const b = others(f, t || u, 2, u, t)[0]; hit(f, u, b, [110, 165, 265], 'AP'); } }),

  Pyke: B({
    cast(f, u, t) {
      hit(f, u, t, [320, 515, 4000], 'AD', 'physical');
      for (const e of others(f, t || u, 1, u, t)) hit(f, u, e, [100, 150, 800], 'AD', 'physical');
      const lim = S(u, [0.1, 0.1, 0.93]);
      for (const e of f.enemies(u)) if (e.hp < e.maxHp * lim && f.dist(u, e) <= 2) f.kill(e, u);
    },
  }),

  Aurora: B({
    cast(f, u, t) {
      if (!t) return;
      const line = [t, ...others(f, t, 1, u, t)];
      const top2 = line.slice().sort((a, b) => b.hp - a.hp).slice(0, 2);
      for (const e of line) hit(f, u, e, top2.includes(e) ? [320, 480, 2000] : [95, 145, 1500], 'AP');
    },
  }),

  Zeri: B({ castTime: 1, cast(f, u, t) { for (let i = 0; i < 6; i++) f.after(i * 0.15, () => { const c = t && t.alive ? t : f.nearest(u); hitAA(f, u, c, [125, 190, 1000], [30, 45, 500], 'physical', { armorPen: 0.35 }); }, u); } }),

  // Beat Master: at 50% Health Rell mounts and heals to full over 1.5 s; Rhythm Blaster while unmounted, Metal Pony Club mounted.
  Rell: B({
    install(f, u) {
      f.onHealthBelow(u, 0.5, () => {
        u.rellMounted = true;
        for (let i = 1; i <= 3; i++) f.after(i * 0.5, () => f.heal(u, u, (u.maxHp - u.hp) / (4 - i)), u);
        u.maxMana = Math.round(u.maxMana * 0.6); // GUESS: "reduced max Mana" = 40% less
      });
    },
    cast(f, u, t) {
      if (!u.rellMounted) {
        shieldSelf(f, u, [650, 800, 2000], 4);
        for (let s = 1; s <= 4; s++) f.after(s, () => { for (const e of near(f, u, 2, u)) hit(f, u, e, [104, 156, 1950], '', 'magic'); }, u);
      } else if (t) {
        hit(f, u, t, [125, 187, 39000], '', 'magic');
        split(f, u, near(f, t, 2, u), S(u, [187, 281, 39000]));
      }
    },
  }),

  // Mana 4 = attacks: violins on every attack, every 4th attack empowered. Bonus AS -> AD conversion not simulated.
  Jhin: B({
    install(f, u) {
      noCast(f, u);
      let n = 0;
      f.on(u, 'hit', (f, u, t) => {
        hit(f, u, t, [25, 38, 124], 'AD', 'physical');
        if (++n % 4 === 0) hitAA(f, u, t, [80, 120, 744], [14, 21, 104]);
      });
    },
  }),

  Zac: B({
    castTime: 2,
    cast(f, u, t) {
      f.mod(u, { stat: 'dur', add: S(u, [0.15, 0.15, 0.5]), until: f.time + 2 });
      healSelf(f, u, [475, 525, 2500], 'AP', 0.12);
      f.after(2, () => { const c = t && t.alive ? t : f.nearest(u); if (!c) return; for (const e of near(f, c, 1, u)) { hit(f, u, e, [250, 375, 3500], 'AP'); f.status(e, 'stun', 0.5); } }, u);
    },
  }),

  Vayne: B({
    install(f, u) {
      let ready = 0;
      const tumble = () => { if (f.time < ready) return; ready = f.time + 4; f.mod(u, { stat: 'dur', add: 0.4 * ap(f, u), until: f.time + 2 }); };
      f.on(u, 'damaged', (f, u, src, info) => { if (info.attack) tumble(); });
      f.on(u, 'cast', tumble);
    },
    cast(f, u) { nextAttacks(f, u, 3, (f, u, t) => { hit(f, u, t, [175, 265, 2400], 'AD', 'physical'); raw(f, u, t, t.maxHp * S(u, [0.015, 0.025, 0.2]), 'true'); }); },
  }),

  'Twisted Fate': B({
    cast(f, u) {
      f.mod(u, { stat: 'as', add: 1, until: f.time + 5 / Math.max(0.3, f.stat(u, 'as')) });
      nextAttacks(f, u, 5, (f, u, t) => { hit(f, u, t, [110, 165, 2000], 'AP'); for (const e of others(f, t, 2, u, t).slice(0, 2)) hit(f, u, e, [30, 45, 1000], 'AP'); });
    },
  }),

  Rakan: B({ cast(f, u, t) { if (!t) return; const list = near(f, t, 1, u); for (let i = 0; i < S(u, [8, 8, 32]); i++) hit(f, u, list[i % list.length], [115, 190, 2400], 'AP'); for (const e of near(f, u, 2, u)) f.status(e, 'stun', 0.5); } }),

  Garen: B({ cast(f, u, t) { healSelf(f, u, [350, 400, 2400], 'AP', 0.10); for (const e of [t, ...others(f, t || u, 1, u, t).slice(0, 2)]) if (e) { hit(f, u, e, [70, 105, 2800], 'AD', 'physical'); f.status(e, 'weaken', 4, { pct: 0.1 }); } } }),

  Xayah: B({ cast(f, u, t) { for (let i = 0; i < 30; i++) { const c = t && t.alive ? t : f.nearest(u); if (!c) return; hitAA(f, u, c, [23, 35, 150], [3, 5, 16]); f.mod(c, { stat: 'armor', add: -1 }); } } }),

  'Dr. Mundo': B({
    install(f, u) {
      f.on(u, 'combatStart', () => { if (u.maxHp >= 3000) { u.pumped = true; f.addMaxHp(u, u.maxHp * S(u, [0.25, 0.25, 3])); } });
      f.on(u, 'hit', (f, u, t) => { if (u.pumped) raw(f, u, t, S(u, [50, 75, 1000]) + u.maxHp * S(u, [0.03, 0.03, 1])); });
    },
    cast(f, u) {
      const secs = 5;
      for (let s = 1; s <= secs; s++) f.after(s, () => {
        f.heal(u, u, (S(u, [425, 475, 3000]) + u.maxHp * 0.1) / secs);
        for (const e of near(f, u, 2, u)) raw(f, u, e, S(u, [12, 16, 50]) * ap(f, u) + u.maxHp * 0.01);
      }, u);
    },
  }),

  Annie: B({ cast(f, u, t) { shieldSelf(f, u, [325, 375, 525], 4); for (const e of near(f, t || u, 1, u)) { hit(f, u, e, [325, 375, 525], 'AP'); f.status(e, 'burn', 4, { pct: 0.01, source: u }); f.status(e, 'wound', 4, { pct: 0.33 }); } } }),

  Gwen: B({
    install(f, u) { f.on(u, 'hit', (f, u, t) => { hit(f, u, t, [60, 90, 1000], 'AP'); for (const e of others(f, t, 1, u, t).slice(0, 2)) hit(f, u, e, [22, 35, 500], 'AP'); }); },
    cast(f, u, t) {
      f.after(0.75, () => {
        const c = t && t.alive ? t : f.nearest(u); if (!c) return;
        const row = f.enemies(u).filter((e) => e.r === c.r);
        for (const e of row) hit(f, u, e, [90, 135, 4000], 'AP');
        split(f, u, row, S(u, [870, 1375, 8000]) * ap(f, u));
        if (row.length <= 1) f.gainMana(u, S(u, [50, 50, 200]));
      }, u);
    },
  }),

  Vladimir: B({
    install(f, u) { f.mod(u, { stat: 'omni', add: S(u, [0.3, 0.3, 1]) }); },
    cast(f, u) {
      for (const e of closest(f, u, 3)) hit(f, u, e, [120, 180, 999], 'AP');
      if (u.casts % S(u, [5, 5, 1]) === 0) { const c = u.target || f.nearest(u); if (c) for (const e of f.enemies(u)) raw(f, u, e, S(u, [400, 640, 9999]) * ap(f, u) * Math.max(0, 1 - 0.1 * f.dist(c, e))); }
    },
  }),

  Yasuo: B({
    cast(f, u, t) {
      for (const e of [t, ...others(f, t || u, 1, u, t).slice(0, 1)]) hit(f, u, e, [180, 270, 1400], 'AD', 'physical'); // line of enemies
      if (u.casts % 3 === 0 && t && t.alive) {
        f.status(t, 'stun', 1); hit(f, u, t, [400, 600, 2500], 'AD', 'physical');
        for (const e of near(f, t, 1, u)) hitAA(f, u, e, [180, 270, 2000], [30, 45, 200]);
      }
    },
  }),

  Janna: B({
    cast(f, u) {
      for (const e of closest(f, u, 3)) hit(f, u, e, [155, 250, 9999], 'AP');
      if (u.casts === S(u, [4, 4, 1])) { const per = S(u, [1950, 3000, 9000]) * ap(f, u) / 45; f.every(u, 1, () => { for (const e of f.enemies(u)) raw(f, u, e, per); }); }
    },
  }),

  Vi: B({
    castTime: 2, // the fists slam 5 times while she holds the shield for 2 s
    cast(f, u, t) {
      shieldSelf(f, u, [300, 400, 500], 2);
      for (const a of f.allies(u, false).sort((a, b) => f.dist(u, a) - f.dist(u, b)).slice(0, S(u, [2, 2, 10]))) f.shield(u, a, S(u, [125, 165, 215]) * ap(f, u), 4);
      for (let i = 0; i < S(u, [5, 5, 40]); i++) { const c = t && t.alive ? t : f.nearest(u); if (!c) return; hit(f, u, c, [130, 200, 1000], 'AD', 'physical'); for (const e of others(f, c, 2, u, c)) hit(f, u, e, [35, 55, 400], 'AD', 'physical'); }
    },
  }),

  Taliyah: B({
    cast(f, u, t) {
      if (u.casts % S(u, [3, 3, 1]) === 0) { for (const e of [t, ...others(f, t || u, 1, u, t)]) if (e) { raw(f, u, e, S(u, [160, 240, 2000]) * ap(f, u) + e.maxHp * S(u, [0.03, 0.04, 0.5]) * ap(f, u)); f.status(e, 'stun', 0.5); } }
      else for (let i = 0; i < 3; i++) hit(f, u, t, [200, 300, 2000], 'AP');
    },
  }),

  Jinx: B({
    castTime: 1,
    cast(f, u, t) {
      const bonusAs = f.stat(u, 'as') / u.base.as - 1;
      const n = 16 + Math.floor(Math.max(0, bonusAs) / 0.35);
      const list = t ? near(f, t, 2, u) : closest(f, u, 3);
      for (let i = 0; i < n; i++) hitAA(f, u, list[i % list.length], [43, 65, 350], [6, 9, 30]);
    },
  }),

  // Beats: about 2.5 per attack, the strikes use the Beats gathered since the last cast (max 15).
  Smeech: B({
    install(f, u) {
      noCast(f, u);
      u.beats = 0;
      f.on(u, 'attack', () => { u.beats = Math.min(15, u.beats + S(u, [2.5, 2.5, 7])); });
      f.every(u, 4, () => {
        const t = u.target || f.nearest(u); if (!t) return;
        u.casts++;
        f.shield(u, u, S(u, [250, 375, 40000]) * ap(f, u), S(u, [3, 3, 10]));
        for (const e of near(f, u, 2, u)) hit(f, u, e, [225, 350, 4000], 'AD', 'physical');
        for (let i = 0; i < 4; i++) raw(f, u, t, (S(u, [200, 300, 2600]) + S(u, [10, 15, 350]) * u.beats) * adr(f, u), 'physical');
        u.beats = 0;
      });
    },
  }),

  Briar: B({
    cast(f, u) {
      healSelf(f, u, [80, 120, 160]);
      const t = farthest(f, u, 3) || f.nearest(u); if (!t) return;
      u.target = t;
      for (const e of near(f, t, 1, u)) hit(f, u, e, [95, 145, 230], 'AD', 'physical');
      f.mod(u, { stat: 'as', add: 2, until: f.time + 3 / Math.max(0.3, f.stat(u, 'as')) });
      nextAttacks(f, u, 3, (f, u, x) => hit(f, u, x, [80, 120, 190], 'AD', 'physical'));
    },
  }),

  Nidalee: B({
    cast(f, u, t) {
      // Mariachi: Cougar form (Pounce Party) when casting above 75% Health, otherwise Dance of Life.
      const cougar = u.hp > u.maxHp * 0.75;
      if (!cougar) {
        healSelf(f, u, [325, 500, 2000]);
        hit(f, u, t, [360, 540, 3000], 'AP');
        if (t) f.after(0.5, () => { for (let i = 0; i < 3; i++) for (const e of near(f, t, 1, u)) hit(f, u, e, [80, 120, 500], 'AP'); }, u);
      } else {
        for (let i = 0; i < S(u, [4, 4, 99]); i++) { const c = u.target && u.target.alive ? u.target : f.nearest(u); if (!c) return; raw(f, u, c, S(u, [140, 210, 2000]) * ap(f, u) * (1 + S(u, [0.4, 0.4, 0.75]) * i)); }
      }
    },
  }),

  Aphelios: B({
    install(f, u) {
      u.chakrams = 0; let n = 0;
      f.on(u, 'hit', (f, u, t) => {
        if (++n % 4 === 0 && u.chakrams < 15) { u.chakrams++; if (u.chakrams === 15) { f.mod(u, { stat: 'ad', add: S(u, [0.3, 0.3, 5]) }); f.status(u, 'infiniteRange', 999); } }
        raw(f, u, t, S(u, [9, 14, 200]) * u.chakrams * adr(f, u), 'physical');
      });
    },
    cast(f, u) {
      const three = closest(f, u, 3);
      for (const e of three) hit(f, u, e, [340, 510, 3300], 'ADAP', 'physical');
      const pool = f.enemies(u).filter((e) => three.some((x) => f.dist(x, e) <= 2));
      for (let i = 0; i < 16 && pool.length; i++) hit(f, u, pool[i % pool.length], [51, 76.5, 3300], 'ADAP', 'physical');
      f.mod(u, { stat: 'as', add: 0.75, until: f.time + 4 });
    },
  }),

  Teemo: B({
    install(f, u) {
      f.on(u, 'hit', (f, u, t) => { if ((t.viral || 0) > f.time) return; t.viral = f.time + 15; dot(f, u, t, S(u, [85, 130, 1337]) * ap(f, u), 15); });
    },
    cast(f, u, t) {
      if (!t) return;
      for (const e of near(f, t, 3, u)) {
        raw(f, u, e, S(u, [460, 725, 13337]) * ap(f, u) * Math.max(0, 1 - 0.2 * f.dist(t, e)));
        if ((e.viral || 0) <= f.time) { e.viral = f.time + 15; dot(f, u, e, S(u, [85, 130, 1337]) * ap(f, u), 15); }
      }
    },
  }),

  Katarina: B({ cast(f, u, t) { for (const e of near(f, u, 1, u)) hit(f, u, e, [120, 180, 285], 'AP'); hit(f, u, t, [240, 360, 610], 'AP'); } }),

  Kayn: B({ cast(f, u, t) { for (const e of [t, ...others(f, t || u, 1, u, t).slice(0, 1)]) hitAA(f, u, e, [105, 160, 240], [15, 25, 45]); } }),

  Lux: B({ cast(f, u, t) { hit(f, u, t, [300, 450, 675], 'AP'); const o = others(f, t || u, 2, u, t)[0]; hit(f, u, o, [160, 240, 360], 'AP'); for (const e of [t, o]) if (e && !e.alive) f.gainMana(u, 8); } }),

  Nasus: B({
    cast(f, u) {
      const c = { r: u.r, c: u.c };
      for (let s = 1; s <= 5; s++) f.after(s, () => {
        healSelf(f, u, [100, 130, 225]);
        for (const a of f.allies(u, false).filter((a) => f.dist(c, a) <= 2)) f.heal(u, a, S(u, [20, 30, 50]) * ap(f, u));
        for (const e of near(f, c, 2, u)) hit(f, u, e, [30, 45, 70], 'AP');
      }, u);
    },
  }),

  Seraphine: B({ castTime: 1, cast(f, u, t) {
    // wiki: 550/825/1160 over 2.5 s. Rising Star (after the player 3-stars a champion): 6 bonus notes of 20/30/45. Superstar: a high note at every enemy, 45/68/100.
    // GUESS: Rising Star when an ally is 3-star, Superstar when 3 allies are (the text only says "after 3-starring N champions").
    const threes = f.allies(u, true).filter((x) => x.star >= 3 && !x.summon).length;
    const per = S(u, [550, 825, 1160]) / 5;
    for (let i = 1; i <= 5; i++) f.after(i * 0.5, () => { const c = t && t.alive ? t : f.nearest(u); hit(f, u, c, [per, per, per], 'AP'); }, u);
    if (threes >= 1) for (let i = 0; i < 6; i++) { const c = near(f, u, 4, u)[i % 3]; hit(f, u, c, [20, 30, 45], 'AP'); }
    if (threes >= 3) for (const e of f.enemies(u)) hit(f, u, e, [45, 68, 100], 'AP');
  } }),

  Amumu: B({ cast(f, u) { healSelf(f, u, [450, 575, 725]); for (const e of closest(f, u, 4)) { hit(f, u, e, [100, 150, 240], 'AP'); f.status(e, 'stun', 1.25); } } }),

  Ekko: B({
    install(f, u) { u.rewind = 0; f.on(u, 'damaged', (f, u, src, info) => { u.rewind += info.amount * 0.3; }); f.every(u, 1, () => { u.rewind *= 0.75; }); },
    cast(f, u, t) { f.heal(u, u, u.rewind + S(u, [125, 150, 200]) * ap(f, u)); u.rewind = 0; hit(f, u, t, [230, 345, 675], 'AP'); },
  }),

  // Teleport behind the target at combat start is not simulated; the 15 s enshroud is counted as 50% Durability.
  Evelynn: B({
    install(f, u) { f.on(u, 'combatStart', () => { if (f.allies(u, false).length >= 3) { f.mod(u, { stat: 'dur', add: 0.5, until: 15 }); f.status(u, 'untargetable', 15); } }); }, // enshrouded for 15 s: untargetable to attacks
    cast(f, u, t) { hit(f, u, t, [230, 345, 550], 'AP', 'magic', { mrPen: 0.4 }); for (const e of others(f, t || u, 1, u, t)) hit(f, u, e, [90, 135, 215], 'AP', 'magic', { mrPen: 0.4 }); },
  }),

  Alistar: B({
    cast(f, u, t) {
      f.heal(u, u, S(u, [285, 320, 2000]) * ap(f, u) * (1 + (1 - u.hp / u.maxHp)));
      if (!t) return;
      for (const e of near(f, t, 3, u)) { f.status(e, 'stun', 1.5); hit(f, u, e, [100, 150, 2500], 'AP'); } // wiki: within 3 hexes, 1.5 s
    },
  }),

  Leona: B({ cast(f, u) { shieldSelf(f, u, [600, 750, 2000], 4); const list = near(f, u, 3, u); for (let i = 0; i < S(u, [7, 7, 25]) && list.length; i++) { const e = list[i % list.length]; hit(f, u, e, [50, 75, 1500], 'AP'); f.mod(e, { stat: 'mr', add: -4 }); } } }),

  Locke: B({
    install(f, u) {
      f.on(u, 'hit', (f, u, t) => hit(f, u, t, [50, 75, 500], 'AP'));
      f.on(u, 'ampVs', (f, u, t) => 0.15 * ((t.lockeMarks || 0)));
    },
    cast(f, u) {
      const t = farthest(f, u, 4) || f.nearest(u); if (!t) return;
      for (let i = 0; i < 3; i++) { hit(f, u, t, [15, 22, 400], 'AP'); t.lockeMarks = (t.lockeMarks || 0) + 1; }
      u.target = t;
      hit(f, u, t, [125, 185, 2500], 'AP');
    },
  }),

  Thresh: B({
    cast(f, u) {
      healSelf(f, u, [320, 440, 2000]);
      f.mod(u, { stat: 'dur', add: 0.15, until: f.time + 3 });
      const list = closest(f, u, 3);
      for (let s = 1; s <= 3; s++) f.after(s, () => { for (const e of list) if (e.alive) { const d = S(u, [50, 75, 1000]) * ap(f, u) / 3; e.maxHp -= d; e.hp = Math.min(e.hp, e.maxHp); if (e.hp <= 0) f.kill(e, u); f.addMaxHp(u, d); } }, u);
    },
  }),

  'Baron Nashor': B({
    cast(f, u) {
      const all = f.enemies(u);
      for (const e of all) f.status(e, 'stun', 1);
      split(f, u, all, S(u, [550, 825, 2475]) * adr(f, u), 'physical');
      split(f, u, all, S(u, [650, 1000, 3000]) * ap(f, u));
      for (let i = 0; i < 32; i++) { const e = all[i % all.length]; if (e) hit(f, u, e, [35, 55, 250], 'AD', 'physical'); }
    },
  }),

  Sona: B({
    install(f, u) {
      f.mod(u, { stat: 'ad', mult: -1 }); // cannot attack: attacks deal nothing and give no mana
      f.mod(u, { stat: 'manaPerAttack', add: -10 });
      f.on(u, 'combatStart', () => f.status(u, 'unstoppable', 999));
      f.every(u, 3, () => {
        f.gainMana(u, S(u, [30, 30, 100]));
        for (const e of closest(f, u, S(u, [3, 3, 10]))) hit(f, u, e, [120, 180, 1000], 'AP');
        for (const a of f.allies(u, false).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, S(u, [2, 2, 5]))) f.shield(u, a, S(u, [40, 65, 9999]) * ap(f, u), S(u, [3, 3, 10]));
      });
    },
    cast(f, u) {
      const all = f.enemies(u);
      split(f, u, all, S(u, [1500, 2400, 9999999]) * ap(f, u));
      for (const e of all) f.status(e, 'stun', S(u, [2, 2, 30]));
      const allies = f.allies(u); for (const a of allies) f.shield(u, a, S(u, [250, 450, 99999]) * ap(f, u) / allies.length, S(u, [5, 5, 10]));
    },
  }),

  Mordekaiser: B({
    cast(f, u, t) {
      f.mod(u, { stat: 'dur', add: 0.4, until: f.time + 1 });
      for (const e of [t, ...others(f, t || u, 1, u, t)]) if (e) hit(f, u, e, [100, 150, 800], 'AP');
      for (const e of closest(f, u, 4)) f.status(e, 'vulnerable', 99, { pct: 0.25 });
      if (!u.mordeForm) {
        u.mordeForm = true;
        f.mod(u, { stat: 'omni', add: 0.2 }); f.mod(u, { stat: 'range', add: 1 }); f.mod(u, { stat: 'ad', mult: -1 });
        f.on(u, 'hit', (f, u, x) => { hit(f, u, x, [315, 500, 3000], 'AP'); for (const e of others(f, x, 2, u, x)) hit(f, u, e, [70, 105, 1500], 'AP'); });
      }
    },
  }),

  'Akali (K/DA)': B({
    // game data (MetaTFT/PBE) and wiki: skateboard 70/105 % AD + 10/15 % AP (Calc1), paint = 10% vulnerable;
    // every 3rd cast ignites ALL painted enemies for 325% of Calc1 (her damage value, not the damage they took)
    cast(f, u, t) {
      u.paint = u.paint || new Set();
      for (const e of [t, ...others(f, t || u, 1, u, t).slice(0, 2)]) if (e) { raw(f, u, e, adap(f, u, [70, 105, 5000], [10, 15, 999]), 'physical'); u.paint.add(e); f.status(e, 'vulnerable', 99, { pct: 0.1 }); }
      if (u.casts % 3 === 0) { const d = adap(f, u, [70, 105, 5000], [10, 15, 999]) * 3.25; for (const e of u.paint) if (e.alive) raw(f, u, e, d, 'physical'); }
    },
  }),

  // The disco ball rolls around Nunu: every 1.5 s it hits the enemies next to him.
  'Nunu & Willump': B({
    install(f, u) {
      f.mod(u, { stat: 'manaRegen', add: S(u, [10, 10, 40]) });
      u.ball = 1;
      f.every(u, 1.5, () => { for (const e of near(f, u, 1, u)) raw(f, u, e, S(u, [120, 180, 1500]) * ap(f, u) * u.ball); });
    },
    cast(f, u) { u.ball += S(u, [0.3, 0.3, 2]); },
  }),
};
