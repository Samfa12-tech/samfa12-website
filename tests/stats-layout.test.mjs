import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {preserveWithdrawnItch} from '../scripts/marketplace/withdrawn-itch.mjs';
import {storefrontCardPeriod} from '../scripts/marketplace/stats-card-period.mjs';

test('Steam report separates game and soundtrack without double-counting the aggregate', async () => {
 const report = JSON.parse(await readFile(new URL('../data/steam-sales-report.json', import.meta.url), 'utf8'));
 const market = JSON.parse(await readFile(new URL('../data/public-stats.json', import.meta.url), 'utf8'));
 const html = await readFile(new URL('../stats/index.html', import.meta.url), 'utf8');
 for (const key of ['grossUnits','returnedUnits','netUnits']) assert.equal(report.projects.reduce((sum,p)=>sum+p[key],0),report.totals[key]);
 assert.equal(report.projects.find(p=>p.productId==='1543161').netUnits,24);
 assert.equal(report.projects.find(p=>p.productId==='1543580').netUnits,4);
 if (market.projects.steam.length === 1 && market.projects.steam[0].appId === '4419290' && ['grossUnits','returnedUnits','netUnits'].every(key=>report.totals[key]===market.totals.steam[key])) {
  assert.ok(html.includes('<h3>Drink Soundtrack</h3>'));
  assert.ok(html.includes('2025-11-16 to 2026-11-14'));
  assert.ok(html.includes('Paid units, not unique customers'));
 }
});
test('withdrawn itch destinations removed, counts retained, surviving links untouched',()=>{
 const old={id:'1',title:'ToKnight',url:'https://samfa12.itch.io/toknight',views:100,downloads:5,purchases:2};
 const sober={...old,id:'2',title:'Sober',url:'https://samfa12.itch.io/sober'};
 const result=preserveWithdrawnItch({projects:[sober]},[old]);
 assert.equal(result.projects.find(p=>p.id==='1').url,'');assert.equal(result.projects.find(p=>p.id==='1').listingStatus,'withdrawn');assert.equal(result.projects.find(p=>p.id==='2').url,sober.url);assert.equal(result.totals.views,200);
 const again=preserveWithdrawnItch({projects:[sober]},result.projects);assert.deepEqual(again,result);
});
test('all platforms have individual static cards in the same release grid',async()=>{
 const html=await readFile(new URL('../stats/index.html',import.meta.url),'utf8');
 assert.ok(!html.includes('audience-title'));assert.ok(!html.includes('Played on Spawn'));assert.equal((html.match(/data-marketplace-projects/g)||[]).length,1);
 for(const platform of ['itch.io','Steam','Google Play','Amazon KDP','Wavedash','Spawn'])assert.ok(html.includes(`<p class="technical-label">${platform}</p>`));
 const wavedash=JSON.parse(await readFile(new URL('../data/wavedash-stats.json',import.meta.url),'utf8')); for(const game of wavedash.projects.filter(game=>!game.unavailable)) assert.ok(html.includes(game.timePlayed));assert.ok(html.includes('final day partial'));assert.ok(!html.includes('Historical listing: no longer available'));
 assert.ok(!html.includes('href="https://samfa12.itch.io/toknight'));
 const js=await readFile(new URL('../script.js',import.meta.url),'utf8');assert.ok(!js.includes('marketplaceProjects.replaceChildren'));
});

test('withdrawn itch book cards stay hidden while supported exceptions remain', async () => {
 const html = await readFile(new URL('../stats/index.html', import.meta.url), 'utf8');
 const stats = JSON.parse(await readFile(new URL('../data/public-stats.json', import.meta.url), 'utf8'));
 const cards = [...html.matchAll(/<article class="stats-project-panel">[\s\S]*?<\/article>/g)].map(match => match[0]).filter(card => card.includes('<p class="technical-label">itch.io</p>'));
 for (const project of stats.projects.itch.filter(project => project.listingStatus === 'withdrawn')) {
   assert.ok(!cards.some(card => card.includes(`<h3>${project.title}</h3>`)), project.title);
 }
 for (const title of ['Article 18', 'Backwater (Vertical Slice Prototype)', 'Dust on the River', 'Sober: A novel set in the world of Drink (Amazon)']) {
   assert.ok(cards.some(card => card.includes(`<h3>${title}</h3>`)), title);
 }
 assert.equal(cards.length, stats.projects.itch.filter(project => project.listingStatus !== 'withdrawn').length);
});

