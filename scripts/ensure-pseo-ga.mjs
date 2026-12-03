// For every pseo-pages/*.html: removes the baked-in psd-expo-lock scroll lock from <html>,
// and adds the GA4 tag from index.html to any <head> that lacks it. Idempotent.
// Run: node scripts/ensure-pseo-ga.mjs   (CI runs it on every push touching pseo-pages/)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'pseo-pages');
const ID = 'G-5LS8V0GXE8';

const home = readFileSync(join(ROOT, 'index.html'), 'utf8');
const start = home.indexOf('<!-- Google tag (gtag.js) -->');
const end = home.indexOf('</script>', start) + '</script>'.length;
assert(start >= 0 && end > start && home.slice(start, end).includes(ID), 'GA snippet not found in index.html');
const SNIPPET = home.slice(start, end);

// The publisher snapshots the homepage while its expo popup is open, baking the popup's
// scroll lock into <html> without the popup that releases it. Strip it from the <html> tag only.
export function withoutLock(html) {
  return html.replace(/<html\b[^>]*>/i, (tag) => tag
    .replace(/\sclass=(["'])([^"']*)\1/i, (_, q, cls) => {
      const rest = cls.split(/\s+/).filter((c) => c && c !== 'psd-expo-lock').join(' ');
      return rest ? ` class=${q}${rest}${q}` : '';
    }));
}

export function withGa(html) {
  if (html.includes(ID) || !/<\/head>/i.test(html)) return html;
  return html.replace(/<\/head>/i, `${SNIPPET}\n</head>`);
}

// self-check: injects once, never twice
const once = withGa('<head><title>t</title></head><body></body>');
assert(once.includes(ID) && withGa(once) === once);
assert.equal(withoutLock('<html lang="en" class="psd-expo-lock"><body class="psd-expo-lock">'), '<html lang="en"><body class="psd-expo-lock">');
assert.equal(withoutLock('<html class="a psd-expo-lock b" lang="en">'), '<html class="a b" lang="en">');
assert.equal(withoutLock('<html lang="en">'), '<html lang="en">');

let updated = 0;
for (const f of readdirSync(DIR).filter((f) => f.endsWith('.html'))) {
  const p = join(DIR, f), html = readFileSync(p, 'utf8'), out = withGa(withoutLock(html));
  if (out !== html) { writeFileSync(p, out); updated++; console.log(`updated: ${f}`); }
}
console.log(`PSEO page check done, ${updated} page(s) updated`);
