// Builds pseo-sitemap.xml from the HTML files actually present in pseo-pages/.
// Run: node scripts/generate-pseo-sitemap.mjs   (CI runs it on every push touching pseo-pages/)
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'pseo-pages');
const ORIGIN = 'https://digitech-hr.net';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// index.json is a fallback source of dates; pages themselves win.
const indexDates = {};
const indexPath = join(DIR, 'index.json');
if (existsSync(indexPath)) {
  for (const e of JSON.parse(readFileSync(indexPath, 'utf8'))) indexDates[e.path] = e.publishedAt;
}

export function entryFor(file, html) {
  if (/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html)) return null;
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)?.[1]
    ?? `${ORIGIN}/pseo-pages/${file}`;
  const date = html.match(/"dateModified"\s*:\s*"([^"]+)"/)?.[1]
    ?? html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1]
    ?? indexDates[`/pseo-pages/${file}`];
  // Take the calendar date as written; converting to UTC could shift it a day for +05:30 timestamps.
  const lastmod = date && !isNaN(Date.parse(date)) ? date.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null : null;
  return { loc: canonical, lastmod };
}

// self-check
assert.deepEqual(
  entryFor('x.html', '<link rel="canonical" href="https://a.b/x.html" /><script>{"datePublished":"2026-01-02T00:00:00Z"}</script>'),
  { loc: 'https://a.b/x.html', lastmod: '2026-01-02' });
assert.equal(entryFor('x.html', '{"datePublished":"2026-01-02T01:00:00+05:30"}').lastmod, '2026-01-02');
assert.equal(entryFor('x.html', '<meta name="robots" content="noindex">'), null);

const entries = readdirSync(DIR)
  .filter((f) => f.endsWith('.html'))
  .sort()
  .map((f) => entryFor(f, readFileSync(join(DIR, f), 'utf8')))
  .filter(Boolean);

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map((e) => `    <url>
        <loc>${esc(e.loc)}</loc>${e.lastmod ? `
        <lastmod>${e.lastmod}</lastmod>` : ''}
    </url>`).join('\n')}
</urlset>
`;

writeFileSync(join(ROOT, 'pseo-sitemap.xml'), xml);
console.log(`pseo-sitemap.xml: ${entries.length} URL(s)`);
