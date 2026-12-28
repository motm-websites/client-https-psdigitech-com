// Gives every guide the standard frame: GA tag, header/footer, meta tags, schema, breadcrumb,
// "Updated" line and one CTA. Never rewrites body text and never changes dateModified.
// Run: node scripts/normalize.mjs   (idempotent)
import { join } from 'node:path';
import * as L from './lib.mjs';

const P = L.partials();
const GA = L.gaSnippet();
const index = Object.fromEntries(L.readIndex().map((e) => [e.slug, e]));

export function normalize(slug, html) {
  // The publisher snapshots the homepage while its pop-up is open or its scripts have run: drop those <html> classes.
  // Without this a guide can be published with scrolling locked.
  html = html.replace(/<html\b[^>]*>/i, (t) => t.replace(/\sclass=(["'])([^"']*)\1/i, (_, q, c) => {
    const rest = c.split(/\s+/).filter((x) => x && !['psd-expo-lock', 'js', 'js-reveal'].includes(x)).join(' ');
    return rest ? ` class=${q}${rest}${q}` : '';
  }));
  html = html.replace(/<body class="psd-home">/, '<body>'); // homepage only: it hides the call to action in the footer
  // Every guide gets its whole design from assets/site.css. The publisher copies the homepage styles and its own
  // styles into each guide, and they differ from guide to guide: remove them.
  html = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>\s*/gi, '');
  if (GA && !html.includes(L.GA_ID)) html = html.replace(/<\/head>/i, () => `${GA}\n</head>`);
  html = L.syncPartials(html, P);

  const s = L.splitMain(html);
  if (!s) { L.warn(`${slug}: no guide content found, left as it is`); return html; }
  let m = s.main;
  // "psd-page" switches the shared design on, "psd-own-cta" hides the second call to action in the footer.
  m = m.replace(/^<main class="([^"]*)"/, (_, c) => `<main class="${[...new Set([...c.split(/\s+/), 'psd-page', 'psd-own-cta'])].join(' ')}"`);
  m = m.replace(/(<(?:p|li|ul|ol|h[1-6]|div|section|table|t[hdr]|strong|span|a)\b[^>]*?)\s+style="[^"]*"/g, '$1');
  // Wide tables scroll inside their own box.
  m = m.replace(/(<div class="psd-table"[^>]*>\s*)?(<table\b[\s\S]*?<\/table>)/g, (t, box, table) => (box ? t : `<div class="psd-table" role="region" aria-label="Table" tabindex="0">${table}</div>`));
  m = m.replace(/href="#enquiry-form"/g, 'href="/#enquiry-form"');
  m = m.replace(/<a class="pseo-floating-cta[^"]*"[\s\S]*?<\/a>\s*/g, ''); // the WhatsApp button is the only floating button
  // The "On this page" list numbers itself, so a number typed in the heading would show twice ("2. 1. Start").
  m = m.replace(/<nav class="pseo-toc-nav"[\s\S]*?<\/nav>/, (t) => t.replace(/(<li>\s*<a [^>]*>)\s*\d+[.)]\s+/g, '$1'));
  if (/class="[^"]*pseo-(resource-cta|cta-card|cta-interactive)/.test(m)) L.warn(`${slug}: has an extra CTA box, please remove it by hand`);

  let g = L.parseGuide(slug, s.before + m + s.after);
  const pub = g.published || index[slug]?.publishedAt;
  if (!pub) { L.warn(`${slug}: no publish date in the page or in index.json, left as it is`); return html; }
  const mod = g.modified || pub;

  const crumbs = `<nav class="psd-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">›</span> <a href="/pseo-pages/">Guides</a> <span aria-hidden="true">›</span> <span aria-current="page">${L.esc(g.short)}</span></nav>`;
  m = m.replace(/\s*<nav class="psd-crumbs"[\s\S]*?<\/nav>/, '').replace(/\s*<p class="psd-updated">[\s\S]*?<\/p>/, '');
  m = m.replace(/^(<main[^>]*>)/, (x) => `${x}\n  ${crumbs}`);
  m = m.replace(/<\/h1>/, () => `</h1>\n    <p class="psd-updated">Updated: <time datetime="${L.day(mod)}">${L.niceDate(mod)}</time></p>`);

  // One CTA block: the guide keeps its own heading and sentence, the buttons are always the same two.
  const actions = `<div class="psd-cta-actions"><a class="pseo-cta-button" href="/#enquiry-form">Discuss Your Project</a> <a class="pseo-cta-button psd-cta-wa" href="${L.waLink(`Hello, I'm enquiring about: ${g.h1}`)}" target="_blank" rel="noopener">Ask on WhatsApp</a></div>`;
  let seen = false;
  m = m.replace(/<section class="pseo-cta">([\s\S]*?)<\/section>/g, (_, inner) => {
    if (seen) return '';
    seen = true;
    const body = inner.replace(/<div class="psd-cta-actions">[\s\S]*?<\/div>/, '').replace(/<a class="pseo-cta-button[^"]*"[\s\S]*?<\/a>/g, '').trim();
    return `<section class="pseo-cta">\n      ${body}\n      ${actions}\n    </section>`;
  });
  if (!seen) L.warn(`${slug}: no CTA block found`);

  // Meta tags and schema live in one block that is rebuilt from the visible page.
  let head = s.before
    .replace(/\s*<!-- guide-seo:start -->[\s\S]*?<!-- guide-seo:end -->/, '')
    .replace(/\s*<meta\s+(?:property|name)="(?:og|twitter|article):[^>]*>/gi, '')
    .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, '');
  const url = L.ORIGIN + L.guidePath(slug);
  const org = { '@type': 'Organization', '@id': L.ORG_ID, name: L.COMPANY };
  const og = [['og:type', 'article'], ['og:site_name', L.SITE_NAME], ['og:title', g.title], ['og:description', g.description], ['og:url', url], ['og:image', L.OG_IMAGE], ['og:image:width', '1200'], ['og:image:height', '630']];
  g = L.parseGuide(slug, s.before + m + s.after);
  const seo = ['<!-- guide-seo:start -->',
    ...og.map(([k, v]) => `<meta property="${k}" content="${L.esc(v)}" />`),
    '<meta name="twitter:card" content="summary_large_image" />',
    L.jsonLd({ '@context': 'https://schema.org', '@type': 'Article', headline: g.h1, description: g.description, image: L.OG_IMAGE, mainEntityOfPage: url, datePublished: pub, dateModified: mod, author: org, publisher: { ...org, logo: { '@type': 'ImageObject', url: L.LOGO } } }),
    g.faqs.length ? L.jsonLd({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: g.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }) : '',
    L.jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', `${L.ORIGIN}/`], ['Guides', `${L.ORIGIN}/pseo-pages/`], [g.short, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) }),
    '<!-- guide-seo:end -->'].filter(Boolean).join('\n');
  head = head.replace(/<link rel="canonical"[^>]*>/, (x) => `${x}\n${seo}`);
  if (!head.includes('guide-seo:start')) L.warn(`${slug}: no canonical link, so meta tags and schema were not added`);
  return head + m + s.after;
}

for (const f of L.guideFiles()) {
  const p = join(L.DIR, f);
  L.writeIfChanged(p, normalize(L.slugOf(f), L.read(p)));
}
const home = L.at('index.html');
L.writeIfChanged(home, L.syncPartials(L.read(home), P));
console.log(`normalize: ${L.writtenCount()} file(s) changed`);
