// Shared helpers for guard.mjs, normalize.mjs and build.mjs. Node built-ins only.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE_NAME = 'PS Digitech Guides'; // the one place where the name of this site is set
export const COMPANY = 'PS Digitech';
export const TITLE_SUFFIX = ' | PS Digitech';
export const ORIGIN = 'https://digitech-hr.net';
export const ORG_ID = `${ORIGIN}/#organization`;
// LATER: add parentOrganization + sameAs for the main site when approved
export const LINKEDIN = 'https://www.linkedin.com/company/psdigitech-hr/';
export const GA_ID = 'G-5LS8V0GXE8';
export const OG_IMAGE = `${ORIGIN}/assets/og-image.jpg`;
export const LOGO = `${ORIGIN}/assets/psd-logo-transparent.png`;

export const ROOT = process.env.SITE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = join(ROOT, 'pseo-pages');
export const at = (...p) => join(ROOT, ...p);
export const read = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

let written = 0;
export const writtenCount = () => written;
/** Writes only when the content really changed (line endings do not count as a change). */
export function writeIfChanged(path, text) {
  if (existsSync(path) && read(path) === text) return false;
  writeFileSync(path, text);
  written++;
  console.log(`written: ${path.slice(ROOT.length + 1).replace(/\\/g, '/')}`);
  return true;
}

/** Loud warning: shows in the Actions summary and in a local terminal. */
export function warn(msg) {
  console.log(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : `\n!!! WARNING: ${msg}\n`);
}

// index.html is the guides page itself, never a guide.
export const guideFiles = (dir = DIR) => readdirSync(dir).filter((f) => f.endsWith('.html') && f !== 'index.html').sort();
export const slugOf = (f) => f.replace(/\.html$/, '');
export const guidePath = (slug) => `/pseo-pages/${slug}.html`;

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const decode = (s) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
export const textOf = (html) => decode(html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/?(a|strong|em|b|i|span|time)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const MAIN = '<main class="pseo-generated-content';
export function splitMain(html) {
  const a = html.indexOf(MAIN);
  const b = html.indexOf('</main>', a);
  return a < 0 || b < 0 ? null : { before: html.slice(0, a), main: html.slice(a, b), after: html.slice(b) };
}

const pick = (html, re) => decode((html.match(re) || [])[1] || '').trim();
/** Everything the scripts need to know about one guide, read from its own HTML. */
export function parseGuide(slug, html) {
  const m = splitMain(html)?.main || '';
  const title = pick(html, /<title>([\s\S]*?)<\/title>/i);
  const h1 = textOf((m.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
  const published = pick(html, /"datePublished"\s*:\s*"([^"]+)"/);
  return {
    slug, html, main: m, title, h1,
    short: title.replace(/\s*\|\s*PS( Digitech)?$/, '') || h1,
    description: pick(html, /<meta\s+name="description"\s+content="([^"]*)"/i),
    published, modified: pick(html, /"dateModified"\s*:\s*"([^"]+)"/) || published,
    faqs: [...m.matchAll(/<details class="faq-item">\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)]
      .map((x) => ({ q: textOf(x[1]), a: textOf(x[2]) })),
  };
}

export const day = (iso) => (iso.match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const niceDate = (iso) => { const [y, m, d] = day(iso).split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

export const waLink = (msg) => `https://wa.me/918583945291?text=${encodeURIComponent(msg).replace(/'/g, '%27')}`;
export const readIndex = (dir = DIR) => JSON.parse(read(join(dir, 'index.json')));
export const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

// ── keyword comparison (guard + reports) ──
const STOP = new Set(('a an and are as at be before between by can do does during for from guide guides how in into is it its not of on or our over '
  + 'service services consultancy consultancies consultant consultants should the their to versus vs what when which who why will with without '
  + 'you your s complete difference explained').split(' '));
export const words = (s) => [...new Set(decode(s).toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ')
  .filter((w) => w && !STOP.has(w)).map((w) => (w.length > 3 && !w.endsWith('ss') ? w.replace(/ies$/, 'y').replace(/s$/, '') : w)))];
export const keywordKey = (s) => words(s).sort().join(' ');

/** Copies the shared header/footer/head partials into a page, as the deploy service does. */
export function syncPartials(html, { head, header, footer }) {
  const put = (h, re, text) => h.replace(re, () => text);
  html = put(html, /(?:<!-- lpb-header:start[^>]*-->\s*)?<nav id="nav"[\s\S]*?<\/nav>(?:\s*<!-- lpb-header:end -->)?/, header.trim());
  // The floating WhatsApp button follows </footer>. The markers keep both together, so the deploy service replaces them as one block.
  html = put(html, /(?:<!-- lpb-footer:start[^>]*-->\s*)?<footer (?:id="footer"|class="psd-footer")[^>]*>[\s\S]*?<\/footer>(?:\s*<a class="psd-wa"[\s\S]*?<\/a>)?(?:\s*<!-- lpb-footer:end -->)?/,
    `<!-- lpb-footer:start — edit partials/footer.html, not this block -->\n${footer.trim()}\n<!-- lpb-footer:end -->`);
  const block = `<!-- lpb-head:start — edit partials/head.html, not this block -->\n${head.trim()}\n<!-- lpb-head:end -->`;
  const re = /<!-- lpb-head:start[\s\S]*?<!-- lpb-head:end -->/;
  return re.test(html) ? put(html, re, block) : put(html, /<\/head>/i, `${block}\n</head>`);
}
export const partials = () => ({ head: read(at('partials/head.html')), header: read(at('partials/header.html')), footer: read(at('partials/footer.html')) });

/** The GA4 tag as it stands on the homepage. */
export function gaSnippet() {
  const home = read(at('index.html'));
  const a = home.indexOf('<!-- Google tag (gtag.js) -->');
  const b = home.indexOf('</script>', a) + 9;
  const s = home.slice(a, b);
  if (a < 0 || !s.includes(GA_ID)) { warn('GA4 tag not found in index.html, so it cannot be added to other pages'); return ''; }
  return s;
}
