#!/usr/bin/env node
// Honesty validator for tailored resumes.
//
// Usage: node scripts/validate-resume.mjs <resume.json> [--record <record.json>] [--json]
//
// Exit code 0 = no errors (warnings allowed), 1 = errors found, 2 = bad input.
// A resume with errors must not be rendered, uploaded or sent (rules/truthfulness.md).
//
// What it checks (deterministically — no model involved):
//   1. every cited source id exists in the career record
//   2. every number in a cited text appears in the cited entries (and approximate
//      numbers are hedged with "about", "~", etc.)
//   3. skills marked can_claim:"no" are never mentioned; "with-caveat" skills only with
//      their caveat wording
//   4. company names, titles, dates, institutions match the record exactly
//   5. bullets under a role only cite that role's highlights (no misattribution)
//   6. warns when leadership verbs appear without support, or the record changed since tailoring
import path from 'node:path';
import { homePath, parseArgs, readJson } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const resumeFile = args._[0];
if (!resumeFile) {
  console.error('Usage: validate-resume.mjs <resume.json> [--record <record.json>] [--json]');
  process.exit(2);
}
const recordFile = typeof args.record === 'string' ? args.record : homePath('profile', 'record.json');

let resume, record;
try {
  resume = readJson(resumeFile);
  record = readJson(recordFile);
} catch (err) {
  console.error(err.message);
  process.exit(2);
}

const errors = [];
const warnings = [];
const err = (where, msg) => errors.push({ where, msg });
const warn = (where, msg) => warnings.push({ where, msg });

// ---------- index the record ----------
const index = new Map(); // id -> { kind, obj, parent?, corpus: string[] }
function add(id, kind, obj, corpus, parent) {
  if (!id) return;
  if (index.has(id)) warn('record', `duplicate id "${id}" in record`);
  index.set(id, { kind, obj, parent, corpus: corpus.filter((x) => x !== undefined && x !== null).map(String) });
}
const header = (r) => [r.name, r.position, r.location, r.startDate, r.endDate];

const b = record.basics || {};
add('basics', 'basics', b, [b.name, b.label, b.summary, b.location?.city, b.location?.region]);

for (const r of record.work || []) {
  add(r.id, 'role', r, [...header(r), r.summary]);
  for (const h of r.highlights || []) add(h.id, 'highlight', h, [h.text, ...(h.metrics || []), ...header(r)], r);
}
for (const p of record.projects || []) {
  add(p.id, 'project', p, [p.name, p.description, p.startDate, p.endDate, ...(p.roles || [])]);
  for (const h of p.highlights || []) add(h.id, 'highlight', h, [h.text, ...(h.metrics || []), p.name, p.startDate, p.endDate], p);
}
for (const e of record.education || [])
  add(e.id, 'education', e, [e.institution, e.area, e.studyType, e.startDate, e.endDate, e.score]);
for (const c of record.certificates || []) add(c.id, 'certificate', c, [c.name, c.issuer, c.date]);
for (const s of record.skills || [])
  add(s.id, 'skill', s, [s.name, ...(s.aliases || []), s.years !== undefined ? `${s.years} years` : undefined, s.caveat]);
for (const st of record.stories || [])
  add(st.id, 'story', st, [st.title, st.situation, st.task, st.action, st.result]);

// ---------- helpers ----------
const MULT = { k: 1e3, m: 1e6, mn: 1e6, million: 1e6, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, b: 1e9, bn: 1e9, billion: 1e9 };
const NUM_RE = /(?<![A-Za-z0-9.])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(%|x\b|k\b|mn\b|m\b|million\b|lakhs?\b|cr\b|crore\b|bn\b|b\b|billion\b)?/gi;

function numbers(text) {
  const out = [];
  for (const m of String(text).matchAll(NUM_RE)) {
    const raw = m[0].trim();
    const base = parseFloat(m[1].replace(/,/g, '') + (m[2] ? `.${m[2]}` : ''));
    const unit = (m[3] || '').toLowerCase();
    let key;
    if (unit === '%') key = `${base}%`;
    else if (unit === 'x') key = `${base}x`;
    else key = String(base * (MULT[unit] || 1));
    out.push({ raw, key });
  }
  return out;
}

const HEDGE = /~|≈|\babout\b|\bapprox|\baround\b|\bnearly\b|\broughly\b|\bover\b|\bmore than\b|\bup to\b|\d\+/i;
const LEAD = /\b(led|lead|leading|owned|headed|managed|spearheaded|architected|directed|drove)\b/i;

