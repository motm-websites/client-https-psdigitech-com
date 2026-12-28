// Builds everything that depends on the full list of guides: related links, the guides page,
// the homepage guides block, both sitemaps and llms.txt. Dates come from the pages, never from git.
// Run: node scripts/build.mjs   (idempotent)
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as L from './lib.mjs';

const RELATED = 4;
const MIN_INBOUND = 3;
// Main service guides that should collect more internal links than the rest.
const BOOST = {
  'owner-s-engineering-consultant-india': 8,
  'lender-s-independent-engineer-services': 6,
  'project-management-consultancy-for-industrial-projects': 6,
  'infrastructure-project-management-consultancy': 6,
  'how-to-select-a-project-management-consultancy-for-a-cement-plant-project': 6,
};
const POPULAR = ['what-is-a-techno-economic-feasibility-report', 'what-is-a-detailed-project-report', 'how-much-does-project-management-consultancy-cost',
  'owner-s-engineering-consultant-india', 'lender-s-independent-engineer-services', 'how-to-select-a-project-management-consultancy-for-a-cement-plant-project'];

// ── the real files and index.json, read together ──
const index = L.readIndex();
const byIndex = new Map(index.map((e) => [e.slug, e]));
const files = L.guideFiles();
const guides = files.map((f) => L.parseGuide(L.slugOf(f), L.read(join(L.DIR, f))));
for (const g of guides) {
  if (!byIndex.has(g.slug)) L.warn(`${g.slug}.html exists but is missing in index.json (it is still listed everywhere)`);
  if (!g.published) { g.published = byIndex.get(g.slug)?.publishedAt || ''; g.modified ||= g.published; }
  if (!g.published) L.warn(`${g.slug}: no publish date`);
}
for (const e of index) if (!files.includes(`${e.slug}.html`)) L.warn(`index.json lists ${e.slug}, but the file does not exist`);
const bySlug = new Map(guides.map((g) => [g.slug, g]));
const newest = [...guides].sort((a, b) => Date.parse(b.published) - Date.parse(a.published) || a.slug.localeCompare(b.slug));
const lastChange = guides.map((g) => L.day(g.modified)).sort().at(-1);

