import { loadData } from './loader.js';
import { computeStats, scoreOf, guessMode, MODES } from './engine.js';
import { applyTraits } from './traits.js';
import { loadRealStats, context as realContext, itemRows as realRows, enoughData, conditional, buildsWith, mainRole, confidence } from './realstats.js';
import { loadBoards, fightAll, itemEffects, searchLayout, diagnose, suggestChanges } from './simpanel.js';
import { ROWS as BROWS, COLS, SIZE, firstFree } from './board.js';

/* ───────────── tiny DOM helpers ───────────── */

const $ = (s, r = document) => r.querySelector(s);

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
}
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}

const f0 = (v) => Math.round(v).toLocaleString('en-US');
const f1 = (v) => (Math.round(v * 10) / 10).toLocaleString('en-US');
const f2 = (v) => v.toFixed(2);
const pct = (v, d = 0) => (v * 100).toFixed(d) + '%';
const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
const signed = (v, fmt) => sign(v) + fmt(Math.abs(v));

function pic(url, label, size = 44, cls = '') {
  const w = h('span', { class: ('pic ' + cls).trim(), '--s': size + 'px' });
  const fallback = () => {
    w.classList.add('noimg');
    w.replaceChildren(String(label).replace(/\(.*\)/, '').trim().slice(0, 2));
  };
  if (!url) { fallback(); return w; }
  const img = h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', fallback);
  w.append(img);
  return w;
}

// A focusable div that acts like a button (draggable buttons do not drag in Firefox).
function press(el, fn) {
  el.addEventListener('click', fn);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } });
  return el;
}

/* ───────────── state ───────────── */

const MAX_ITEMS = 3;
const KEY = 'tft-comp-lab:v1';

const S = {
  data: null, champ: {}, item: {}, trait: {}, comp: {},
  team: [], cap: 9,
  ref: null,                 // unit shown in the item lab: { id, star, items[], mode? }
  edit: 'A', slot: 0, B: [], compare: false,
  sort: 'score', sortTouched: false, real: null, itemQ: '', have: {}, showAll: false,
  filters: { q: '', cost: 0, trait: '' },
  builds: null, computing: false,
  rules: {}, tinfo: null, traitsOn: true,
};
let dragging = null; // { kind: 'pool' | 'unit', id }

/* ───────────── persistence & share link ───────────── */

function encodeHash() {
  const c = S.team
    .map((u) => [u.id, u.star, u.items.join('+'), u.mode || '', u.pos ?? ''].map(encodeURIComponent).join('~'))
    .join(',');
  return `n=${S.cap}&c=${c}`;
}

function decodeHash(hash) {
  const out = { cap: null, team: [] };
  for (const part of hash.replace(/^#/, '').split('&')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i), v = part.slice(i + 1);
    if (k === 'n') out.cap = Number(v) || null;
    if (k === 'c' && v) {
      for (const unit of v.split(',')) {
        const [id, star, items, mode, pos] = unit.split('~').map((s) => decodeURIComponent(s || ''));
        out.team.push({ id, star: Number(star) || 2, items: items ? items.split('+') : [], mode: mode || undefined, pos: pos === '' || pos == null ? undefined : Number(pos) });
      }
    }
  }
  return out;
}

// Units only. Items are left empty on purpose: the Item lab is what recommends them.
const MY_COMPS = {
  kayle: { cap: 9, units: ['Yorick', 'Locke', 'Swain', 'Galio', 'Kayle', 'Mel', 'Bard', 'Olaf'] },
  zeri: { cap: 9, units: ['Galio', 'Smeech', 'Leona', 'Vi', 'Dr. Mundo', 'Jax', 'Nunu & Willump', 'Bard', 'Zeri'] },
};
function loadMyComp(key) {
  const def = MY_COMPS[key];
  if (!def) return;
  const byName = (list, n) => Object.values(list).find((x) => x.name === n);
  const team = def.units.map((n) => { const c = byName(S.champ, n); return c ? { id: c.id, star: n === 'Kayle' ? 3 : 2, items: [] } : null; }).filter(Boolean);
  S.team = cleanTeam(team);
  S.cap = Math.max(def.cap, S.team.length);
  S.ref = S.team.find((u) => u.id === (byName(S.champ, key === 'kayle' ? 'Kayle' : 'Zeri') || {}).id) || S.team[0] || S.ref;
  persist();
  render();
}

function cleanTeam(list) {
  const seen = new Set();
  const out = [];
  for (const u of list) {
    if (!S.champ[u.id] || seen.has(u.id)) continue;
    seen.add(u.id);
    out.push({
      id: u.id,
      star: Math.min(3, Math.max(1, u.star | 0 || 2)),
      items: (u.items || []).filter((id) => S.item[id]).filter((id, i, a) => a.indexOf(id) === i).slice(0, MAX_ITEMS),
      mode: MODES[u.mode] ? u.mode : undefined,
      pos: Number.isInteger(u.pos) && u.pos >= 0 && u.pos < SIZE ? u.pos : undefined,
    });
  }
  // keep valid, unique hexes; everyone else goes to the first free hex
  const taken = new Set();
  for (const u of out) { if (u.pos != null && !taken.has(u.pos)) taken.add(u.pos); else u.pos = undefined; }
  for (const u of out) if (u.pos == null) { u.pos = firstFree(taken); taken.add(u.pos); }
  return out;
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ set: S.data.meta.set, cap: S.cap, team: S.team, traitsOn: S.traitsOn }));
  } catch { /* private mode: fine */ }
  history.replaceState(null, '', '#' + encodeHash());
}

