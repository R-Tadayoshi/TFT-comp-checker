// The "Simulated fights" panel: layout, colours and the buttons around the simulator (js/simpanel.js).
// app.js passes in what it owns (state and a few helpers), so this file has no imports from app.js.
import { loadBoards, fightAll, fightBoard, STAGE_DAMAGE, itemEffects, searchLayout, diagnose, suggestChanges, notSimulated } from './simpanel.js';
import { COLS } from './board.js';

const LEVELS = [3, 4, 5, 6, 7, 8, 9];
const KIND = {
  tank: ['Health', 'bad'], damage: ['Damage', 'bad'], both: ['Overall', 'bad'], carry: ['Carry', 'warn'], front: ['Front line', 'warn'],
  items: ['Items', 'info'], info: ['Opponents', 'info'], ok: ['Good', 'good'],
};
const rateClass = (v) => (v >= 0.6 ? 'good' : v >= 0.4 ? 'mid' : 'bad');
const pts = (v) => (v >= 0 ? '+' : '−') + Math.abs(Math.round(v * 100));

export function createSimView({ S, h, $, pic, persist, render, addUnit, flash, mineSide, oppSide, switchSide }) {
  const data0 = (name) => S.data.champions.find((c) => c.name === name.replace(/ clone$/, ''));
  const myLevel = () => Math.min(10, Math.max(1, S.team.length));
  const oppLevel = () => S.simLevel || Math.min(9, Math.max(3, myLevel()));
  const propSpecs = () => S.props.map((p) => ({ kind: p.kind, row: Math.floor(p.pos / COLS), col: p.pos % COLS }));
  const teamSpec = () => S.team.map((u) => ({ name: S.champ[u.id].name, star: u.star, items: u.items.map((id) => S.item[id]).filter(Boolean).map((i) => i.name), pos: u.pos ?? 0 }));
  const tick = () => new Promise((r) => setTimeout(r, 30));

  /* ── small pieces ── */

  // A board as a small picture: front row on top. `units` use row/col (opponents) or pos (your team).
  function miniBoard(units, { detail = false } = {}) {
    const at = (r, c) => units.find((u) => (u.row != null ? u.row === r && u.col === c : u.pos === r * COLS + c));
    const cell = (r, c) => {
      const u = at(r, c); const ch = u && u.name ? data0(u.name) : null;
      return h('span', { class: 'mini-hex' + (ch ? ' on' : ''), title: u ? `${u.name} ${'★'.repeat(u.star || 1)}${u.items && u.items.length ? '\n' + u.items.join(', ') : ''}` : '' },
        ch && !(u && u.prop === 'instrument') ? pic(ch.icon, ch.name, 26) : (u && u.prop ? h('b', { class: 'mini-prop', text: u.prop === 'instrument' ? '♪' : u.prop === 'idol' ? '◆' : 'R' }) : null),
        detail && u ? h('i', { class: 'mini-star', text: '★'.repeat(u.star || 1) }) : null,
        detail && u && u.items.length ? h('i', { class: 'mini-items', text: String(u.items.length) }) : null);
    };
    return h('div', { class: 'mini-board' }, [0, 1, 2, 3].map((r) => h('div', { class: 'mini-row' + (r % 2 ? ' odd' : '') }, [0, 1, 2, 3, 4, 5, 6].map((c) => cell(r, c)))));
  }

  const section = (cls, title, ...kids) => h('section', { class: 'sim-sec ' + cls }, h('h3', { class: 'sim-h' }, h('i', { class: 'dot' }), title), ...kids);
  const skel = (kind) => h('div', { class: 'skel ' + kind });

  function levelBar(lv, onPick) {
    return h('div', { class: 'sim-level' },
      h('span', { class: 'muted small', text: `Your board: level ${myLevel()}. Fight boards at level` }),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Opponent level' }, LEVELS.map((n) => h('button', { type: 'button', 'aria-pressed': String(lv === n), text: String(n), onclick: () => onPick(n) }))));
  }

  // The same four blocks in the same order before, during and after a run, so the box never changes shape.
  function frame(lv, { note, result, why, damage, opp, extra } = {}) {
    const pick = (n) => { S.simLevel = n; run(); };
    return [
      levelBar(lv, pick),
      section('s-result', 'Result', result || [skel('k-result')]),
      extra || null,
      section('s-why', 'What holds this board back', why || [skel('k-why')]),
      section('s-dmg', 'Damage per fight', damage || [skel('k-dmg')]),
      section('s-opp', 'Opponents', opp || [skel('k-opp')]),
      note ? h('div', { class: 'sim-note' }, note) : null,
    ].filter(Boolean);
  }

  function rateCard(label, sub, v) {
    const cls = rateClass(v);
    return h('div', { class: 'rate ' + cls },
      h('span', { class: 'rate-l', text: label }),
      h('b', { class: 'rate-v', text: Math.round(v * 100) + '%' }),
      h('span', { class: 'rate-bar' }, h('i', { style: `width:${Math.round(v * 100)}%` })),
      h('span', { class: 'rate-s', text: sub }));
  }

  /* ── the run ── */

  async function run() {
    const out = $('#sim-out'), btn = $('#sim-run');
    out.style.minHeight = out.offsetHeight + 'px';
    if (!S.team.length) { out.replaceChildren(...frame(oppLevel(), { note: 'Add units to your comp first.' })); return; }
    if (!S.boards) S.boards = await loadBoards();
    if (!S.boards || !S.boards.length) { out.replaceChildren(...frame(oppLevel(), { note: 'The opponent boards are not available yet. They are built with the nightly data.' })); return; }
    const lv = oppLevel();
    const pool = S.boards.filter((b) => (b.level || 9) === lv);
    if (!pool.length) { out.replaceChildren(...frame(lv, { note: `No level ${lv} boards yet.` })); return; }
    btn.disabled = true;
    out.replaceChildren(...frame(lv, { note: 'Simulating…' }));
    await tick();
    const team = teamSpec();
    const props = propSpecs();
    const L = myLevel();
    let res;
    try { res = fightAll(S.data, team, pool, { runs: 3, level: L, props }); } catch (e) { out.replaceChildren(...frame(lv, { note: 'The simulator could not run this board: ' + e.message })); btn.disabled = false; return; }

    const extra = h('div', { class: 'sim-extra' });
    const sugBtn = h('button', { class: 'btn', type: 'button', text: 'Suggest changes' });
    const layBtn = h('button', { class: 'btn', type: 'button', text: 'Try other positions' });
    const effBtn = h('button', { class: 'btn', type: 'button', text: 'What do my items add?' });
    const working = (btnEl, label) => (f) => { btnEl.textContent = `${label} ${Math.round(f * 100)}%`; };
    const card = (title, ...kids) => h('div', { class: 'sim-card' }, h('h4', { text: title }), ...kids);
    const show = (el) => extra.replaceChildren(el);

    sugBtn.onclick = async () => {
      sugBtn.disabled = true; sugBtn.textContent = 'Working… 0%';
      const r = await suggestChanges(S.data, team, pool, res, working(sugBtn, 'Working…'), { level: L });
      sugBtn.disabled = false; sugBtn.textContent = 'Suggest changes';
      const name = (n) => { const c = data0(n); return h('span', { class: 'sg-unit' }, c ? pic(c.icon, c.name, 24) : null, n); };
      show(card('Suggested changes',
        r.picks.length ? h('ul', { class: 'sg-list' }, r.picks.map((p) => h('li', null,
          h('span', { class: 'sg-what' }, p.out ? ['Swap ', name(p.out), ' for ', name(p.inn)] : ['Add ', name(p.inn)]),
          h('b', { class: 'up', text: pts(p.gain) + ' pts' }),
          h('button', { class: 'btn', type: 'button', text: 'Apply', onclick: () => {
            const champ = Object.values(S.champ).find((x) => x.name === p.inn); if (!champ) return;
            if (p.out) { const u = S.team.find((x) => S.champ[x.id].name === p.out); if (u) { u.id = champ.id; u.star = p.unit ? p.unit.star : u.star; } }
            else { addUnit(champ.id); const u = S.team.find((x) => x.id === champ.id); if (u && p.unit) u.star = p.unit.star; }
            persist(); render(); flash('Applied. Simulate again to see the new result.');
          } }))))
          : h('p', { class: 'muted small', text: 'No small change clearly helps. This board is close to what its units can do.' }),
        h('p', { class: 'muted small', text: 'Only weaker units are swapped (never your main damage dealer or 3-star units), items stay in place, at most two changes. A hint, not a guarantee.' })));
    };

    const runLayout = async (deep) => {
      layBtn.disabled = true; layBtn.textContent = 'Working… 0%';
      const r = await searchLayout(S.data, team, pool, working(layBtn, 'Working…'), { level: L, props, deep });
      layBtn.disabled = false; layBtn.textContent = 'Try other positions';
      const gain = Math.round((r.after - r.before) * 100);
      const again = deep ? null : h('button', { class: 'btn', type: 'button', text: 'Search deeper (about 1 min)', onclick: () => runLayout(true) });
      if (!r.changed || gain < 2) { show(card('Positions', h('p', { class: 'muted small', text: 'No clearly better layout found. Yours holds up.' }), again)); return; }
      const shown = [...r.team, ...r.props.map((p) => ({ name: p.kind === 'idol' ? 'Infernal Idol' : p.kind === 'clone' ? 'Rakan' : '', pos: p.row * COLS + p.col, star: 1, items: [], prop: p.kind }))];
      show(card('Better positions',
        h('p', { class: 'small', text: `About ${Math.round(r.before * 100)}% → ${Math.round(r.after * 100)}% win rate. Top row is the front.${r.props.length ? ' Field objects can move too (♪ instrument, ◆ idol, R clone).' : ''}` }),
        miniBoard(shown),
        h('button', { class: 'btn', type: 'button', text: 'Use this layout', onclick: () => {
          r.team.forEach((u, i) => { if (S.team[i]) S.team[i].pos = u.pos; });
          r.props.forEach((p, i) => { if (S.props[i]) S.props[i].pos = p.row * COLS + p.col; });
          persist(); render(); show(card('Positions', h('p', { class: 'muted small', text: 'Layout applied to your board.' })));
        } }),
        h('p', { class: 'muted small', text: `A search over ${deep ? 'about eighty' : 'a few dozen'} layouts, not every one. A hint.` }), again));
    };
    layBtn.onclick = () => runLayout(false);

    effBtn.onclick = async () => {
      effBtn.disabled = true; effBtn.textContent = 'Working… 0%';
      const r = await itemEffects(S.data, team, pool, working(effBtn, 'Working…'), { runs: 2, level: L, props });
      effBtn.disabled = false; effBtn.textContent = 'What do my items add?';
      show(card('Win rate added by each item',
        r.effects.length ? h('ul', { class: 'sim-list' }, r.effects.map((e) => { const it = S.itemByName[e.item]; return h('li', null, it ? pic(it.icon, it.name, 24) : null, h('span', { text: e.unit }), h('b', { class: e.gain >= 0 ? 'up' : 'down', text: pts(e.gain) + ' pts' })); }))
          : h('p', { class: 'muted small', text: 'No items on your board yet.' }),
        h('p', { class: 'muted small', text: 'Each line is the drop in win rate when that one item is taken off. 1 or 2 points is noise.' })));
    };

    // damage
    const maxDealt = Math.max(...res.units.map((u) => u.dealt), 1);
    const damage = [h('ul', { class: 'sim-bars' }, [...res.units].sort((a, b) => b.dealt - a.dealt).map((u) => {
      const c = data0(u.name); const w = (v) => (v / maxDealt * 100).toFixed(1) + '%'; const ab = Math.round(u.bySource.ability / (u.dealt || 1) * 100);
      return h('li', { title: `${u.name}: ${Math.round(u.byType.physical)} physical, ${Math.round(u.byType.magic)} magic, ${Math.round(u.byType.true)} true. ${ab}% from its ability.` },
        c ? pic(c.icon, c.name, 24) : null,
        h('span', { class: 'bar' }, h('i', { class: 'dp', style: `width:${w(u.byType.physical)}` }), h('i', { class: 'dm', style: `width:${w(u.byType.magic)}` }), h('i', { class: 'dt', style: `width:${w(u.byType.true)}` })),
        h('b', { text: Math.round(u.dealt).toLocaleString() }), h('small', { class: 'muted', text: ab + '% ability' }));
    })), h('p', { class: 'sim-legend muted small' }, h('i', { class: 'dp' }), ' Physical ', h('i', { class: 'dm' }), ' Magic ', h('i', { class: 'dt' }), ' True')];

    // opponents
    const row = (b) => h('li', { class: 'sim-board' }, h('details', null,
      h('summary', null, h('span', { text: b.label + (b.tier === 'top' ? ' · strong' : '') }), h('b', { class: 'v ' + rateClass(b.win), text: Math.round(b.win * 100) + '%' })),
      h('div', { class: 'opp-board' }, miniBoard(b.board.units, { detail: true }), h('p', { class: 'muted small', text: 'Front row on top. Stars under each unit, number of items in the corner. Positions are a guess.' }))));
    const strong = [...res.boards].filter((b) => b.tier === 'top' || !b.tier).sort((a, b) => a.win - b.win);
    const opp = [h('div', { class: 'sim-cols' },
      h('div', null, h('h4', { class: 'sub bad', text: 'Hardest' }), h('ul', { class: 'sim-list' }, strong.slice(0, 5).map(row))),
      h('div', null, h('h4', { class: 'sub good', text: 'Easiest' }), h('ul', { class: 'sim-list' }, strong.slice(-3).reverse().map(row)))),
      h('details', { class: 'sim-all' }, h('summary', { text: `All ${res.boards.length} boards` }), h('ul', { class: 'sim-list' }, [...res.boards].sort((a, b) => a.win - b.win).map(row)))];

    const result = [
      h('div', { class: 'rates' }, rateCard('Average boards', 'players who ended 3rd to 5th', res.mid ?? res.winRate), rateCard('Strong boards', 'players who ended 1st or 2nd', res.top ?? res.winRate)),
      h('div', { class: 'sim-btns' }, sugBtn, layBtn, effBtn),
      (() => {
        let n = { missing: [], parsed: [] }; try { n = notSimulated(S.data, team, L); } catch { /* optional note */ }
        return [n.missing.length ? h('p', { class: 'muted small miss', text: 'Not modelled yet: ' + n.missing.join(', ') + '.' }) : null,
          n.parsed.length ? h('p', { class: 'muted small miss', text: 'Only roughly modelled (read from their text): ' + n.parsed.join(', ') + '.' }) : null];
      })()].flat().filter(Boolean);

    const whyBox = h('div', { class: 'why' }, skel('k-why'));
    const fillWhy = (dx) => {
      const cell = (v) => h('td', { class: Math.abs(v) > dx.noise ? (v > 0 ? 'up' : 'down') : 'flat', title: Math.abs(v) > dx.noise ? 'Clearly more than luck' : 'Within the range luck alone can move' }, pts(v));
      const table = h('table', { class: 'sweep' },
        h('thead', null, h('tr', null, h('th', { text: 'On every unit' }), ...dx.sweep.map((x) => h('th', { text: '+' + Math.round(x.boost * 100) + '%' })))),
        h('tbody', null, h('tr', null, h('th', { text: 'More health' }), ...dx.sweep.map((x) => cell(x.hp))), h('tr', null, h('th', { text: 'More damage' }), ...dx.sweep.map((x) => cell(x.dmg)))));
      const deepBtn = dx.deep ? null : h('button', { class: 'btn', type: 'button', text: 'Deeper test (about 30 s)', onclick: async () => {
        deepBtn.disabled = true; deepBtn.textContent = 'Testing…';
        try { fillWhy(await diagnose(S.data, team, pool, res, { level: L, deep: true, props })); } catch { deepBtn.textContent = 'Test failed'; }
      } });
      whyBox.replaceChildren(
        h('ul', { class: 'why-list' }, dx.findings.slice(0, 4).map((f) => { const [label, tone] = KIND[f.kind] || ['', 'info']; return h('li', { class: 'tone-' + tone }, h('span', { class: 'badge', text: label }), h('div', null, h('b', { text: f.title }), h('p', { text: f.text }))); })),
        h('details', { class: 'sim-more', open: dx.deep ? '' : null }, h('summary', { text: `Test details (${dx.deep ? 'deep' : 'quick'}, ${dx.fights} fights per step)` }),
          h('p', { class: 'muted small', text: 'Change in win rate, in points, when every unit gets more health or more damage. Green or red means clearly more than luck.' }), table, deepBtn));
    };

    out.replaceChildren(...frame(lv, { result, damage, opp, extra, why: [whyBox] }));
    out.style.minHeight = '';
    btn.disabled = false;
    try { fillWhy(await diagnose(S.data, team, pool, res, { level: L, props })); } catch { whyBox.replaceChildren(h('p', { class: 'muted small', text: 'The diagnosis could not run for this board.' })); }
  }

  /* ── one board against one board (like a fight predictor) ── */

  const specOf = (team) => team.map((u) => ({ name: S.champ[u.id].name, star: u.star, items: u.items.map((id) => S.item[id]).filter(Boolean).map((i) => i.name), pos: u.pos ?? 0 }));

  async function runVs(runs = 120) {
    const out = $('#sim-out'), btn = $('#sim-vs');
    out.classList.remove('idle');
    const me = mineSide(), op = oppSide();
    if (!me.team.length || !op.team.length) {
      out.replaceChildren(h('div', { class: 'sim-note' }, 'Build both boards first: switch to “Opponent board” above your board and add its units, stars and items.'));
      return;
    }
    btn.disabled = true;
    out.replaceChildren(h('div', { class: 'sim-note' }, `Simulating ${runs} fights…`));
    await tick();
    const stage = S.vsStage || 5;
    const A = specOf(me.team), B = specOf(op.team);
    const lvA = Math.min(10, Math.max(1, A.length)), lvB = Math.min(10, Math.max(1, B.length));
    const propList = me.props.map((p) => ({ kind: p.kind, row: Math.floor(p.pos / COLS), col: p.pos % COLS }));
    let r;
    try { r = fightBoard(S.data, A, B, { runs, myLevel: lvA, oppLevel: lvB, props: propList, stage }); }
    catch (e) { out.replaceChildren(h('div', { class: 'sim-note' }, 'The simulator could not run these boards: ' + e.message)); btn.disabled = false; return; }

    const P = (v) => Math.round(v * 100) + '%';
    const outcome = (label, v, cls) => h('div', { class: 'vs-out ' + cls }, h('span', { class: 'rate-l', text: label }), h('b', { text: P(v) }), h('span', { class: 'rate-bar' }, h('i', { style: `width:${Math.round(v * 100)}%` })));
    const win = r.wins / r.runs, draw = r.draws / r.runs, loss = r.losses / r.runs;
    const stageSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Stage for player damage' },
      Object.keys(STAGE_DAMAGE).map((n) => h('button', { type: 'button', 'aria-pressed': String(stage === Number(n)), text: n, onclick: () => { S.vsStage = Number(n); runVs(runs); } })));
    const fact = (label, value, sub) => h('div', { class: 'vs-fact' }, h('span', { class: 'muted small', text: label }), h('b', { text: value }), sub ? h('span', { class: 'muted small', text: sub }) : null);

    const unitRow = (u) => {
      const c = data0(u.name);
      const cls = u.survived >= 0.6 ? 'good' : u.survived >= 0.3 ? 'mid' : 'bad';
      return h('li', { class: 'vs-unit', title: `${u.name}: survives ${P(u.survived)} of fights, deals ${Math.round(u.dealt).toLocaleString()} damage, takes ${Math.round(u.taken).toLocaleString()}, ${u.casts.toFixed(1)} casts.` + (u.survived < 0.5 ? ` Usually dies around ${u.diedAt.toFixed(0)} s.` : '') },
        c ? pic(c.icon, c.name, 28) : null,
        h('span', { class: 'vs-name', text: u.name }),
        h('span', { class: 'rate-bar vs-bar ' + cls }, h('i', { style: `width:${Math.round(u.survived * 100)}%` })),
        h('b', { class: 'vs-pct ' + cls, text: P(u.survived) }),
        h('span', { class: 'muted small vs-dmg', text: Math.round(u.dealt).toLocaleString() + ' dmg' }));
    };
    const side = (t) => r.units.filter((u) => u.team === t && !u.summon).sort((a, b) => b.survived - a.survived || b.dealt - a.dealt);
    const posUnits = (team) => specOf(team).map((u) => ({ ...u }));

    out.replaceChildren(
      section('s-result', 'Fight prediction',
        h('div', { class: 'vs-outs' }, outcome('You win', win, 'good'), outcome('Draw (time runs out)', draw, 'mid'), outcome('You lose', loss, 'bad')),
        h('div', { class: 'vs-facts' },
          fact('Units left, you', r.survivors[0].toFixed(1), `of ${A.length}`),
          fact('Units left, them', r.survivors[1].toFixed(1), `of ${B.length}`),
          fact('Fight length', r.avgTime.toFixed(1) + ' s'),
          fact('Damage to you if you lose', Math.round(r.dmgToMe) + ' HP', loss ? '' : 'never happened'),
          fact('Damage to them if you win', Math.round(r.dmgToThem) + ' HP', win ? '' : 'never happened')),
        h('div', { class: 'sim-level' }, h('span', { class: 'muted small', text: 'Stage (sets player damage)' }), stageSeg)),
      section('s-surv', 'Chance each unit survives',
        h('div', { class: 'sim-cols' },
          h('div', null, h('h4', { class: 'sub good', text: 'Your units' }), h('ul', { class: 'vs-list' }, side(0).map(unitRow))),
          h('div', null, h('h4', { class: 'sub bad', text: 'Their units' }), h('ul', { class: 'vs-list' }, side(1).map(unitRow))))),
      section('s-boards', 'Boards',
        h('div', { class: 'sim-cols' },
          h('div', null, h('h4', { class: 'sub', text: 'Yours (top row is your front)' }), miniBoard(posUnits(me.team), { detail: true })),
          h('div', null, h('h4', { class: 'sub', text: 'Theirs (top row is their front)' }), miniBoard(posUnits(op.team), { detail: true })))),
      h('div', { class: 'sim-btns' },
        h('button', { class: 'btn', type: 'button', text: runs < 500 ? 'Run 500 fights' : 'Run again', onclick: () => runVs(500) }),
        h('button', { class: 'btn ghost', type: 'button', text: 'Edit the opponent board', onclick: () => { switchSide('opp'); $('#team-h').scrollIntoView({ behavior: 'smooth' }); } })),
      h('div', { class: 'sim-note' }, `${r.runs} fights with small random differences (crits, targeting). Pure combat: no augments. Your level ${lvA}, theirs ${lvB} (from the number of units). Player damage = stage base + 1 per surviving enemy unit (current Riot rule, not confirmed for Set 19). A draw is a fight that hits the time limit.`));
    btn.disabled = false;
  }

  // Before the first run the box already has its final shape, with a hint on top.
  function idle() {
    const out = $('#sim-out');
    if (!out) return;
    out.replaceChildren(...frame(oppLevel(), { note: 'Press “Simulate my comp” to run the fights.' }));
    out.classList.add('idle');
  }

  return { run: () => { $('#sim-out').classList.remove('idle'); return run(); }, runVs: () => runVs(), idle };
}
