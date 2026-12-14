import test from 'node:test';
import assert from 'node:assert/strict';
import { summariseSpawn } from '../scripts/spawn-summary.mjs';
import { games, buildSpawnAllowlist, sanitiseNumbers, collectSpawn } from '../scripts/update-spawn-stats.mjs';
const fixture = () => ({ ok: true, data: { asOf: '2026-11-14', earnings: { secret: 'private' }, games: Object.keys(games).map(appId => ({ appId, seatOwner: 'samfa12', email: 'private', windows: { all: { plays: 3, players: 2, likes: 1 } } })) } });
test('strict allowlist excludes raw/private fields and never sums players', () => {
 const result = sanitiseNumbers(fixture(), '2026-11-15T00:00:00.000Z');
 assert.equal(result.projects.length, 8);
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
 assert.equal(sanitiseNumbers(raw).projects.length,8);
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
 raw.data.games.push({ appId: 'f90ab728-1cac-4789-a655-2164d9b8860e', seatOwner: 'samfa12', windows: { all: { plays: 99, players: 88, likes: 77 } } });
 raw.data.games.push({ appId: 'toString', seatOwner: 'samfa12' });
 const snapshot = sanitiseNumbers(raw);
 for (const [id, title] of ids) assert.deepEqual(snapshot.projects.find(game => game.id === id), { id, title, plays: 3, players: 2, likes: 1 });
 assert.ok(!snapshot.projects.some(game => game.id === 'f90ab728-1cac-4789-a655-2164d9b8860e'));
 assert.throws(() => sanitiseNumbers({ ...raw, data: { ...raw.data, games: raw.data.games.filter(game => game.appId !== '62e39ad9-0f05-4993-a429-9fa158494b53') } }), /coverage changed/);
});


test('the public Spawn total uses the complete approved API capture', () => {
 const snapshot = sanitiseNumbers(fixture(), '2026-11-15T00:00:00.000Z');
 assert.deepEqual(summariseSpawn(snapshot), { plays: 24, editions: 8, date: '15 November 2026' });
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
