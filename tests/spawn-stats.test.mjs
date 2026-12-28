import test from 'node:test';
import assert from 'node:assert/strict';
import { summariseSpawn } from '../scripts/spawn-summary.mjs';
import { games, buildSpawnAllowlist, sanitiseNumbers, collectSpawn } from '../scripts/update-spawn-stats.mjs';
import { sanitiseOwnerDashboard, OWNER_SOURCE } from '../scripts/import-spawn-owner-stats.mjs';
const fixture = () => ({ ok: true, data: { asOf: '2026-11-14', earnings: { secret: 'private' }, games: Object.keys(games).map(appId => ({ appId, seatOwner: 'samfa12', email: 'private', windows: { all: { plays: 3, players: 2, likes: 1 } } })) } });
test('strict allowlist excludes raw/private fields and never sums players', () => {
 const result = sanitiseNumbers(fixture(), '2026-11-15T00:00:00.000Z');
 assert.equal(result.projects.length, 26);
 assert.ok(!JSON.stringify(result).includes('private'));
 assert.equal(result.players, undefined);
 assert.equal(result.period, 'provider-all-time');
});
test('missing, duplicate and malformed coverage fail closed', () => {
 for (const mutate of [r => r.data.games.pop(), r => r.data.games.push(r.data.games[0]), r => r.data.games[0].windows.all.plays = null, r => r.data.games[0].seatOwner = 'other']) {
  const raw = fixture(); mutate(raw); assert.throws(() => sanitiseNumbers(raw));
 }
});
test('unknown games are not silently published', () => {
 const raw = fixture(); raw.data.games.push({appId:'unreviewed',seatOwner:'samfa12'});
 assert.equal(sanitiseNumbers(raw).projects.length,26);
});
test('HTTP and network errors never include credentials or response body', async () => {
 await assert.rejects(collectSpawn({ token: 'private', fetchImpl: async () => ({ok:false,status:401}) }), /HTTP 401/);
 await assert.rejects(collectSpawn({ token: 'private', fetchImpl: async () => { throw new Error('private'); } }), e => !e.message.includes('private'));
});

test('new verified games are published with canonical titles and aggregate fields only', () => {
 const ids = new Map([
  ['62e39ad9-0f05-4993-a429-9fa158494b53', 'Sober'],
  ['bca9f2ce-1a7c-486b-9c57-a3b122eb1dae', 'Dust on the River: Spawn Edition'],
 ]);
 const raw = fixture();
 raw.data.games.push({ appId: 'ffffffff-ffff-4fff-afff-ffffffffffff', seatOwner: 'samfa12', windows: { all: { plays: 99, players: 88, likes: 77 } } });
 raw.data.games.push({ appId: 'toString', seatOwner: 'samfa12' });
 const snapshot = sanitiseNumbers(raw);
 for (const [id, title] of ids) assert.deepEqual(snapshot.projects.find(game => game.id === id), { id, title, plays: 3, players: 2, likes: 1 });
 assert.ok(!snapshot.projects.some(game => game.id === 'ffffffff-ffff-4fff-afff-ffffffffffff'));
 assert.throws(() => sanitiseNumbers({ ...raw, data: { ...raw.data, games: raw.data.games.filter(game => game.appId !== '62e39ad9-0f05-4993-a429-9fa158494b53') } }), /coverage changed/);
});


test('the public Spawn total uses the complete approved API capture', () => {
 const snapshot = sanitiseNumbers(fixture(), '2026-11-15T00:00:00.000Z');
 assert.deepEqual(summariseSpawn(snapshot), { plays: 78, editions: 26, date: '15 November 2026' });
 for (const change of [
  row => { row.source = 'owner-dashboard'; },
  row => { row.period = 'this-week'; },
  row => { row.capturedAt = null; },
  row => { row.providerAsOf = '2026-02-31'; },
  row => { row.projects.pop(); },
  row => { row.projects[0] = row.projects[1]; },
  row => { row.projects[0].id = 'unreviewed'; },
  row => { row.projects[0].title = 'Different edition'; },
  row => { row.projects[0].plays = -1; },
  row => { row.projects[0].players = '2'; },
  row => { delete row.projects[0].likes; },
 ]) {
  const invalid = structuredClone(snapshot);
  change(invalid);
  assert.throws(() => summariseSpawn(invalid));
 }
});

test('catalogue rejects duplicate IDs, duplicate slugs and malformed IDs', () => {
 const one = { appId: '62e39ad9-0f05-4993-a429-9fa158494b53', title: 'Sober', slug: 'sober' };
 assert.throws(() => buildSpawnAllowlist([one, { ...one, slug: 'another-game' }]), /Duplicate/);
 assert.throws(() => buildSpawnAllowlist([one, { ...one, appId: 'bca9f2ce-1a7c-486b-9c57-a3b122eb1dae' }]), /Duplicate/);
 assert.throws(() => buildSpawnAllowlist([{ ...one, appId: '__proto__' }]), /Invalid/);
});

const ownerFixture = () => ({
  source: OWNER_SOURCE, period: 'provider-all-time', capturedAt: '2026-12-28T01:57:00.000Z',
  rows: Object.values(games).map(([, slug]) => ({slug, plays:3, players:2, likes:1, earnings:'private'})),
  account: 'private',
});
test('owner dashboard capture covers all 26 reviewed games and excludes private fields', () => {
  const raw=ownerFixture();
  raw.rows[0].likes=null;
  raw.rows[1].likes=0;
  const result=sanitiseOwnerDashboard(raw);
  assert.equal(result.source,OWNER_SOURCE);
  assert.equal(result.providerAsOf,null);
  assert.equal(result.projects[0].likes,null);
  assert.equal(result.projects[1].likes,0);
  assert.equal(result.players,undefined);
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.deepEqual(summariseSpawn(result),{plays:78,editions:26,date:'28 December 2026'});
});
test('owner dashboard rejects partial or invalid data, emulator slugs, and ambiguous dates', () => {
  for (const change of [
    r=>r.rows.pop(),
    r=>r.rows.push(r.rows[0]),
    r=>r.rows[0].slug='spawn64',
    r=>r.rows[0].plays=null,
    r=>r.rows[0].players=-1,
    r=>delete r.rows[0].likes,
    r=>r.rows[0].likes='0',
    r=>r.capturedAt='2026-12-28',
    r=>r.period='this-week',
    r=>r.source='unverified',
  ]) {
    const raw=ownerFixture(); change(raw); assert.throws(()=>sanitiseOwnerDashboard(raw));
  }
  const result=sanitiseOwnerDashboard(ownerFixture());
  result.providerAsOf='2026-12-27';
  assert.throws(()=>summariseSpawn(result));
});
test('approved catalogue keeps both Last Guard editions separate and excludes emulators and other experiences',()=>{
  const slugs=Object.values(games).map(([,slug])=>slug);
  assert.equal(slugs.length,26);
  for(const slug of ['samfa12-s-the-last-guard-spawn-edition','the-last-guard-spawn-7-edition-2','explorers','1942','i-have-a-printer','simpson-desert-crossing-simulator']) assert.ok(slugs.includes(slug));
  for(const slug of ['spawn64','spawn-ds','spawnboy','spawntendo','super-spawntendo','spawncast','spawncube','spawn-3ds','samfa12-s-bookshop','spawn-7-bench','billions-of-years-interactive-music-video','permission-to-fall-interactive-music-video','pull-up-another-chair-merry-xmas']) assert.ok(!slugs.includes(slug));
});
