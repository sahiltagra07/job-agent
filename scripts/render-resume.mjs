#!/usr/bin/env node
// Render a tailored resume.json to HTML, and to PDF with a local Chrome/Chromium/Edge.
// Refuses to render unless the honesty validator passes.
//
// Usage: node scripts/render-resume.mjs <jobs/<id>/resume.json> [--record R] [--css templates/resume.css] [--html-only]
// Output: resume.html and resume.pdf next to resume.json.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { REPO_ROOT, homePath, parseArgs, readJson } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const resumeFile = args._[0];
if (!resumeFile) {
  console.error('Usage: render-resume.mjs <resume.json> [--record R] [--css FILE] [--html-only]');
  process.exit(2);
}

// 1. Honesty gate
const vArgs = [path.join(REPO_ROOT, 'scripts/validate-resume.mjs'), resumeFile];
if (typeof args.record === 'string') vArgs.push('--record', args.record);
const v = spawnSync(process.execPath, vArgs, { encoding: 'utf8' });
process.stdout.write(v.stdout);
if (v.status !== 0) {
  console.error('Not rendering: fix the validator errors first.');
  process.exit(1);
}

// 2. HTML
const r = readJson(resumeFile);
const record = readJson(typeof args.record === 'string' ? args.record : homePath('profile', 'record.json'));
const byId = new Map();
for (const list of ['work', 'projects', 'education', 'certificates', 'skills']) for (const x of record[list] || []) byId.set(x.id, x);
const css = fs.readFileSync(typeof args.css === 'string' ? args.css : path.join(REPO_ROOT, 'templates/resume.css'), 'utf8');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const month = (d) => {
  if (!d) return '';
  if (/^(present|current|now)$/i.test(d)) return 'Present';
  const [y, m] = String(d).split('-');
  return m ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]} ${y}` : y;
};
const range = (e) => (e.startDate ? `${month(e.startDate)} – ${e.endDate ? month(e.endDate) : 'Present'}` : '');

const b = r.basics;
const contact = [b.email, b.phone, b.location, ...(b.links || [])].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
let body = `<header><h1>${esc(b.name)}</h1>${b.label ? `<p class="label">${esc(b.label.text)}</p>` : ''}<div class="contact">${contact}</div></header>`;
if (r.summary) body += `<h2>Summary</h2><p class="summary">${esc(r.summary.text)}</p>`;

const TITLES = { work: 'Experience', projects: 'Projects', education: 'Education', certificates: 'Certifications', skills: 'Skills' };
for (const s of r.sections) {
  body += `<h2>${esc(s.title || TITLES[s.kind])}</h2>`;
  if (s.kind === 'skills') {
    body += `<p class="skills">${s.entries.map((e) => esc(e.display || byId.get(e.ref)?.name || e.ref)).join(' · ')}</p>`;
    continue;
  }
  for (const e of s.entries) {
    const src = byId.get(e.ref) || {};
    let title;
    if (s.kind === 'work') title = `${esc(e.position || src.position)} — ${esc(e.name || src.name)}`;
    else if (s.kind === 'education')
      title = `${esc([src.studyType, src.area].filter(Boolean).join(', '))}${src.studyType || src.area ? ' — ' : ''}${esc(e.name || src.institution)}`;
    else title = esc(e.name || src.name);
    e.startDate ??= src.startDate;
    if (s.kind !== 'work') e.endDate ??= src.endDate;
    const bullets = (e.bullets || []).map((x) => `<li>${esc(x.text)}</li>`).join('');
    body += `<div class="entry"><div class="entry-head"><span class="entry-title">${title}</span><span class="entry-dates">${esc(range(e))}</span></div>${bullets ? `<ul>${bullets}</ul>` : ''}</div>`;
  }
}
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(b.name)} — Resume</title><style>${css}</style></head><body>${body}</body></html>`;
const outDir = path.dirname(path.resolve(resumeFile));
const htmlFile = path.join(outDir, 'resume.html');
fs.writeFileSync(htmlFile, html);
console.log(`html: ${htmlFile}`);
if (args['html-only']) process.exit(0);

// 3. PDF via headless Chrome-family browser
const candidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'google-chrome',
  'chromium',
  'chromium-browser',
].filter(Boolean);
const pdfFile = path.join(outDir, 'resume.pdf');
for (const bin of candidates) {
  try {
    execFileSync(bin, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdfFile}`, `file://${htmlFile}`], {
      stdio: 'ignore',
      timeout: 60000,
    });
    if (fs.existsSync(pdfFile)) {
      console.log(`pdf:  ${pdfFile}`);
      process.exit(0);
    }
  } catch {
    /* try next */
  }
}
console.error('No Chrome/Chromium/Edge found for PDF output. Set CHROME_PATH, or open resume.html and print to PDF.');
process.exit(3);
