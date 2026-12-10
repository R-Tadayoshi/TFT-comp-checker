// Downloads recent high-elo TFT lobbies from the Riot API (tft-league-v1 + tft-match-v1) and keeps only
// what the simulator test needs: every player's final board (units, stars, items), traits and placement.
//
//   RIOT_API_KEY=... node scripts/fetch-matches.mjs --platform euw1 --region europe --matches 100 --out data/matches
//
// Respects development-key limits (20 requests / 1 s, 100 / 2 min) by pacing at ~0.8 requests per second.

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { writeSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, l) => (v.startsWith('--') ? [...a, [v.slice(2), l[i + 1]]] : a), []));
const KEY = process.env.RIOT_API_KEY;
// In GitHub Actions, "::error::" lines show up as annotations, readable without the full log.
const fail = (msg) => { writeSync(1, `::error::${msg}\n`); process.exit(1); };
process.on('unhandledRejection', (e) => fail(String(e && e.message || e)));
process.on('uncaughtException', (e) => fail(String(e && e.message || e)));
if (!KEY) fail('RIOT_API_KEY is not set (add it under Settings > Secrets and variables > Actions).');
const PLATFORM = args.platform || 'euw1';
const REGION = args.region || 'europe';
const WANT = Number(args.matches || 100);
const PLAYERS = Number(args.players || Math.max(60, WANT));
const OUT = args.out || 'data/matches';
const PACE_MS = Number(args.pace || 1250);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function riot(host, path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = last + PACE_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const res = await fetch(`https://${host}.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': KEY } });
    if (res.status === 429) { await sleep(1000 * Number(res.headers.get('retry-after') || 10)); continue; }
    if (res.status >= 500) { await sleep(3000); continue; }
    if (!res.ok) throw new Error(`${res.status} on ${path}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }
  throw new Error(`gave up on ${path}`);
}

function slim(m) {
  const i = m.info;
  return {
    id: m.metadata.match_id,
    set: i.tft_set_number, setCore: i.tft_set_core_name, version: i.game_version, queue: i.queue_id,
    datetime: i.game_datetime, length: i.game_length,
    players: i.participants.map((p) => ({
      placement: p.placement, level: p.level, gold: p.gold_left, lastRound: p.last_round,
      traits: (p.traits || []).filter((t) => t.tier_current > 0).map((t) => ({ name: t.name, units: t.num_units, tier: t.tier_current, style: t.style })),
      units: (p.units || []).map((u) => ({ id: u.character_id, star: u.tier, rarity: u.rarity, items: u.itemNames || [] })),
    })),
  };
}

const ladder = [];
for (const tier of ['challenger', 'grandmaster', 'master']) {
  const league = await riot(PLATFORM, `/tft/league/v1/${tier}?queue=RANKED_TFT`);
  ladder.push(...league.entries.sort((a, b) => b.leaguePoints - a.leaguePoints));
}
// --ranks plat: also sample Diamond, Emerald and Platinum (the same range MetaTFT shows, Platinum and above)
let pool = ladder.map((e) => e.puuid).filter(Boolean);
if ((args.ranks || 'plat') === 'plat') {
  const below = [];
  for (const tier of ['DIAMOND', 'EMERALD', 'PLATINUM']) {
    try {
      const page = await riot(PLATFORM, `/tft/league/v1/entries/${tier}/I?queue=RANKED_TFT&page=1`);
      below.push(...page.map((e) => e.puuid).filter(Boolean));
    } catch (e) { console.log(`::warning::could not list ${tier}: ${e.message}`); }
  }
  // keep roughly a third of the players from the apex tiers and the rest from Diamond to Platinum
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const apex = shuffle(pool).slice(0, Math.ceil(PLAYERS / 3));
  pool = [...apex, ...shuffle(below)];
}
const puuids = [...new Set(pool)].slice(0, PLAYERS);
console.log(`ladder: ${puuids.length} players from ${PLATFORM}`);

await mkdir(OUT, { recursive: true });
const indexPath = `${OUT}/index.json`;
let seen = [];
try { seen = JSON.parse(await readFile(indexPath, 'utf8')); } catch {}
const have = new Set(seen.map((s) => s.id));

const ids = new Set();
for (const p of puuids) {
  if (ids.size >= WANT * 2) break;
  const list = await riot(REGION, `/tft/match/v1/matches/by-puuid/${p}/ids?count=20`);
  for (const id of list) if (!have.has(id)) ids.add(id);
}
console.log(`candidate matches: ${ids.size}`);

const saved = [];
const sets = {};
for (const id of ids) {
  if (saved.length >= WANT) break;
  let m;
  try { m = await riot(REGION, `/tft/match/v1/matches/${id}`); } catch (e) { console.warn(e.message); continue; }
  const s = slim(m);
  sets[s.set] = (sets[s.set] || 0) + 1;
  if (s.queue !== 1100) continue; // ranked only
  await writeFile(`${OUT}/${id}.json`, JSON.stringify(s));
  saved.push({ id, set: s.set, version: s.version, datetime: s.datetime });
}
await writeFile(indexPath, JSON.stringify([...seen, ...saved]));
console.log(`::notice::saved ${saved.length} ranked lobbies; sets seen: ${JSON.stringify(sets)}`);