// ── related guides: by topic first, then balanced ──
const REL_RE = /\s*<section class="pseo-related-pages">[\s\S]*?<\/section>/;
const need = (s) => BOOST[s] || MIN_INBOUND;
const vec = new Map(guides.map((g) => {
  const w = new Map();
  const add = (t, n) => L.words(t).forEach((x) => w.set(x, (w.get(x) || 0) + n));
  add(g.h1, 3); add(g.short, 2); add(g.description, 1);
  for (const h of g.main.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)) add(L.textOf(h[1]), 0.5);
  return [g.slug, w];
}));
const df = new Map();
for (const w of vec.values()) for (const k of w.keys()) df.set(k, (df.get(k) || 0) + 1);
const idf = (k) => Math.log(guides.length / df.get(k));
const norm = new Map([...vec].map(([s, w]) => [s, Math.sqrt([...w].reduce((t, [k, v]) => t + (v * idf(k)) ** 2, 0)) || 1]));
const sim = (a, b) => { let t = 0; for (const [k, v] of vec.get(a)) if (vec.get(b).has(k)) t += v * vec.get(b).get(k) * idf(k) ** 2; return t / norm.get(a) / norm.get(b); };
const inText = new Map(guides.map((g) => [g.slug, new Set([...g.main.replace(REL_RE, '').matchAll(/href="(?:https:\/\/digitech-hr\.net)?\/pseo-pages\/([a-z0-9-]+)\.html/g)].map((x) => x[1]).filter((s) => s !== g.slug && bySlug.has(s)))]));
const rel = new Map();
for (const { slug: a, main } of guides) {
  // Keep the links a guide already has, so that a small wording change does not reshuffle the whole site.
  const kept = [...new Set([...(main.match(REL_RE)?.[0] || '').matchAll(/\/pseo-pages\/([a-z0-9-]+)\.html/g)].map((x) => x[1]))].filter((s) => s !== a && bySlug.has(s));
  if (kept.length === RELATED) { rel.set(a, kept); continue; }
  rel.set(a, guides.map((g) => g.slug).filter((b) => b !== a)
    .map((b) => [b, sim(a, b) * (inText.get(a).has(b) ? 0.5 : 1)])
    .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, RELATED).map((x) => x[0]));
}
const linksTo = (a, b) => inText.get(a).has(b) || rel.get(a).includes(b);
const inbound = (b) => guides.filter((g) => g.slug !== b && linksTo(g.slug, b)).length;
for (const { slug: t } of guides) {
  while (inbound(t) < need(t)) {
    const sources = guides.map((g) => g.slug).filter((a) => a !== t && !linksTo(a, t)).sort((a, b) => sim(b, t) - sim(a, t) || a.localeCompare(b));
    let done = false;
    for (const a of sources) {
      const spare = rel.get(a).filter((x) => inText.get(a).has(x) || inbound(x) > need(x)).sort((x, y) => sim(a, x) - sim(a, y));
      if (!spare.length) continue;
      rel.set(a, rel.get(a).map((x) => (x === spare[0] ? t : x)));
      done = true;
      break;
    }
    if (!done) { L.warn(`${t}: could not reach ${need(t)} inbound links`); break; }
  }
}
for (const g of guides) {
  const list = rel.get(g.slug).map((s) => `        <li><a href="${L.guidePath(s)}">${L.esc(bySlug.get(s).short)}</a></li>`).join('\n');
  const block = `\n    <section class="pseo-related-pages">\n      <h2>Related guides</h2>\n      <ul>\n${list}\n      </ul>\n    </section>`;
  const main = g.main.replace(REL_RE, '');
  const i = main.indexOf('<section class="pseo-cta">');
  if (i < 0) { L.warn(`${g.slug}: no CTA block, so no related guides were added`); continue; }
  const s = L.splitMain(g.html);
  L.writeIfChanged(join(L.DIR, `${g.slug}.html`), `${s.before}${main.slice(0, i).trimEnd()}${block}\n\n    ${main.slice(i)}${s.after}`);
}

// ── homepage guides block ──
const card = (g) => `<li class="psd-card"><a href="${L.guidePath(g.slug)}"><span class="psd-card-title">${L.esc(g.short)}</span><span class="psd-card-text">${L.esc(g.description)}</span><span class="psd-card-date">Updated ${L.niceDate(g.modified)}</span></a></li>`;
const homePath = L.at('index.html');
let home = L.read(homePath);
const S = '<!-- latest-guides:start -->', E = '<!-- latest-guides:end -->';
const popular = POPULAR.filter((s) => bySlug.has(s) || L.warn(`popular guide ${s} does not exist`));
const block = `${S}
    <section class="section section--alt" id="latest-guides" aria-labelledby="latest-guides-heading">
      <div class="container">
        <div class="section-head">
          <span class="kicker">Guides</span>
          <h2 id="latest-guides-heading">Latest Guides</h2>
        </div>
        <ul class="psd-cards" role="list">
          ${newest.slice(0, 6).map(card).join('\n          ')}
        </ul>
        <p class="psd-all"><a class="btn btn--primary" href="/pseo-pages/">See all guides</a></p>
        <h3 class="psd-popular-title">Popular Guides</h3>
        <ul class="psd-popular" role="list">
          ${popular.map((s) => `<li><a href="${L.guidePath(s)}">${L.esc(bySlug.get(s).short)}</a></li>`).join('\n          ')}
        </ul>
      </div>
    </section>
    ${E}`;
const a = home.indexOf(S), b = home.indexOf(E);
if (a >= 0 && b > a) {
  home = home.slice(0, a) + block + home.slice(b + E.length);
} else {
  // The team replaced the homepage: put the block back in front of the enquiry form.
  home = home.replace(S, '').replace(E, '');
  const f = home.search(/<section\b[^>]*\bid="enquiry-form"/);
  if (f < 0) L.warn('HOMEPAGE: no guides block and no <section id="enquiry-form">. The "Latest guides" block was NOT added. Please add the markers by hand.');
  else { home = `${home.slice(0, f)}${block}\n\n    ${home.slice(f)}`; L.warn('HOMEPAGE: the guides markers were missing, the block was put back before the enquiry form'); }
}
L.writeIfChanged(homePath, home);

// ── /pseo-pages/ ──
const P = L.partials();
const GT = `Project Management & Engineering Guides${L.TITLE_SUFFIX}`;
const GD = 'Practical guides for plant owners, project owners and lenders in India on owner\'s engineering, DPR, EPC monitoring, project controls and commissioning.';
const GU = `${L.ORIGIN}/pseo-pages/`;
const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${L.esc(GT)}</title>
<meta name="description" content="${L.esc(GD)}">
<link rel="canonical" href="${GU}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${L.SITE_NAME}">
<meta property="og:title" content="${L.esc(GT)}">
<meta property="og:description" content="${L.esc(GD)}">
<meta property="og:url" content="${GU}">
<meta property="og:image" content="${L.OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${L.jsonLd({ '@context': 'https://schema.org', '@type': 'ItemList', name: GT, numberOfItems: newest.length, itemListElement: newest.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.h1, url: L.ORIGIN + L.guidePath(g.slug) })) })}
${L.jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${L.ORIGIN}/` }, { '@type': 'ListItem', position: 2, name: 'Guides', item: GU }] })}
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png">
${L.gaSnippet()}
</head>
<body>
<nav id="nav"></nav>
<main id="main" class="psd-page psd-own-cta">
<header class="psd-hero psd-hero--guides">
  <div class="psd-hero__photo"><img src="/assets/photo-equipment-installation.webp" srcset="/assets/photo-equipment-installation-800.webp 800w, /assets/photo-equipment-installation.webp 1448w" sizes="(max-width: 1179px) 100vw, max(62vw, 900px)" width="1448" height="1086" alt="Crane lifting equipment onto a blue steel structure at a plant under construction" fetchpriority="high"></div>
  <div class="psd-wrap">
    <div class="psd-hero__text">
      <nav class="psd-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">›</span> <span aria-current="page">Guides</span></nav>
      <h1>Project Management and Engineering Guides</h1>
      <p class="psd-lead">Practical guides for plant owners, project owners and lenders in India. They cover feasibility reports, owner's engineering, EPC monitoring, project controls, audits and commissioning.</p>
      <p class="psd-search" hidden><label for="guide-search">Search the guides</label><input type="search" id="guide-search" placeholder="For example: DPR, owner's engineer, cement" autocomplete="off"></p>
    </div>
  </div>
</header>
<div class="psd-sec">
  <div class="psd-wrap">
    <p id="guide-count" aria-live="polite">${newest.length} guides</p>
    <ul class="psd-cards" id="guide-list" role="list">
      ${newest.map(card).join('\n      ')}
    </ul>
    <section class="psd-band" aria-labelledby="band-heading">
      <h2 id="band-heading">Discuss Your Project</h2>
      <p>Tell us about your plant or project, its current stage and the support you need.</p>
      <div class="psd-cta-actions"><a class="btn btn--primary" href="/#enquiry-form">Discuss Your Project</a> <a class="btn psd-btn-wa" href="${L.waLink('Hello, I have a project requirement.')}" target="_blank" rel="noopener">Ask on WhatsApp</a></div>
    </section>
  </div>
</div>
</main>
<footer id="footer"></footer>
</body>
</html>
`;
L.writeIfChanged(join(L.DIR, 'index.html'), L.syncPartials(page, P));

// ── service and company pages (not guides) ──
// Their text is edited by hand in <dir>/index.html. This only refreshes the shared header and footer.
// Change `modified` when the content of a page changes.
const PAGES = [
  { dir: 'digital-pmo', name: 'Digital PMO', modified: '2026-12-28' },
  { dir: 'about-us', name: 'About PSD', modified: '2026-12-28' },
].map((p) => ({ ...p, file: L.at(p.dir, 'index.html'), url: `${L.ORIGIN}/${p.dir}/` }));
for (const p of PAGES) {
  if (!existsSync(p.file)) { L.warn(`${p.dir}/index.html does NOT exist, but the menu, footer, sitemap.xml and llms.txt link to it`); continue; }
  const html = L.read(p.file);
  if (!html.includes(L.GA_ID)) L.warn(`${p.dir}/index.html: no GA4 tag`);
  p.description = L.decode((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  L.writeIfChanged(p.file, L.syncPartials(html, P));
}
const llmsPage = (dir) => { const p = PAGES.find((q) => q.dir === dir); return `- [${p.name}](${p.url}): ${p.description}`; };

// ── sitemaps ──
const xml = (rows) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows.map(([loc, mod]) => `    <url>\n        <loc>${L.esc(loc)}</loc>${mod ? `\n        <lastmod>${mod}</lastmod>` : ''}\n    </url>`).join('\n')}
</urlset>
`;
L.writeIfChanged(L.at('pseo-sitemap.xml'), xml([[GU, lastChange], ...guides.map((g) => [L.ORIGIN + L.guidePath(g.slug), L.day(g.modified)])]));
L.writeIfChanged(L.at('sitemap.xml'), xml([[`${L.ORIGIN}/`, lastChange], ...PAGES.map((p) => [p.url, p.modified])]));

// ── llms.txt ──
const SERVICES = [['Owner\'s Engineering & Project Management Consultancy'], ['Project Transformation'], ['Feasibility, DPR & Financial Assessment'], ['Concept, Basic & Detailed Engineering'],
  ['Engineering, Procurement & Vendor Coordination'], ['Construction Management & Project Monitoring'], ['Lender\'s Independent Engineering', 'lenders-engineering'],
  ['Testing, Commissioning & Operational Readiness'], ['Digital PMO & Project Controls', 'digital-project-controls']];
L.writeIfChanged(L.at('llms.txt'), `# ${L.SITE_NAME}

> ${L.SITE_NAME} is the guide site of ${L.COMPANY}, a project management and engineering consultancy in India for industrial and infrastructure projects. The guides are written for plant owners, project owners, banks and lenders.

## Company

${llmsPage('about-us')}

## Services

${SERVICES.map(([n, id]) => `- [${n}](${L.ORIGIN}/#${id || 'services'})`).join('\n')}
${llmsPage('digital-pmo')}
- Project audit, technical audit, quality management and safety management

## Contact

- [Enquiry form](${L.ORIGIN}/#enquiry-form)
- [WhatsApp](${L.waLink('Hello, I have a project requirement.')})

## Guides

- [All guides](${GU})
${newest.map((g) => `- [${g.h1}](${L.ORIGIN}${L.guidePath(g.slug)}): ${g.description}`).join('\n')}
`);
console.log(`build: ${guides.length} guides, ${L.writtenCount()} file(s) changed`);