function restore() {
  try { const pref = JSON.parse(localStorage.getItem(KEY) || 'null'); if (pref && pref.traitsOn === false) S.traitsOn = false; } catch { /* ignore */ }
  const fromHash = decodeHash(location.hash);
  if (fromHash.team.length) {
    S.team = cleanTeam(fromHash.team);
    if (fromHash.cap) S.cap = fromHash.cap;
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && saved.set === S.data.meta.set) {
        S.team = cleanTeam(saved.team || []);
        if (saved.cap) S.cap = saved.cap;
      }
    } catch { /* ignore */ }
  }
  S.cap = Math.min(12, Math.max(1, S.cap));
  if (S.team.length > S.cap) S.cap = Math.min(12, S.team.length);
}

/* ───────────── actions ───────────── */

let toastTimer;
function flash(msg) {
  let t = $('#toast');
  if (!t) { t = h('div', { id: 'toast', class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function inspect(ref) {
  S.ref = ref;
  S.edit = 'A';
  S.slot = Math.min(ref.items.length, MAX_ITEMS - 1);
  S.B = [];
  S.builds = null;
  render();
}

function usedPositions() { return new Set(S.team.map((u) => u.pos)); }

// Put a unit on a hex; whoever stands there swaps to the hex it leaves.
function place(u, pos) {
  const other = S.team.find((x) => x !== u && x.pos === pos);
  if (other) other.pos = u.pos;
  u.pos = pos;
}

function moveUnit(u, pos) {
  if (u.pos === pos) return;
  place(u, pos);
  persist();
  render();
}

function addUnit(id, pos) {
  const existing = S.team.find((u) => u.id === id);
  if (existing) { if (pos != null) { place(existing, pos); persist(); } return inspect(existing); }
  if (S.team.length >= S.cap) return flash(`Team is full (${S.cap}). Raise the team size or remove a unit.`);
  const u = { id, star: 2, items: [] };
  if (pos != null) {
    const other = S.team.find((x) => x.pos === pos);
    if (other) other.pos = firstFree(new Set([...usedPositions(), pos]));
    u.pos = pos;
  } else {
    u.pos = firstFree(usedPositions());
  }
  S.team.push(u);
  persist();
  inspect(u);
}

function removeUnit(u) {
  S.team = S.team.filter((x) => x !== u);
  if (S.ref === u) S.ref = { id: u.id, star: u.star, items: [...u.items], mode: u.mode };
  persist();
  render();
}

function currentArr() { return S.edit === 'A' ? S.ref.items : S.B; }



/* ───────────── pool ───────────── */

function renderPool() {
  const { q, cost, trait } = S.filters;
  const needle = q.trim().toLowerCase();
  const inTeam = new Set(S.team.map((u) => u.id));
  const list = S.data.champions.filter(
    (c) =>
      (!cost || c.cost === cost) &&
      (!trait || c.traits.includes(trait)) &&
      (!needle || c.name.toLowerCase().includes(needle) || c.traits.some((t) => t.toLowerCase().includes(needle))),
  );
  const grid = $('#pool-grid');
  grid.replaceChildren(
    ...list.map((c) =>
      press(h('div', {
        class: `tile c${c.cost}` + (inTeam.has(c.id) ? ' in' : ''),
        role: 'button', tabindex: '0', draggable: 'true',
        title: `${c.name} · ${c.cost}-cost · ${c.traits.join(', ')}`,
        'aria-label': `${inTeam.has(c.id) ? 'Select' : 'Add'} ${c.name}, ${c.cost}-cost`,
        'data-fk': 'pool:' + c.id,
        ondragstart: (e) => startDrag(e, { kind: 'pool', id: c.id }),
        ondragend: endDrag,
      }, pic(c.icon, c.name, 52), h('span', { class: 'tn', text: c.name })), () => addUnit(c.id)),
    ),
  );
  if (!list.length) grid.append(h('p', { class: 'muted', text: 'No champion matches that search.' }));
}

/* ───────────── team & traits ───────────── */

function startDrag(e, d) {
  dragging = d;
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', d.kind + ':' + d.id); } catch { /* ignore */ }
  document.body.classList.add('dragging');
}
function endDrag() {
  dragging = null;
  document.body.classList.remove('dragging');
  document.querySelectorAll('.over').forEach((n) => n.classList.remove('over'));
}

function dropOn(pos) {
  const d = dragging;
  endDrag();
  if (!d) return;
  if (d.kind === 'pool') addUnit(d.id, pos);
  else { const u = S.team.find((x) => x.id === d.id); if (u) moveUnit(u, pos); }
}

const ARROWS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS };

function portrait(c) {
  const img = h('img', { src: c.icon || '', alt: '', draggable: 'false', decoding: 'async' });
  const wrap = h('span', { class: 'hpic' }, img);
  const fb = () => { wrap.classList.add('noimg'); wrap.replaceChildren(c.name.replace(/\(.*\)/, '').trim().slice(0, 2)); };
  if (!c.icon) fb(); else img.addEventListener('error', fb);
  return wrap;
}

function hexCell(pos, u) {
  const over = (e) => { if (!dragging) return; e.preventDefault(); e.currentTarget.classList.add('over'); };
  const leave = (e) => e.currentTarget.classList.remove('over');
  const drop = (e) => { e.preventDefault(); dropOn(pos); };
  if (!u) {
    return h('div', {
      class: 'hcell empty', 'data-pos': String(pos),
      onclick: () => { if (S.team.includes(S.ref)) moveUnit(S.ref, pos); },
      ondragover: over, ondragleave: leave, ondrop: drop,
    }, h('span', { class: 'hring' }), h('span', { class: 'hin' }));
  }
  const c = S.champ[u.id];
  const sel = S.ref === u;
  const nextStar = () => { u.star = (u.star % 3) + 1; S.builds = null; persist(); render(); };
  const main = press(h('div', {
    class: 'hin', role: 'button', tabindex: '0', 'aria-pressed': String(sel), 'data-fk': 'unit:' + u.id,
    title: `${c.name} · ${c.traits.join(', ')}`,
    'aria-label': `${c.name}, ${u.star} star. Select it to try items. Arrow keys move it on the board.`,
  }, portrait(c), h('span', { class: 'hname', text: c.name.replace(/\s*\(.*\)$/, '') })), () => inspect(u));
  main.addEventListener('keydown', (e) => {
    const d = ARROWS[e.key];
    if (d == null) return;
    const to = pos + d;
    if (to < 0 || to >= SIZE || (Math.abs(d) === 1 && Math.floor(to / COLS) !== Math.floor(pos / COLS))) return;
    e.preventDefault();
    moveUnit(u, to);
  });
  const items = u.items.map((id) => S.item[id]).filter(Boolean);
  return h('div', {
    class: `hcell has c${c.cost}` + (sel ? ' sel' : ''), 'data-pos': String(pos), draggable: 'true',
    ondragstart: (e) => { startDrag(e, { kind: 'unit', id: u.id }); e.currentTarget.classList.add('lift'); },
    ondragend: endDrag, ondragover: over, ondragleave: leave, ondrop: drop,
  },
    h('span', { class: 'hring' }),
    main,
    h('button', { class: 'hstar', type: 'button', 'aria-label': `${c.name}: ${u.star} star. Click to change.`, onclick: (e) => { e.stopPropagation(); nextStar(); }, text: '★'.repeat(u.star) }),
    items.length ? h('span', { class: 'hitems' }, items.map((it) => h('span', { class: 'hi', title: it.name }, h('img', { src: it.icon || '', alt: it.name, draggable: 'false' })))) : null,
    h('button', { class: 'hx', type: 'button', 'aria-label': `Remove ${c.name}`, onclick: (e) => { e.stopPropagation(); removeUnit(u); }, text: '×' }),
  );
}

function renderTeam() {
  const box = $('#team');
  const byPos = new Map(S.team.map((u) => [u.pos, u]));
  const rows = [];
  for (let r = 0; r < BROWS; r++) {
    const cells = [];
    for (let col = 0; col < COLS; col++) cells.push(hexCell(r * COLS + col, byPos.get(r * COLS + col)));
    rows.push(h('div', { class: 'brow' + (r % 2 ? ' odd' : '') }, cells));
  }
  box.replaceChildren(
    h('div', { class: 'board-wrap' }, h('div', { class: 'board', role: 'group', 'aria-label': 'Board: 4 rows of 7 hexes' }, rows)),
    h('p', { class: 'muted small board-hint', text: S.team.length
      ? 'Drag units to place them (drag onto the champion list to remove). Or select a unit and click an empty hex. Arrow keys move the focused unit. Click the stars to change star level.'
      : 'Click or drag champions from the list onto the board. Click a unit to try items on it.' }),
  );
}

// Real-game context for a champion: its main comp trait when it is on the board, otherwise all its games.
function boardMainTrait() {
  const active = traitCounts().filter((x) => S.trait[x.name] && S.trait[x.name].tiers.length > 1 && x.count >= S.trait[x.name].tiers[0].min);
  active.sort((a, b) => b.count - a.count);
  return active.length ? active[0].name : null;
}
// S.compPick[champion id]: '' or missing = automatic (your board's main trait when the unit is on it), 'all', or a trait.
function compChoice(c) {
  const pick = (S.compPick || {})[c.id];
  if (pick === 'all') return null;
  if (pick) return pick;
  return S.team.some((u) => u.id === c.id) ? boardMainTrait() : null;
}
function realCtx(c) {
  if (!S.real) return null;
  const trait = compChoice(c);
  const pick = (S.rolePick || {})[c.id];
  const role = pick === 'all' ? null : pick || mainRole(S.real, c.name, trait);
  return realContext(S.real, c.name, trait, role);
}

function traitCounts() {
  const seen = new Map();
  for (const u of S.team) {
    const c = S.champ[u.id];
    const base = c.name.replace(/\s*\(.*\)$/, '');
    for (const t of c.traits) {
      if (!seen.has(t)) seen.set(t, new Set());
      seen.get(t).add(base);
    }
  }
  return [...seen].map(([name, set]) => ({ name, count: set.size }));
}

function renderTraits() {
  const box = $('#traits');
  box.replaceChildren();
  $('#cap').value = String(S.cap);
  if (!S.team.length) { box.append(h('span', { class: 'muted', text: 'Active traits will show up here.' })); return; }
  const rows = traitCounts().map(({ name, count }) => {
    const t = S.trait[name] || { name, tiers: [], desc: '' };
    let active = null, next = null;
    for (const tier of t.tiers) { if (count >= tier.min) active = tier; else if (!next) next = tier; }
    return { t, count, active, next };
  });
  const notCounted = new Set(S.tinfo ? S.tinfo.uncounted.map((x) => x.name) : []);
  rows.sort((a, b) => (b.active ? b.active.style : 0) - (a.active ? a.active.style : 0) || b.count - a.count || a.t.name.localeCompare(b.t.name));
  for (const { t, count, active, next } of rows) {
    box.append(
      h('span', { class: 'trait ' + (active ? 's' + active.style : 'off') + (active && notCounted.has(t.name) ? ' nostat' : ''), title: `${t.name}\n${t.desc || ''}`.trim() + (active && notCounted.has(t.name) ? '\n\n(Its stat bonus is not counted in the numbers.)' : '') },
        pic(t.icon, t.name, 22, 'ti'),
        h('b', { text: count }),
        h('span', { text: t.name }),
        next ? h('i', { text: '/' + next.min }) : null),
    );
  }
  if (S.traitsOn && notCounted.size) {
    box.append(h('p', { class: 'muted small trait-note', text: `Active, but their bonus is not counted in the numbers: ${[...notCounted].join(', ')}.` }));
  }
}

/* ───────────── item lab ───────────── */


/* ───────────── comp guide: top items for every unit on the board ───────────── */

// Rows for one unit: the 10 best next items given what it already holds, from real games.
// Order of sources: our own high-elo games, then MetaTFT's big sample (units we have few games of), then the calculated estimate.
function guideRows(c, u) {
  const held = u.items.map((id) => S.item[id]).filter(Boolean);
  const names = held.map((i) => i.name);
  const ctx = realCtx(c);
  const m = S.meta && S.meta.units && S.meta.units[c.name];
  if (m && (!enoughData(ctx) || ctx.n < 100)) {
    const rows = m.items.filter(([k]) => S.itemByName[k] && !names.includes(k)).slice(0, 10).map(([k, n, avg]) => ({ it: S.itemByName[k], share: n / m.games, avg, n, gain: 0 }));
    return { rows, src: 'meta', basis: `MetaTFT, ${m.games.toLocaleString()} games (Platinum+)${names.length ? '. Not narrowed by your other items for this unit' : ''}`, n: m.games, avg: null };
  }
  if (enoughData(ctx)) {
    const cond = names.length ? conditional(ctx, names) : null;
    const map = cond ? cond.rows : realRows(ctx);
    const base = cond ? cond.n : ctx.n;
    const rows = [...map].filter(([k, r]) => !names.includes(k) && S.itemByName[k] && r.n >= Math.max(5, base * 0.03)).sort((a, b) => b[1].score - a[1].score).slice(0, 10)
      .map(([k, r]) => ({ it: S.itemByName[k], share: r.share, avg: r.avg, n: r.n, gain: r.gain }));
    return { rows, src: 'real', basis: cond ? `${cond.n} high-elo builds that also hold ${names.join(' + ')}` : `${ctx.label}, ${ctx.n} full builds`, n: base, avg: cond ? cond.avg : ctx.avg };
  }
  // nothing real: rank by the calculated score and say so
  const modeKey = u.mode || guessMode(c);
  const naked = computeStats(c, u.star, held, {});
  const rows = S.data.items.filter((it) => !held.includes(it) && it.name !== "Thief's Gloves")
    .map((it) => ({ it, v: scoreOf(computeStats(c, u.star, [...held, it], {}), naked, modeKey) / (scoreOf(naked, naked, modeKey) || 1) - 1 }))
    .sort((a, b) => b.v - a.v).slice(0, 10).map((r) => ({ it: r.it, share: null, avg: null, n: 0, gain: 0, est: r.v }));
  return { rows, src: 'calc', basis: 'Not enough real games on this unit yet, so this is a calculated estimate', n: 0, avg: null };
}

function guideCard(u) {
  const c = S.champ[u.id];
  if (!c) return null;
  const held = u.items.map((id) => S.item[id]).filter(Boolean);
  const g = guideRows(c, u);
  const cname = (id) => (S.comp[id] ? S.comp[id].name : id);
  const slots = h('div', { class: 'g-slots' }, [0, 1, 2].map((i) => {
    const it = held[i];
    return it
      ? h('button', { class: 'g-slot full', type: 'button', title: `${it.name}. Click to remove.`, onclick: () => { u.items.splice(i, 1); persist(); render(); } }, pic(it.icon, it.name, 34))
      : h('span', { class: 'g-slot' }, '+');
  }));
  const need = {};
  for (const it of held) for (const k of it.components) need[k] = (need[k] || 0) + 1;
  const needLine = held.length ? h('div', { class: 'g-need' }, Object.entries(need).map(([k, n]) => h('span', { class: 'need' }, pic((S.comp[k] || {}).icon, cname(k), 16, 'sq'), h('span', { text: `${n}× ${cname(k)}` })))) : null;

  let body;
  let more = null;
  const ctxR = g.src === 'real' ? realCtx(c) : null;
  if (ctxR) {
    // the 10 best full builds that contain everything this unit already holds
    const hn = held.map((i) => i.name);
    let list = buildsWith(ctxR, hn, 8, 60, S.finderSort || 'place').slice(0, 10);
    let widened = false;
    if (list.length < 5 && ctxR.trait) {
      // this comp has too few recorded builds with those items: use the unit's games from every comp instead
      const all = realContext(S.real, c.name, null, mainRole(S.real, c.name, null));
      const more = buildsWith(all, hn, 8, 60, S.finderSort || 'place').slice(0, 10);
      if (more.length > list.length) { list = more; widened = true; }
    }
    const open = (S.openCards || {})[u.id];
    const shown = open ? list : list.slice(0, 3);
    body = list.length
      ? h('ol', { class: 'g-list' }, shown.map((b) => {
          const its = b.items.map((x) => S.itemByName[x]).filter(Boolean);
          const cnt = {};
          const left = [...held];
          const haveIt = its.map((it) => { const i = left.indexOf(it); if (i >= 0) { left.splice(i, 1); return true; } return false; });
          its.forEach((it, i) => { if (!haveIt[i]) for (const k of it.components) cnt[k] = (cnt[k] || 0) + 1; });
          const cls = b.delta < -0.05 ? 'up' : b.delta > 0.05 ? 'down' : '';
          const worth = b.delta < -0.05 ? 'up' : b.delta > 0.05 ? 'down' : '';
          return h('li', { class: 'g-row g-buildrow', title: its.map((i) => i.name).join(' + ') + (Object.keys(cnt).length ? '\nNeeds ' + Object.entries(cnt).map(([k, n]) => `${n}× ${cname(k)}`).join(', ') : '') + (b.n < 30 ? '\nFew games, treat as a hint' : '') },
            h('span', { class: 'g-icons' }, its.map((it, i) => {
              const have = haveIt[i];
              return h('button', { type: 'button', class: 'g-ic' + (have ? ' have' : ''), title: have ? `${it.name} (already on ${c.name})` : `Put ${it.name} on ${c.name}`,
                onclick: () => { if (!have && u.items.length < MAX_ITEMS) { u.items.push(it.id); persist(); render(); } } }, pic(it.icon, it.name, 34));
            })),
            h('span', { class: 'g-num' }, h('b', { class: worth, text: b.avg.toFixed(2) }),
              h('span', { class: 'g-n' + (b.n < 30 ? ' few' : ''), text: `${b.n}` })));
        }))
      : h('p', { class: 'muted small', text: held.length ? 'No recorded builds have all of these items. Click one above to take it off.' : 'Not enough games yet.' });
    if (list.length > 3) more = h('button', { class: 'g-more', type: 'button', onclick: () => { S.openCards = { ...(S.openCards || {}), [u.id]: !open }; render(); }, text: open ? 'Show less' : `Show ${list.length - 3} more` });
    if (widened) g.basis = `${c.name} in every comp, because ${ctxR.trait} comps had too few builds with these items.`;
  } else {
    // no full builds known: show single items as small tiles (icon, share of builds, average placement)
    body = h('div', { class: 'g-tiles' }, g.rows.slice(0, 8).map((r) => h('button', { type: 'button', class: 'g-tile', title: `${r.it.name}\n${r.it.components.map(cname).join(' + ')}${g.src === 'calc' ? '\nCalculated estimate' : ''}`,
      onclick: () => { if (u.items.length < MAX_ITEMS) { u.items.push(r.it.id); persist(); render(); } } },
      pic(r.it.icon, r.it.name, 34),
      h('b', { text: r.share != null ? pct(r.share, 0) : '~' }),
      h('span', { text: r.avg ? r.avg.toFixed(2) : '' }))));
  }
  const builds = null;

  return h('article', { class: 'g-card' },
    h('header', { class: 'g-head' },
      pic(c.icon, c.name, 40),
      h('div', { class: 'g-title' }, h('b', { text: c.name }), h('span', { class: 'muted small', text: g.src === 'real' ? `usually places ${g.avg.toFixed(2)}${held.length ? ' with these items' : ''}` : g.src === 'meta' ? 'MetaTFT item list (no full builds)' : 'estimate' })),
      slots),
    needLine, body, more,
    h('p', { class: 'muted small g-basis', text: g.basis.replace(/, \d+ full builds$/, '') }));
}

function renderGuide() {
  const box = $('#guide');
  if (!box) return;
  if (!S.team.length) { box.replaceChildren(h('p', { class: 'muted', text: 'Add units to your comp and the best items for each one show up here.' })); return; }
  const bar = $('#guide-sort');
  if (bar) bar.replaceChildren(...[['place', 'Best placement'], ['played', 'Most played']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String((S.finderSort || 'place') === k), onclick: () => { S.finderSort = k; render(); }, text: l })));
  const order = [...S.team].sort((a, b) => (a.pos ?? 99) - (b.pos ?? 99));
  box.replaceChildren(...order.map(guideCard).filter(Boolean));
}

/* ───────────── render orchestration ───────────── */

function render() {
  const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fk : null;
  const caret = focus === 'itemq' ? document.activeElement.selectionStart : null;
  S.tinfo = applyTraits({ team: S.team, champ: S.champ, trait: S.trait, rules: S.rules });
  renderPool();
  renderTeam();
  renderTraits();
  renderGuide();
  if (focus) {
    const el = document.querySelector(`[data-fk="${CSS.escape(focus)}"]`);
    if (el) { el.focus({ preventScroll: true }); if (caret != null && el.setSelectionRange) el.setSelectionRange(caret, caret); }
  }
}


/* ───────────── simulated fights ───────────── */

function simTeam() {
  return S.team.map((u) => ({ name: S.champ[u.id].name, star: u.star, items: u.items.map((id) => S.item[id]).filter(Boolean).map((i) => i.name), pos: u.pos ?? 0 }));
}

// A small picture of an opponent board: front row on top, icons with the star level.
function boardView(units) {
  const at = (r, c) => units.find((u) => u.row === r && u.col === c);
  const cell = (r, c) => { const u = at(r, c); const ch = u ? data0(u.name) : null;
    return h('span', { class: 'mini-hex' + (ch ? ' on' : ''), title: u ? `${u.name} ${'★'.repeat(u.star)}${u.items.length ? '\n' + u.items.join(', ') : ''}` : '' }, ch ? pic(ch.icon, ch.name, 26) : null, u ? h('i', { class: 'mini-star', text: '★'.repeat(u.star) }) : null, u && u.items.length ? h('i', { class: 'mini-items', text: String(u.items.length) }) : null); };
  return h('div', { class: 'opp-board' }, h('div', { class: 'mini-board' }, [0, 1, 2, 3].map((r) => h('div', { class: 'mini-row' + (r % 2 ? ' odd' : '') }, [0, 1, 2, 3, 4, 5, 6].map((c) => cell(r, c))))),
    h('p', { class: 'muted small', text: 'Front row on top. Stars under each unit, number of items in the corner. Positions are a guess.' }));
}
const myLevel = () => Math.min(10, Math.max(1, S.team.length));
const oppLevel = () => S.simLevel || Math.min(9, Math.max(3, myLevel()));
async function runSim() {
  const out = $('#sim-out'), btn = $('#sim-run');
  if (!S.team.length) { out.replaceChildren(h('p', { class: 'muted', text: 'Add units to your comp first.' })); return; }
  if (!S.boards) S.boards = await loadBoards();
  const all = S.boards;
  if (!all || !all.length) { out.replaceChildren(h('p', { class: 'muted', text: 'The opponent boards are not available yet (they are built with the nightly data).' })); return; }
  const lv = oppLevel();
  const pool = all.filter((b) => (b.level || 9) === lv);
  if (!pool.length) { out.replaceChildren(h('p', { class: 'muted', text: `No level ${lv} boards yet.` })); return; }
  const levelBar = h('div', { class: 'sim-level' }, h('span', { class: 'muted small', text: `Your board: level ${myLevel()}. Fight boards at level` }),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Opponent level' }, [3, 4, 5, 6, 7, 8, 9].map((n) => h('button', { type: 'button', 'aria-pressed': String(lv === n), text: String(n), onclick: () => { S.simLevel = n; runSim(); } }))));
  btn.disabled = true; out.replaceChildren(levelBar, h('p', { class: 'muted', text: 'Simulating…' }));
  await new Promise((r) => setTimeout(r, 30));
  const team = simTeam();
  let res;
  try { res = fightAll(S.data, team, pool, { runs: 3, level: myLevel() }); } catch (e) { out.replaceChildren(h('p', { class: 'muted', text: 'The simulator could not run this board: ' + e.message })); btn.disabled = false; return; }
  const diagBox = h('div', { class: 'sim-diag' });
  const fillDiag = (dx) => {
    const pt = (v) => (v >= 0 ? '+' : '−') + Math.abs(Math.round(v * 100));
    const cell = (v) => h('td', { class: Math.abs(v) > dx.noise ? (v > 0 ? 'up' : 'down') : 'flat', title: Math.abs(v) > dx.noise ? 'Clearly more than luck' : 'Within the range luck alone can move' }, pt(v));
    const table = h('table', { class: 'sweep' },
      h('thead', null, h('tr', null, h('th', { text: 'On every unit' }), ...dx.sweep.map((x) => h('th', { text: '+' + Math.round(x.boost * 100) + '%' })))),
      h('tbody', null, h('tr', null, h('th', { text: 'More health' }), ...dx.sweep.map((x) => cell(x.hp))), h('tr', null, h('th', { text: 'More damage' }), ...dx.sweep.map((x) => cell(x.dmg)))));
    const deepBtn = dx.deep ? null : h('button', { class: 'btn', type: 'button', text: 'Deeper test (about 30 s)', onclick: async () => {
      deepBtn.disabled = true; deepBtn.textContent = 'Testing…';
      try { fillDiag(await diagnose(S.data, team, pool, res, { level: myLevel(), deep: true })); } catch (e) { deepBtn.textContent = 'Test failed'; }
    } });
    diagBox.replaceChildren(h('h3', { class: 'h3', text: 'What holds this board back' }),
      h('ul', null, dx.findings.slice(0, 4).map((f) => h('li', { class: 'dg-' + f.kind }, h('b', { text: f.title }), h('span', { text: f.text })))),
      h('div', { class: 'sweep-box' }, h('p', { class: 'muted small', text: `Win rate change in points when every unit gets more health or more damage (${dx.fights} fights per step, ${dx.deep ? 'deep' : 'quick'} test). Green or red means clearly more than luck.` }), table, deepBtn));
  };
  try { fillDiag(await diagnose(S.data, team, pool, res, { level: myLevel() })); } catch { /* the rest still shows */ }
  const sugBox = h('div', { class: 'sim-suggest' });
  const sugBtn = h('button', { class: 'btn', type: 'button', text: 'Suggest changes', onclick: async () => {
    sugBtn.disabled = true; sugBtn.textContent = 'Working…';
    const r = await suggestChanges(S.data, team, pool, res, (f) => { sugBtn.textContent = `Working… ${Math.round(f * 100)}%`; }, { level: myLevel() });
    sugBtn.remove();
    const name = (n) => { const c = data0(n); return h('span', { class: 'sg-unit' }, c ? pic(c.icon, c.name, 24) : null, n); };
    sugBox.replaceChildren(h('h3', { class: 'h3', text: 'Suggested changes' }),
      r.picks.length ? h('ul', { class: 'sg-list' }, r.picks.map((p) => h('li', null,
        h('span', { class: 'sg-what' }, p.out ? ['Swap ', name(p.out), ' for ', name(p.inn)] : ['Add ', name(p.inn)]),
        h('b', { class: 'up', text: '+' + Math.round(p.gain * 100) + ' pts' }),
        h('button', { class: 'btn', type: 'button', text: 'Apply', onclick: () => {
          const champ = Object.values(S.champ).find((x) => x.name === p.inn); if (!champ) return;
          if (p.out) { const u = S.team.find((x) => S.champ[x.id].name === p.out); if (u) { u.id = champ.id; u.star = p.unit ? p.unit.star : u.star; } }
          else { addUnit(champ.id); const u = S.team.find((x) => x.id === champ.id); if (u && p.unit) u.star = p.unit.star; }
          persist(); render(); flash('Applied. Simulate again to see the new result.');
        } }))))
        : h('p', { class: 'muted small', text: 'No small change clearly helps. This board is close to what its units can do.' }),
      h('p', { class: 'muted small', text: `Only the weaker units are swapped (never your main damage dealer or 3-star units), items stay with the position, at most two changes. A hint, not a guarantee.` }));
  } });
  const maxDealt = Math.max(...res.units.map((u) => u.dealt), 1);
  const sorted = [...res.boards].filter((b) => b.tier === 'top' || !b.tier).sort((a, b) => a.win - b.win);
  const row = (b) => h('li', { class: 'sim-board' }, h('details', null,
    h('summary', null, h('span', { text: b.label + (b.tier === 'top' ? ' · strong' : '') }), h('b', { class: b.win >= 0.5 ? 'up' : 'down', text: Math.round(b.win * 100) + '%' })),
    boardView(b.board.units)));
  const allBoards = h('details', { class: 'sim-all' }, h('summary', { text: `All ${res.boards.length} boards` }), h('ul', { class: 'sim-list' }, [...res.boards].sort((a, b) => a.win - b.win).map(row)));
  const effectBox = h('div', { class: 'sim-effects' });
  const effBtn = h('button', { class: 'btn', type: 'button', text: 'What do my items add?', onclick: async () => {
    effBtn.disabled = true; effBtn.textContent = 'Working…';
    const r = await itemEffects(S.data, team, pool, (f) => { effBtn.textContent = `Working… ${Math.round(f * 100)}%`; }, { runs: 2, level: myLevel() });
    effBtn.remove();
    effectBox.replaceChildren(h('h3', { class: 'h3', text: 'Win rate added by each item' }),
      r.effects.length ? h('ul', { class: 'sim-list' }, r.effects.map((e) => { const it = S.itemByName[e.item]; return h('li', null, it ? pic(it.icon, it.name, 24) : null, h('span', { text: e.unit }), h('b', { class: e.gain >= 0 ? 'up' : 'down', text: (e.gain >= 0 ? '+' : '−') + Math.abs(Math.round(e.gain * 100)) + ' pts' })); })) : h('p', { class: 'muted small', text: 'No items on your board yet.' }),
      h('p', { class: 'muted small', text: 'Each line is the drop in win rate when that one item is taken off. Differences of 1 or 2 points are noise.' }));
  } });
  const layoutBox = h('div', { class: 'sim-layout' });
  const layBtn = h('button', { class: 'btn', type: 'button', text: 'Try other positions', onclick: async () => {
    layBtn.disabled = true; layBtn.textContent = 'Working…';
    const r = await searchLayout(S.data, team, pool, (f) => { layBtn.textContent = `Working… ${Math.round(f * 100)}%`; }, { level: myLevel() });
    layBtn.remove();
    const gain = Math.round((r.after - r.before) * 100);
    if (!r.changed || gain < 2) { layoutBox.replaceChildren(h('h3', { class: 'h3', text: 'Positions' }), h('p', { class: 'muted small', text: 'No clearly better layout found. Yours holds up.' })); return; }
    const cell = (row, col) => { const u = r.team.find((x) => x.pos === row * COLS + col); const c = u ? data0(u.name) : null; return h('span', { class: 'mini-hex' + (c ? ' on' : ''), title: u ? u.name : '' }, c ? pic(c.icon, c.name, 26) : null); };
    layoutBox.replaceChildren(h('h3', { class: 'h3', text: 'Better positions' }),
      h('p', { class: 'small', text: `About ${Math.round(r.before * 100)}% → ${Math.round(r.after * 100)}% win rate. Top row is the front.` }),
      h('div', { class: 'mini-board' }, [0, 1, 2, 3].map((row) => h('div', { class: 'mini-row' + (row % 2 ? ' odd' : '') }, [0, 1, 2, 3, 4, 5, 6].map((col) => cell(row, col))))),
      h('button', { class: 'btn', type: 'button', text: 'Use this layout', onclick: () => { r.team.forEach((u, i) => { if (S.team[i]) S.team[i].pos = u.pos; }); persist(); render(); layoutBox.replaceChildren(h('p', { class: 'muted small', text: 'Layout applied to your board.' })); } }),
      h('p', { class: 'muted small', text: 'A search over a few dozen layouts, not every one. Treat it as a hint.' }));
  } });
  out.replaceChildren(levelBar, h('div', { class: 'sim-top' },
    h('div', { class: 'sim-rates' },
      h('div', { class: 'sim-big' }, h('b', { text: Math.round((res.mid ?? res.winRate) * 100) + '%' }), h('span', { text: 'win rate against average boards' })),
      h('div', { class: 'sim-big small' }, h('b', { text: Math.round((res.top ?? res.winRate) * 100) + '%' }), h('span', { text: 'against strong boards' }))),
    h('div', { class: 'sim-btns' }, sugBtn, layBtn, effBtn)),
  diagBox, sugBox,
  h('div', { class: 'sim-cols' },
    h('div', null, h('h3', { class: 'h3', text: 'Damage dealt per fight' }),
      h('ul', { class: 'sim-bars' }, [...res.units].sort((a, b) => b.dealt - a.dealt).map((u) => { const c = data0(u.name); const w = (v) => (v / maxDealt * 100).toFixed(1) + '%'; const tot = u.dealt || 1; const ab = Math.round(u.bySource.ability / tot * 100);
        return h('li', { title: `${u.name}: ${Math.round(u.byType.physical)} physical, ${Math.round(u.byType.magic)} magic, ${Math.round(u.byType.true)} true. ${ab}% from its ability.` }, c ? pic(c.icon, c.name, 24) : null,
          h('span', { class: 'bar' }, h('i', { class: 'dp', style: `width:${w(u.byType.physical)}` }), h('i', { class: 'dm', style: `width:${w(u.byType.magic)}` }), h('i', { class: 'dt', style: `width:${w(u.byType.true)}` })),
          h('b', { text: Math.round(u.dealt).toLocaleString() }), h('small', { class: 'muted', text: ab + '% ability' })); })),
      h('p', { class: 'sim-legend muted small' }, h('i', { class: 'dp' }), ' Physical ', h('i', { class: 'dm' }), ' Magic ', h('i', { class: 'dt' }), ' True')),
    h('div', null, h('h3', { class: 'h3', text: 'Hardest boards' }), h('ul', { class: 'sim-list' }, sorted.slice(0, 5).map(row)),
      h('h3', { class: 'h3', text: 'Easiest boards' }), h('ul', { class: 'sim-list' }, sorted.slice(-3).reverse().map(row)), allBoards)),
  layoutBox, effectBox);
  btn.disabled = false;
}
const data0 = (name) => S.data.champions.find((c) => c.name === name);

/* ───────────── boot ───────────── */

function setupControls() {
  const costs = $('#costs');
  const draw = () => {
    costs.replaceChildren(
      h('button', { type: 'button', class: 'cost-btn' + (!S.filters.cost ? ' on' : ''), 'aria-pressed': String(!S.filters.cost), onclick: () => { S.filters.cost = 0; draw(); renderPool(); }, text: 'All' }),
      ...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: `cost-btn c${n}` + (S.filters.cost === n ? ' on' : ''), 'aria-pressed': String(S.filters.cost === n),
        onclick: () => { S.filters.cost = S.filters.cost === n ? 0 : n; draw(); renderPool(); }, text: String(n) })));
  };
  draw();
  $('#q').addEventListener('input', (e) => { S.filters.q = e.target.value; renderPool(); });
  const tf = $('#trait-filter');
  tf.replaceChildren(h('option', { value: '', text: 'All traits' }),
    ...S.data.traits.slice().sort((a, b) => a.name.localeCompare(b.name)).map((t) => h('option', { value: t.name, text: t.name })));
  tf.addEventListener('change', (e) => { S.filters.trait = e.target.value; renderPool(); });
  const cap = $('#cap');
  cap.replaceChildren(...Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1), text: String(i + 1) })));
  cap.addEventListener('change', (e) => { S.cap = Number(e.target.value); if (S.team.length > S.cap) { S.team.length = S.cap; if (S.ref && !S.team.includes(S.ref)) S.ref = { ...S.ref, items: [...S.ref.items] }; } persist(); render(); });

  const tg = $('#traits-on');
  tg.checked = S.traitsOn;
  tg.addEventListener('change', () => { S.traitsOn = tg.checked; S.builds = null; persist(); render(); });

  // dropping a unit on the champion list takes it off the board
  const pool = $('.pool');
  pool.addEventListener('dragover', (e) => { if (dragging && dragging.kind === 'unit') { e.preventDefault(); pool.classList.add('over'); } });
  pool.addEventListener('dragleave', (e) => { if (!pool.contains(e.relatedTarget)) pool.classList.remove('over'); });
  pool.addEventListener('drop', (e) => {
    e.preventDefault();
    const d = dragging;
    endDrag();
    pool.classList.remove('over');
    const u = d && d.kind === 'unit' ? S.team.find((x) => x.id === d.id) : null;
    if (u) removeUnit(u);
  });

  $('#sim-run').addEventListener('click', runSim);
  $('#btn-share').addEventListener('click', async () => {
    persist();
    try { await navigator.clipboard.writeText(location.href); flash('Link copied. It holds your whole comp.'); }
    catch { window.prompt('Copy this link', location.href); }
  });
  $('#my-comps').addEventListener('change', (e) => { loadMyComp(e.target.value); e.target.value = ''; });
  $('#btn-reset').addEventListener('click', () => {
    if (!S.team.length) return;
    S.team = [];
    S.ref = { id: S.ref.id, star: S.ref.star, items: [...S.ref.items], mode: S.ref.mode };
    persist();
    render();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#' + encodeHash()) return;
    const d = decodeHash(location.hash);
    if (d.team.length) { S.team = cleanTeam(d.team); if (d.cap) S.cap = d.cap; S.ref = S.team[0] || S.ref; render(); }
  });
}

