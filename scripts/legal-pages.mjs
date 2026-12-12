#!/usr/bin/env node
/**
 * Builds public/terms.html and public/privacy.html from the legal drafts (build 1.1.0, R-P1):
 *   docs/legal/TERMS_DRAFT.md               → public/terms.html   (/terms)
 *   docs/legal/PRIVACY_POLICY_1_1_0_DRAFT.md → public/privacy.html (/privacy)
 *
 *   node scripts/legal-pages.mjs
 *
 * The drafts carry the token `{{PUBLISHED}}` for the publication date. It is replaced with the date
 * given as `--published=YYYY-MM-DD` (or PUBLISHED=YYYY-MM-DD); without one the token stays as a
 * marked placeholder, so a page is never published with a guessed date:
 *   node scripts/legal-pages.mjs --published=2026-12-20
 *
 * Takes the "## ENGLISH" and "## ESPAÑOL" parts of each draft (not the drafting notes, the lawyer
 * checklist or the choices table), drops the drafting marks (⚖️ 🟨 🔧), and shows every `[[…]]`
 * as a highlighted placeholder: only Gabo can fill those (legal name, address, publication date).
 * Rerun after the lawyer's edits; the script refuses nothing, so check the pages before deploying.
 * A small Markdown subset on purpose: headings, paragraphs, lists, tables, bold, italics, code, links.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const PUBLISHED =
  process.argv.find((a) => a.startsWith('--published='))?.split('=')[1] ?? process.env.PUBLISHED ?? null;
if (PUBLISHED && !/^\d{4}-\d{2}-\d{2}$/.test(PUBLISHED)) throw new Error('--published must be YYYY-MM-DD');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(text) {
  let s = esc(text.replace(/\s*(⚖️|🟨|🔧)+/gu, '').trim());
  s = s.replace(/\{\{PUBLISHED\}\}/g, PUBLISHED ?? '[[{{PUBLISHED}}]]');
  s = s.replace(/\[\[(.+?)\]\]/g, '<mark class="ph" title="To be filled in before publication">[[$1]]</mark>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, t, u) => `<a href="${u}">${t}</a>`);
  s = s.replace(/(^|[\s(])(support@aboutagency\.mx)/g, '$1<a href="mailto:$2">$2</a>');
  return s;
}

/** Markdown subset → HTML. Top-level "# " becomes the page h1 of that language. */
function toHtml(md) {
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^---\s*$/.test(line)) { i++; continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      i++;
      continue;
    }
    if (/^\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const [head, , ...body] = rows;
      out.push('<table><thead><tr>' + cells(head).map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>');
      for (const r of body) out.push('<tr>' + cells(r).map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>');
      out.push('</tbody></table>');
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        let item = lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, '');
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) item += ' ' + lines[i++].trim();
        items.push(`<li>${inline(item)}</li>`);
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\||>|\s*([-*]|\d+\.)\s+|---\s*$)/.test(lines[i])) para.push(lines[i++].trim());
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

/** The text between `## ENGLISH` and `## ESPAÑOL`, and from `## ESPAÑOL` to the drafting notes. */
function parts(md) {
  const en = md.indexOf('\n## ENGLISH');
  const es = md.indexOf('\n## ESPAÑOL');
  const end = md.search(/\n## (Lawyer check|Choices made)/);
  if (en < 0 || es < 0) throw new Error('draft has no ENGLISH / ESPAÑOL parts');
  return {
    en: md.slice(md.indexOf('\n', en + 1), es),
    es: md.slice(md.indexOf('\n', es + 1), end < 0 ? undefined : end),
  };
}

const STYLE = `
  :root { color-scheme: dark light; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 760px; margin: 2rem auto; padding: 0 1rem; line-height: 1.6; background: #0f0d08; color: #e8e3d3; }
  h1, h2, h3 { color: #f6d77a; }
  h1 { border-bottom: 1px solid #3a2f18; padding-bottom: .4rem; }
  h2 { margin-top: 2rem; }
  a { color: #f6d77a; }
  table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
  th, td { text-align: left; padding: .4rem .6rem; border-bottom: 1px solid #3a2f18; vertical-align: top; }
  code { background: #1c1608; padding: 0 .3rem; border-radius: 3px; }
  mark.ph { background: #7a2a1a; color: #fff; padding: 0 .3rem; border-radius: 3px; }
  nav.lang { text-align: right; font-size: .9rem; }
  hr { border: 0; border-top: 1px solid #3a2f18; margin: 3rem 0; }
`;

function page({ title, md, out }) {
  const { en, es } = parts(md);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} — MTG Sliver Tracker</title>
<!-- Generated by scripts/legal-pages.mjs from docs/legal. Edit the draft, then rerun the script. -->
<style>${STYLE}</style>
</head>
<body>
<nav class="lang"><a href="#en">English</a> · <a href="#es">Español</a></nav>
<section id="en" lang="en">
${toHtml(en)}
</section>
<hr />
<section id="es" lang="es">
${toHtml(es)}
</section>
</body>
</html>
`;
  writeFileSync(join(root, out), html);
  const left = (html.match(/class="ph"/g) ?? []).length;
  console.log(`${out}: ${html.length} bytes, ${left} placeholder(s) to fill`);
}

page({ title: 'Terms of Use', md: readFileSync(join(root, 'docs/legal/TERMS_DRAFT.md'), 'utf8'), out: 'public/terms.html' });
page({ title: 'Privacy Policy', md: readFileSync(join(root, 'docs/legal/PRIVACY_POLICY_1_1_0_DRAFT.md'), 'utf8'), out: 'public/privacy.html' });
