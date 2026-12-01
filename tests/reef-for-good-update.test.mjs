import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../reef-for-good/index.html', import.meta.url), 'utf8');
test('Chrome Coalition joins the November pledge without changing the historical update', () => {
  assert.match(page, /id="chrome-coalition-update-2026-11-11"/);
  assert.match(page, /href="https:\/\/wavedash\.com\/games\/chrome-coalition"/);
  assert.doesNotMatch(page, /four-game breakdown|across all four of my games/);

});

test('seven-day campaign activity is dated and distinct from donations', () => {
  const activity = page.match(/<section id="activity"[\s\S]*?<\/section>/)?.[0];
  assert.ok(activity);
  for (const text of ['6–12 November 2026', 'Australia/Sydney', '10:23–10:25 am AEDT', '12 November is partial', 'not a full November-to-date total', '300 plays · 19h 40m 45s', '51 plays · 1h 44m 7s', '7 plays · 8m 32s', '2 plays · 4m 17s', '0 plays · 0 playtime', '360 plays · 21h 37m 41s', 'not Creator Fund earnings or a donation amount']) assert.ok(activity.includes(text), `Missing ${text}`);
});


test('November ledger includes all seven confirmed allocations and records the Foundation receipt', () => {
  const ledger = page.match(/<section id="ledger"[\s\S]*?<\/section>/)?.[0];
  assert.ok(ledger);
  const rows = [...ledger.matchAll(/<dt>([^<]+)<\/dt><dd>US\$(\d+)\.(\d{2})<\/dd>/g)].map(([, title, usd, cents]) => [title, Number(usd) * 100 + Number(cents)]);
  assert.deepEqual(rows, [['Reef Sweep', 1889], ['Chrome Coalition: Online Destruction FPS', 115], ['The Last Guard 2: Hold the Wall', 97], ['The Last Guard', 52], ['Spin Vector', 13], ['Drink', 6], ['Dust on the River', 5]]);
  assert.equal(rows.reduce((total, [, cents]) => total + cents, 0), 2177);
  assert.match(ledger, /<strong>US\$21\.77<\/strong>/);
  assert.match(ledger, /My minimum pledge<\/dt><dd>A\$50<\/dd>/);
  assert.match(ledger, /Donation total on Foundation receipt<\/dt><dd><strong>A\$56\.25<\/strong>/);
  assert.match(ledger, /Earnings confirmed · Donation made/);
  assert.doesNotMatch(page, /across (?:these )?five games|five-game breakdown|November statement pending/);
  assert.doesNotMatch(ledger, /CapySurf|Kyler|Pending payment/);
  assert.ok(ledger.includes('href="/reef-for-good/reef-for-good-november-2026-receipt-redacted.pdf">View the redacted Foundation receipt (PDF)</a>'));
});

test('closed campaign shows confirmed community gifts separately and still links to every November game', () => {
  const ledger = page.indexOf('id="ledger"');
  const supporters = page.indexOf('id="community-contributions"');
  const play = page.indexOf('id="play"');
  assert.ok(ledger > 0 && supporters > ledger && play > supporters);
  const community = page.match(/<section id="community-contributions"[\s\S]*?<\/section>/)?.[0];
  assert.match(community, /Kyler Blue<\/a> made a personal donation/);
  assert.match(community, /Out of Tokens Studio<\/a>.*also made a separate donation/);
  assert.match(community, /match.*estimated, so it isn.t counted as paid/);
  assert.match(page, /new plays do not count towards the closed November fundraiser/);
  assert.doesNotMatch(page, /donation details and confirmation still to come|final amount and donation confirmation will be recorded/);
  const games = page.match(/<section id="play"[\s\S]*?<\/section>/)?.[0];
  assert.deepEqual(
    [...games.matchAll(/href="https:\/\/wavedash\.com\/games\/([^"]+)"/g)].map(([, slug]) => slug).sort(),
    ['chrome-coalition', 'drink', 'dust-on-the-river', 'reef-sweep', 'spin-vector', 'the-last-guard', 'the-last-guard-2-hold-the-wall'],
  );
});
