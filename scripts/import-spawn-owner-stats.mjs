import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { games } from './update-spawn-stats.mjs';
import { summariseSpawn } from './spawn-summary.mjs';

export const OWNER_SOURCE = 'https://www.spawn.co/create/numbers';

// Input is a manually verified All time creator dashboard capture, never a raw export.
// Missing likes are explicitly null, not zero. Every approved slug must appear once.
export function sanitiseOwnerDashboard(input) {
  if (input?.source !== OWNER_SOURCE || input.period !== 'provider-all-time' || !Array.isArray(input.rows)) {
    throw new Error('Expected a verified all-time owner dashboard capture.');
  }
  const bySlug = new Map(Object.entries(games).map(([id, [title, slug]]) => [slug, { id, title }]));
  const seen = new Set();
  const projects = input.rows.map(row => {
    const game = bySlug.get(row?.slug);
    if (!game || seen.has(row.slug)) throw new Error('Unknown or duplicate approved game slug.');
    seen.add(row.slug);
    for (const field of ['plays', 'players', 'likes']) {
      if (field === 'likes' && row[field] === null) continue;
      if (!Number.isSafeInteger(row[field]) || row[field] < 0) throw new Error('Incomplete owner dashboard metrics.');
    }
    return { ...game, plays: row.plays, players: row.players, likes: row.likes };
  });
  const snapshot = {
    schemaVersion: 1, capturedAt: input.capturedAt, providerAsOf: null,
    period: 'provider-all-time', source: OWNER_SOURCE,
    note: 'All-time figures captured from the Spawn creator dashboard for the 26 reviewed published games. Emulators and non-game experiences excluded. Provider cutoff is not specified; some counters may include live activity. Player counts are per game. Missing likes are not reported; no revenue or personal data included.',
    projects,
  };
  summariseSpawn(snapshot);
  return snapshot;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[2]) throw new Error('Usage: node scripts/import-spawn-owner-stats.mjs <verified sanitized capture.json>');
    const snapshot = sanitiseOwnerDashboard(JSON.parse(await readFile(process.argv[2], 'utf8')));
    const target = fileURLToPath(new URL('../data/spawn-stats.json', import.meta.url));
    await writeFile(`${target}.tmp`, JSON.stringify(snapshot, null, 2) + '\n');
    await rename(`${target}.tmp`, target);
    console.log(`Updated sanitized owner dashboard snapshot (${snapshot.projects.length} games).`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