test('browser platform summaries preserve distinct reporting scopes and filters progressively enhance cards', async () => {
 const html=await readFile(new URL('../stats/index.html',import.meta.url),'utf8');
 const wavedash=JSON.parse(await readFile(new URL('../data/wavedash-stats.json',import.meta.url),'utf8'));
 const spawn=JSON.parse(await readFile(new URL('../data/spawn-stats.json',import.meta.url),'utf8'));
 const summary=html.match(/<template data-browser-platform-summary>([\s\S]*?)<\/template>/)[1];
 const spawnCard=html.match(/<article [^>]*data-spawn-summary>[\s\S]*?<\/article>/)[0];
 assert.ok(summary.includes(new Intl.NumberFormat('en-AU').format(wavedash.projects.filter(p=>!p.unavailable).reduce((sum,p)=>sum+p.plays,0))));
 assert.ok(spawnCard.includes(`<dt>Lifetime plays</dt><dd>${new Intl.NumberFormat('en-AU').format(spawn.projects.reduce((sum,p)=>sum+p.plays,0))}</dd>`));
 assert.ok(spawnCard.includes(`Across ${spawn.projects.length} tracked editions.`));
 assert.match(spawnCard, /Snapshot captured \d{1,2} [A-Z][a-z]+ \d{4} \(UTC\)/);
 assert.equal(html.split('<dt>Lifetime plays</dt>').length - 1, 1);
 assert.ok(!summary.includes('>Spawn<'));
 assert.ok(summary.includes('Rolling snapshot, not lifetime'));
 assert.ok(!summary.includes('Players'));
 assert.ok(html.includes('data-stats-filters hidden'));
 assert.ok(html.includes('id="stats-release-grid"'));
 assert.ok(html.includes('data-stats-filter-status role="status" aria-live="polite"'));
});

test('marketplace refresh does not relabel carried KDP totals', async () => {
 const market = JSON.parse(await readFile(new URL('../data/public-stats.json', import.meta.url), 'utf8'));
 const html = await readFile(new URL('../stats/index.html', import.meta.url), 'utf8');
 const cards = [...html.matchAll(/<article class="stats-project-panel">[\s\S]*?<\/article>/g)].map(match => match[0]);
 const kdp = cards.filter(card => card.includes('<p class="technical-label">Amazon KDP</p>'));
 const before = '2026-12-14T00:00:00Z', after = '2026-12-21T00:00:00Z';
 assert.equal(storefrontCardPeriod('amazon', before), storefrontCardPeriod('amazon', after));
 assert.notEqual(storefrontCardPeriod('itch', before), storefrontCardPeriod('itch', after));
 assert.equal(kdp.length, market.projects.amazon.length);
 for (const card of kdp) {
  assert.ok(card.includes('Recorded totals from prior KDP reports; carried forward'));
  assert.ok(!card.includes('Lifetime figures; refreshed'));
 }
 const concubine = kdp.find(card => card.includes('<h3>Concubine</h3>'));
 const row = market.projects.amazon.find(project => project.title === 'Concubine');
 if (row.pagesReadUpdatedAt) assert.ok(concubine.includes(`KENP read updated ${row.pagesReadUpdatedAt}`));
 const itch = cards.filter(card => card.includes('<p class="technical-label">itch.io</p>'));
 assert.ok(itch.every(card => card.includes(storefrontCardPeriod('itch', market.generatedAt))));
});

test('all approved Spawn card counts and unknown likes render without guessing', async () => {
 const data = JSON.parse(await readFile(new URL('../data/spawn-stats.json', import.meta.url), 'utf8'));
 const html = await readFile(new URL('../stats/index.html', import.meta.url), 'utf8');
 const cards = [...html.matchAll(/<article class="stats-project-panel">[\s\S]*?<\/article>/g)].map(m=>m[0]).filter(c=>c.includes('>Spawn<'));
 assert.equal(cards.length,26);
 for(const p of data.projects) {
   const title=p.title.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
   const card=cards.find(c=>c.includes('<h3>'+title+'</h3>'));
   assert.ok(card,p.title);
   for(const [label,value] of [['Plays',p.plays],['Players',p.players],['Likes',p.likes]]) {
     assert.ok(card.includes('<dt>'+label+'</dt><dd>'+(value===null?'Not reported':new Intl.NumberFormat('en-AU').format(value))+'</dd>'),p.title+' '+label);
   }
 }
 assert.ok(html.includes('excluding emulators and non-game experiences'));
});
