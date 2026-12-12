import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const securityDir = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(securityDir, "../..");
const config = JSON.parse(await readFile(path.join(securityDir, "marketing-response-headers.json"), "utf8"));
const sitemap = await readFile(path.join(siteRoot, "sitemap.xml"), "utf8");
const sitemapPaths = [...sitemap.matchAll(/<loc>https:\/\/samfa12\.com([^<]*)<\/loc>/g)].map((match) => decodeURIComponent(match[1]));
const expectedExclusions = [
  "/games/bug-swarm/",
  "/games/cursed-cutter/",
  "/games/briarhold/play/",
  "/apps/what-would-win/",
  "/apps/pocket-chordsmith/",
  "/apps/pocket-dj/",
  "/apps/pocket-audio-handoff/",
];

assert.equal(sitemapPaths.length, 78, "recheck the reviewed route inventory if the sitemap changes");
assert.equal(new Set(sitemapPaths).size, sitemapPaths.length, "sitemap paths must be unique");
assert.deepEqual(config.excludedSitemapPaths, expectedExclusions);
assert.deepEqual([...config.routeWhitelist, ...config.excludedSitemapPaths].sort(), [...sitemapPaths].sort(), "whitelist and exclusions must account for every sitemap path exactly once");
assert.equal(config.routeWhitelist.length, 71);
assert.equal(config.rolloutMode, "report-only");
assert.equal(config.existingEnforcedCsp, "preserve");

for (const route of sitemapPaths) {
  const htmlPath = route === "/" ? "index.html" : path.join(route.slice(1), "index.html");
  await stat(path.join(siteRoot, htmlPath));
}

const setValue = (values) => `{${values.map((value) => JSON.stringify(value)).join(" ")}}`;
const expectedExpression = `(http.host in ${setValue(config.hostname)}) and http.request.uri.path in ${setValue(config.routeWhitelist)}`;
assert.equal(config.expression, expectedExpression, "Cloudflare expression must exactly match the explicit route allowlist");
for (const path of ["/", "/apps/", "/games/reef-sweep/", "/games/bug-swarm/", "/games/cursed-cutter/", "/games/briarhold/play/"]) {
  assert.equal(config.routeWhitelist.includes(path), !config.excludedSitemapPaths.includes(path), `route scope: ${path}`);
}
assert.ok(config.routeWhitelist.includes("/apps/"), "Apps hub is a marketing page");
assert.ok(config.routeWhitelist.includes("/games/reef-sweep/"), "Reef Sweep marketing page is active");

const csp = config.headers["Content-Security-Policy-Report-Only"];
assert.ok(csp, "staged policy must be Report-Only");
for (const directive of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'"]) {
  assert.ok(csp.includes(directive), `missing CSP directive: ${directive}`);
}
assert.ok(!csp.includes("upgrade-insecure-requests"), "Report-Only policy must not contain upgrade-insecure-requests");
for (const source of [
  "https://fonts.googleapis.com",
  "https://fonts.gstatic.com",
  "https://www.clarity.ms",
  "https://*.clarity.ms",
  "https://c.bing.com",
  "https://static.cloudflareinsights.com",
  "https://cloudflareinsights.com",
  "https://docs.google.com",
  "https://forms.gle",
]) {
  assert.ok(csp.includes(source), `missing required external source: ${source}`);
}
assert.match(config.headers["Permissions-Policy"], /payment=\(\)/);
assert.match(config.headers["Permissions-Policy"], /usb=\(\)/);
for (const header of ["X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy"]) {
  assert.ok(config.headers[header], `missing header: ${header}`);
}

console.log(`Validated all ${sitemapPaths.length} sitemap HTML paths: ${config.routeWhitelist.length} whitelisted, ${config.excludedSitemapPaths.length} excluded.`);
