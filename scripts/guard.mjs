// Runs first. Protects published guides from the pSEO tool and warns about problems in new ones.
// It restores files and adds warning comments. It never forwards, noindexes, deletes or rewrites text.
// Run: node scripts/guard.mjs [base-commit]
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as L from './lib.mjs';

const TOOL_EMAIL = '166713044+fropel@users.noreply.github.com';
const MARK = '[site-pipeline]';        // in the message of every commit made by the pipeline
const ALLOW = '[allow-guide-edit]';    // put this in a commit message to let a tool commit change a guide
const git = (...a) => execFileSync('git', a, { cwd: L.ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const show = (c, p) => tryGit('show', `${c}:${p}`)?.replace(/\r\n/g, '\n') ?? null;

// Compare with the last pipeline commit, not with the last push: pushes made while Actions were down are checked too.
const base = process.argv[2] || tryGit('log', '-1', '--format=%H', '--fixed-strings', `--grep=${MARK}`)?.trim()
  || (/^0*$/.test(process.env.BEFORE_SHA || '') ? '' : process.env.BEFORE_SHA) || git('rev-parse', 'HEAD').trim();
const baseFiles = new Set(git('ls-tree', '-r', '--name-only', base, '--', 'pseo-pages').split('\n').filter((f) => f.endsWith('.html') && !f.endsWith('/index.html')));
const IDX = 'pseo-pages/index.json';
const entries = (c) => new Map(JSON.parse(show(c, IDX) || '[]').map((e) => [e.slug, e]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Walk the commits in order. People may change guides; the tool may only add new ones.
const keepFile = new Map(), hurt = new Map();
const keepEntry = entries(base);
let indexHurt = false;
for (const c of git('rev-list', '--reverse', '--no-merges', `${base}..HEAD`).split('\n').filter(Boolean)) {
  const [email, ...msg] = git('show', '-s', '--format=%ae%n%B', c).split('\n');
  const text = msg.join('\n');
  const tool = (email === TOOL_EMAIL || /^pseo:/i.test(text)) && !text.includes(ALLOW);
  for (const line of git('diff-tree', '--no-commit-id', '--name-status', '--no-renames', '-r', c, '--', 'pseo-pages').split('\n').filter(Boolean)) {
    const [st, p] = line.split('\t');
    if (p === IDX) {
      if (tool) { indexHurt = true; continue; }
      const was = entries(`${c}^`), now = entries(c);
      for (const [s, e] of now) if (!same(e, was.get(s)) && keepEntry.has(s)) keepEntry.set(s, e);
      for (const s of was.keys()) if (!now.has(s)) keepEntry.delete(s);
    } else if (baseFiles.has(p)) {
      if (tool) { if (!hurt.has(p)) { hurt.set(p, st); if (!keepFile.has(p)) keepFile.set(p, show(base, p)); } } else { keepFile.set(p, st === 'D' ? null : show(c, p)); hurt.delete(p); }
    }
  }
}
for (const [p, st] of hurt) {
  const good = keepFile.get(p);
  if (good !== null && L.writeIfChanged(L.at(p), good)) L.warn(`the pSEO tool ${st === 'D' ? 'DELETED' : 'CHANGED'} an existing guide: ${p}. It was restored.`);
}
if (indexHurt) {
  const now = L.readIndex();
  const bad = [];
  const out = now.map((e) => { const k = keepEntry.get(e.slug); if (k && !same(k, e)) { bad.push(e.slug); return k; } return e; });
  for (const [s, e] of keepEntry) if (!now.some((x) => x.slug === s)) { bad.push(s); out.push(e); }
  if (bad.length) {
    out.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    L.writeIfChanged(L.at(IDX), `${JSON.stringify(out, null, 2)}\n`);
    L.warn(`the pSEO tool changed or removed ${bad.length} existing index.json entr${bad.length > 1 ? 'ies' : 'y'}: ${bad.join(', ')}. Restored.`);
  }
}

// ── checks ──
const index = new Map(L.readIndex().map((e) => [e.slug, e]));
const info = (f) => { const slug = L.slugOf(f); const g = L.parseGuide(slug, L.read(join(L.DIR, f))); return { f, g, slug, kw: index.get(slug)?.keyword || g.h1 }; };
const all = L.guideFiles().map(info);
const known = all.filter((x) => baseFiles.has(`pseo-pages/${x.f}`));
const fresh = all.filter((x) => !baseFiles.has(`pseo-pages/${x.f}`));
const flag = (x, comment) => {
  const p = join(L.DIR, x.f), h = L.read(p);
  if (!h.includes(comment)) L.writeIfChanged(p, h.replace(/<\/body>/i, () => `${comment}\n</body>`));
};
for (const x of fresh) {
  const mine = L.words(`${x.kw} ${x.g.h1}`);
  const dup = known.find((k) => L.keywordKey(k.kw) === L.keywordKey(x.kw));
  if (dup) { flag(x, `<!-- DUPLICATE-KEYWORD: ${dup.slug} -->`); L.warn(`new guide ${x.slug} has the SAME KEYWORD as ${dup.slug}`); }
  const near = known.map((k) => { const t = new Set(L.words(`${k.kw} ${k.g.h1}`)); return [k.slug, mine.filter((w) => t.has(w)).length / (mine.length || 1)]; }).sort((a, b) => b[1] - a[1])[0];
  if (!dup && near && near[1] >= 0.6) { flag(x, `<!-- DUPLICATE-TOPIC: ${near[0]} -->`); L.warn(`new guide ${x.slug} shares ${Math.round(near[1] * 100)}% of its topic words with ${near[0]}`); }
  if (/\?\s*(\||$)/.test(x.g.title) || /^(how|what|why|when|which|who|can|is|are|does|do|should)\b.*\?/i.test(x.g.title)) L.warn(`new guide ${x.slug}: question-style title "${x.g.title}"`);
  known.push(x);
}
export const PLACEHOLDER = /\[(stat|enter|insert|stage|duration|your|required|add)\b|YOUR_LIVE_DOMAIN|\{\{|lorem ipsum|DEPLOY STEP/i;
for (const { slug, g } of all) {
  const text = L.textOf(g.main), say = (m) => L.warn(`${slug}: ${m}`);
  if (g.title.length > 60) say(`title has ${g.title.length} characters (maximum 60)`);
  if (PLACEHOLDER.test(g.html)) say(`placeholder text "${g.html.match(PLACEHOLDER)[0]}"`);
  if (/<td[^>]*>\s*(?:&nbsp;)?\s*<\/td>/.test(g.main)) say('empty table cell');
  if (/href="tel:/i.test(g.html) || /(?:\+91[\s-]?|\b0)?\b[6-9]\d{4}[\s-]?\d{5}\b/.test(text)) say('phone number');
  if (/\b(PIN|Pincode|Pin code)\b[\s:-]*\d{3}\s?\d{3}|\b(Plot No|Registered office|Head office)\b/i.test(text)) say('looks like an address');
  const mail = L.decode(g.html).match(/mailto:|[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.(?!(?:png|jpe?g|webp|svg|gif|css|js)\b)[a-z]{2,}/i);
  if (mail) say(`EMAIL ADDRESS OR MAILTO LINK "${mail[0]}". The site shows only the enquiry form and WhatsApp, please remove it`);
  if (/(?:\/\/|\bwww\.|@)psdigitech\.com/i.test(g.html)) say('link to psdigitech.com');
}
for (const p of baseFiles) if (!existsSync(L.at(p)) && !hurt.has(p)) L.warn(`${p} was removed`);
console.log(`guard: base ${base.slice(0, 7)}, ${fresh.length} new guide(s), ${hurt.size} tool edit(s) to existing guides, ${L.writtenCount()} file(s) changed`);
