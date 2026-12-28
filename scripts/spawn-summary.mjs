import { games } from './update-spawn-stats.mjs';

export function summariseSpawn(snapshot) {
  const ownerDashboard = snapshot?.source === 'https://www.spawn.co/create/numbers';
  if (snapshot?.schemaVersion !== 1 || snapshot.period !== 'provider-all-time'
      || (!ownerDashboard && snapshot.source !== 'https://www.spawn.co/api/agent/v1/me/numbers')
      || !Array.isArray(snapshot.projects)) {
    throw new Error('Expected a verified Spawn snapshot.');
  }

  const capture = new Date(snapshot.capturedAt);
  const providerDay = new Date(`${snapshot.providerAsOf}T00:00:00.000Z`);
  if (!Number.isFinite(capture.getTime()) || capture.toISOString() !== snapshot.capturedAt
      || (ownerDashboard ? snapshot.providerAsOf !== null : (!Number.isFinite(providerDay.getTime()) || providerDay.toISOString().slice(0, 10) !== snapshot.providerAsOf))) {
    throw new Error('Invalid Spawn snapshot date.');
  }

  const seen = new Set();
  let plays = 0;
  for (const project of snapshot.projects) {
    const edition = games[project?.id];
    if (!edition || project.title !== edition[0] || seen.has(project.id)) {
      throw new Error('Unknown or duplicate Spawn edition.');
    }
    for (const field of ['plays', 'players', 'likes']) {
      if (ownerDashboard && field === 'likes' && project[field] === null) continue;
      if (!Number.isSafeInteger(project[field]) || project[field] < 0) {
        throw new Error('Incomplete Spawn metrics.');
      }
    }
    seen.add(project.id);
    plays += project.plays;
  }
  if (seen.size !== Object.keys(games).length || !Number.isSafeInteger(plays)) {
    throw new Error('Incomplete Spawn total.');
  }

  const date = new Intl.DateTimeFormat('en-AU', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(capture);
  return { plays, editions: seen.size, date };
}