function mentions(text, s) {
  return [s.name, ...(s.aliases || [])].some((n) => {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^A-Za-z0-9])${esc}([^A-Za-z0-9]|$)`, 'i').test(text);
  });
}

function checkCited(where, cited, { allowedParent } = {}) {
  if (!cited) return;
  if (typeof cited !== 'object' || typeof cited.text !== 'string') {
    err(where, 'must be an object { text, sources }');
    return;
  }
  const sources = Array.isArray(cited.sources) ? cited.sources : [];
  if (!sources.length) {
    err(where, `no sources cited for: "${cited.text}"`);
    return;
  }

  const found = [];
  for (const id of sources) {
    const hit = index.get(id);
    if (!hit) err(where, `cites unknown record id "${id}"`);
    else found.push({ id, ...hit });
  }
  if (!found.length) return;

  // 5. misattribution: highlight from another role/project under this entry
  if (allowedParent) {
    for (const f of found) {
      if (f.kind === 'highlight' && f.parent && f.parent.id !== allowedParent)
        err(where, `cites "${f.id}" which belongs to "${f.parent.id}", not this entry ("${allowedParent}")`);
      if ((f.kind === 'role' || f.kind === 'project') && f.id !== allowedParent)
        err(where, `cites "${f.id}" which is a different role/project`);
    }
  }

  // 2. numbers
  const corpusNums = new Map(); // key -> [{id, approximate}]
  for (const f of found)
    for (const piece of f.corpus)
      for (const n of numbers(piece)) {
        if (!corpusNums.has(n.key)) corpusNums.set(n.key, []);
        corpusNums.get(n.key).push({ id: f.id, approximate: f.obj?.confidence === 'approximate' });
      }
  for (const n of numbers(cited.text)) {
    const support = corpusNums.get(n.key);
    if (!support) err(where, `number "${n.raw}" is not in the cited entries (${sources.join(', ')})`);
    else if (support.every((s) => s.approximate) && !HEDGE.test(cited.text))
      err(where, `"${n.raw}" is approximate in the record — write it as "about ${n.raw}" or "~${n.raw}"`);
  }

  // 3. skill claims in free text
  for (const s of record.skills || []) {
    if (!mentions(cited.text, s)) continue;
    if (s.can_claim === 'no') err(where, `mentions "${s.name}", which the record marks can_claim:"no"`);
    else if (s.can_claim === 'with-caveat' && !(s.caveat && cited.text.toLowerCase().includes(s.caveat.toLowerCase())))
      err(where, `mentions "${s.name}" without its caveat "${s.caveat || '(caveat missing in record)'}"`);
  }

  // 6. leadership verbs
  if (LEAD.test(cited.text) && !found.some((f) => f.corpus.some((c) => LEAD.test(c))))
    warn(where, `uses a leadership verb ("${cited.text.match(LEAD)[0]}") the cited entries don't use — check it isn't inflated`);
}

function sameField(where, entry, field, expected, label = field) {
  if (entry[field] === undefined) return;
  if (field === 'endDate' && expected === undefined && /^(present|current|now)$/i.test(entry[field])) return;
  if (String(entry[field]) !== String(expected ?? ''))
    err(where, `${label} "${entry[field]}" does not match the record ("${expected ?? '(none)'}")`);
}

// ---------- validate ----------
if (record.updated_at && resume.record_updated_at && record.updated_at !== resume.record_updated_at)
  warn('resume', 'the career record changed after this resume was tailored — re-tailor or re-check');

const rb = resume.basics || {};
if (rb.name !== b.name) err('basics.name', `"${rb.name}" does not match the record ("${b.name}")`);
for (const f of ['email', 'phone'])
  if (rb[f] !== undefined && rb[f] !== b[f]) err(`basics.${f}`, `does not match the record`);
checkCited('basics.label', rb.label);
checkCited('summary', resume.summary);

const KIND_OF = { work: 'role', projects: 'project', education: 'education', certificates: 'certificate', skills: 'skill' };

(resume.sections || []).forEach((section, si) => {
  const expectKind = KIND_OF[section.kind];
  if (!expectKind) return err(`sections[${si}]`, `unknown section kind "${section.kind}"`);
  (section.entries || []).forEach((entry, ei) => {
    const where = `${section.kind}[${ei}]`;
    const hit = index.get(entry.ref);
    if (!hit) return err(where, `ref "${entry.ref}" is not in the record`);
    if (hit.kind !== expectKind) return err(where, `ref "${entry.ref}" is a ${hit.kind}, not a ${expectKind}`);
    const r = hit.obj;

    if (expectKind === 'role') {
      sameField(where, entry, 'name', r.name, 'company');
      sameField(where, entry, 'position', r.position, 'title');
      sameField(where, entry, 'startDate', r.startDate);
      sameField(where, entry, 'endDate', r.endDate);
    } else if (expectKind === 'project') {
      sameField(where, entry, 'name', r.name);
    } else if (expectKind === 'education') {
      sameField(where, entry, 'name', r.institution, 'institution');
      sameField(where, entry, 'startDate', r.startDate);
      sameField(where, entry, 'endDate', r.endDate);
    } else if (expectKind === 'certificate') {
      sameField(where, entry, 'name', r.name);
    } else if (expectKind === 'skill') {
      const display = entry.display ?? r.name;
      if (r.can_claim === 'no') err(where, `"${r.name}" is marked can_claim:"no" — remove it`);
      else if (r.can_claim === 'with-caveat' && !(r.caveat && display.toLowerCase().includes(r.caveat.toLowerCase())))
        err(where, `"${r.name}" must be shown with its caveat "${r.caveat || '(caveat missing in record)'}"`);
      if (!mentions(display, r)) warn(where, `display "${display}" doesn't name the skill "${r.name}"`);
    }

    (entry.bullets || []).forEach((bullet, bi) =>
      checkCited(`${where}.bullets[${bi}]`, bullet, {
        allowedParent: expectKind === 'role' || expectKind === 'project' ? r.id : undefined,
      })
    );
  });
});

// ---------- report ----------
if (args.json) {
  console.log(JSON.stringify({ ok: errors.length === 0, errors, warnings }, null, 2));
} else {
  const name = path.basename(path.dirname(path.resolve(resumeFile)));
  for (const e of errors) console.log(`ERROR   ${e.where}: ${e.msg}`);
  for (const w of warnings) console.log(`WARN    ${w.where}: ${w.msg}`);
  console.log(
    errors.length
      ? `\n✗ ${name}: ${errors.length} error(s), ${warnings.length} warning(s) — do not render or send.`
      : `\n✓ ${name}: passed (${warnings.length} warning(s)).`
  );
}
process.exit(errors.length ? 1 : 0);