async function boot() {
  const msg = $('#boot-msg'), bar = $('#boot-bar'), fill = $('#boot-fill'), sub = $('#boot-sub'), retry = $('#boot-retry');
  retry.hidden = true;
  msg.textContent = 'Loading the current set…';
  try {
    const { data, from } = await loadData((got, total) => {
      bar.hidden = false;
      const mb = (got / 1048576).toFixed(1);
      sub.textContent = total ? `Downloading game data: ${mb} of ${(total / 1048576).toFixed(0)} MB. Only the first visit is slow.` : `Downloading game data: ${mb} MB. Only the first visit is slow.`;
      fill.style.width = total ? Math.min(100, (got / total) * 100) + '%' : '60%';
    });
    S.data = data;
    S.champ = Object.fromEntries(data.champions.map((c) => [c.id, c]));
    S.item = Object.fromEntries(data.items.map((i) => [i.id, i]));
    S.itemByName = Object.fromEntries(data.items.map((i) => [i.name, i]));
    S.trait = Object.fromEntries(data.traits.map((t) => [t.name, t]));
    S.comp = Object.fromEntries(data.components.map((k) => [k.id, k]));

    S.real = await loadRealStats();
    try { const r = await fetch('config/metatft-items.json'); S.meta = r.ok ? await r.json() : null; } catch { S.meta = null; }
    if (S.real && !S.sortTouched) S.sort = 'real';
    S.rules = await fetch('config/traits.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));

    restore();
    S.ref = S.team[0] || { id: (data.champions.find((c) => c.cost === 4) || data.champions[0]).id, star: 2, items: [] };
    S.slot = Math.min(S.ref.items.length, MAX_ITEMS - 1);

    const m = data.meta;
    const badge = $('#set-badge');
    badge.textContent = `Set ${m.set}${m.setName ? ' · ' + m.setName : ''}`;
    badge.hidden = false;
    document.title = `TFT Comp Lab · Set ${m.set}`;
    const when = m.generatedAt ? new Date(m.generatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    $('#src-note').textContent = m.snapshot ? `Snapshot of patch ${String(m.source).match(/build (\d+\.\d+)/)?.[1] || m.set + '.x'}` : (when ? `Data from ${when}` : '');
    if (m.snapshot) {
      $('#src-note').title = `${m.source}\nCommunityDragon has no Set ${m.set} data yet, so this is a saved copy. ` +
        `Item stats are the flat stats of their two components; item effects, trait bonuses and ability text are not modelled.` +
        (m.excluded && m.excluded.length ? `\nLeft out (no Health value published): ${m.excluded.join(', ')}.` : '');
    }
    if (!data.items.length) flash('No completed items were found in the data, so the item lab is empty.');

    setupControls();
    render();
    $('#boot').hidden = true;
    $('#app').hidden = false;
  } catch (err) {
    console.error(err);
    bar.hidden = true;
    msg.textContent = 'Could not load the game data.';
    sub.textContent = String(err && err.message ? err.message : err);
    retry.hidden = false;
  }
}
$('#boot-retry').addEventListener('click', boot);
boot();
