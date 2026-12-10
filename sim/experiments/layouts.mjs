// Does the simulator react to where units stand? Same Kayle comp, different layouts, same opponent boards.
import { readFileSync } from 'node:fs';
import { buildFromSnapshot } from '../../js/snapshot.js';
import { fightAll } from '../../js/simpanel.js';
const data = buildFromSnapshot(JSON.parse(readFileSync(new URL('../../config/snapshots/set19.source.json', import.meta.url), 'utf8')));
const boards = JSON.parse(readFileSync(process.argv[2] || '/tmp/boards.json', 'utf8')).boards;
const mk = (list) => list.map(([name, star, row, col]) => ({ name, star, items: [], pos: row * 7 + col }));
const L = {
  'carry back corner': [['Kayle',3,3,0],['Mel',2,3,6],['Yorick',2,0,3],['Locke',2,0,2],['Swain',2,0,4],['Galio',2,0,1],['Bard',2,2,3],['Olaf',2,0,5]],
  'carry back middle': [['Kayle',3,3,3],['Mel',2,3,6],['Yorick',2,0,3],['Locke',2,0,2],['Swain',2,0,4],['Galio',2,0,1],['Bard',2,2,1],['Olaf',2,0,5]],
  'carry in front': [['Kayle',3,0,3],['Mel',2,3,6],['Yorick',2,3,3],['Locke',2,3,2],['Swain',2,3,4],['Galio',2,1,1],['Bard',2,2,1],['Olaf',2,1,5]],
  'all on back row': [['Kayle',3,3,0],['Mel',2,3,1],['Yorick',2,3,2],['Locke',2,3,3],['Swain',2,3,4],['Galio',2,3,5],['Bard',2,3,6],['Olaf',2,2,3]],
};
const t0 = Date.now();
for (const [k, v] of Object.entries(L)) { const r = fightAll(data, mk(v), boards, { runs: 3, level: 8 }); console.log(k.padEnd(20), (r.winRate*100).toFixed(1)+'%', 'mid', (r.mid*100).toFixed(0), 'top', (r.top*100).toFixed(0)); }
console.log((Date.now()-t0)/1000+'s');
import { searchLayout } from '../../js/simpanel.js';
const bad = mk(L['carry in front']);
const r = await searchLayout(data, bad, boards);
console.log('search from bad layout', (r.before*100).toFixed(0)+'% ->', (r.after*100).toFixed(0)+'%', r.team.map(u=>u.name+':'+u.pos).join(' '));
const good = mk(L['carry back corner']);
const r2 = await searchLayout(data, good, boards);
console.log('search from good layout', (r2.before*100).toFixed(0)+'% ->', (r2.after*100).toFixed(0)+'%', r2.changed);
