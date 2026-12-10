#!/usr/bin/env node
// Privacy check for the repo itself: personal data must never be committed.
//   node scripts/check-privacy.mjs [--root dir] [--json]
//
// jobagent handles resumes, emails and phone numbers, and its own author's data lives one folder
// away in ~/.jobagent, so it is easy to paste something real into a doc, test or fixture by accident.
// This scans the repo's files (git-tracked plus new, not-ignored ones; or a plain walk outside git)
// and exits 1 if it finds:
//   - email addresses that are not obvious placeholders (example.com, noreply, you@, name@, ...)
//   - phone numbers in +CC format, unless every digit after the country code is 0
//   - absolute home paths with a real-looking user name (/Users/<name>/, /home/<name>/, C:\Users\<name>\)
//   - user-data files (record.json, preferences.json, applications.jsonl, seen.jsonl, resume.pdf)
//     anywhere except fixtures/ and templates/
// Inside fixtures/ it is stricter: emails must use an example.* domain, since fixture data is
// supposed to be wholly fictional.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, parseArgs } from './lib.mjs';

const DATA_FILES = new Set(['record.json', 'preferences.json', 'applications.jsonl', 'seen.jsonl', 'resume.pdf']);
const DATA_FILE_OK_DIRS = ['fixtures/', 'templates/'];

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// Reserved-for-documentation domains (RFC 2606) and addresses that are not a person.
const SAFE_EMAIL_DOMAIN = /(?:^|\.)(?:example\.(?:com|org|net)|users\.noreply\.github\.com)$|\.(?:example|test|invalid|localhost)$/i;
const SAFE_EMAIL = new Set(['noreply@anthropic.com', 'git@github.com']);
const PLACEHOLDER_LOCAL = /^(?:you|your|yours|your[._-]?name|your[._-]?email|name|first[._-]?last|firstname[._-]?lastname|user|username|email|me|someone|somebody|nobody|noreply|no-reply)$/i;
const FIXTURE_EMAIL_DOMAIN = /(?:^|\.)example\.(?:com|org|net)$/i;

// +CC then 7+ more digits in groups separated by space, dot, dash or (area code).
const PHONE = /\+\d{1,3}(?:[\s.-]?\(?\d{1,5}\)?){2,6}/g;

// Home folders. The name stops at a separator, quote or whitespace.
const HOME_PATHS = [/\/Users\/([^/\s'"`)]+)\//g, /\/home\/([^/\s'"`)]+)\//g, /\b[A-Za-z]:\\{1,2}Users\\{1,2}([^\\\s'"`)]+)\\/g];
const PLACEHOLDER_USER = /^(?:you|your[-_]?name|user|username|name|me|runner|example|\$user|\$\{user\}|\$home|%username%|<[^>]+>|\{[^}]+\}|\.\.\.|…)$/i;

function listFiles(root) {
  const git = spawnSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' });
  // Inside a git repo: tracked files plus new files that are not ignored, so a file is caught
  // before its first commit. Paths come back relative to `root` (git -C).
  if (git.status === 0) return git.stdout.split('\0').filter(Boolean).filter((f) => fs.existsSync(path.join(root, f)));
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (['.git', 'node_modules'].includes(e.name)) continue;
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) walk(rel);
      else if (e.isFile()) out.push(rel);
    }
  };
  walk('');
  return out;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** Problems in one file's contents. `rel` is the repo-relative path with forward slashes. */
export function scanText(rel, text) {
  const inFixtures = rel.startsWith('fixtures/');
  const problems = [];
  const add = (index, kind, value) => problems.push({ file: rel, line: lineOf(text, index), kind, value });

  for (const m of text.matchAll(EMAIL)) {
    const email = m[0].replace(/\.+$/, '');
    const [local, domain] = email.split('@');
    if (inFixtures) {
      if (!FIXTURE_EMAIL_DOMAIN.test(domain)) add(m.index, 'email (fixtures must use example.com/org/net)', email);
    } else if (!(SAFE_EMAIL_DOMAIN.test(domain) || SAFE_EMAIL.has(email.toLowerCase()) || PLACEHOLDER_LOCAL.test(local))) {
      add(m.index, 'email', email);
    }
  }

  for (const m of text.matchAll(PHONE)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 8) continue; // too short to be a phone number (e.g. "+1 2 3")
    // Placeholder if everything after a 1-3 digit country code is zero (+1 000 000 0000, +91 00000 00000).
    const ok = [1, 2, 3].some((cc) => /^0+$/.test(digits.slice(cc)));
    if (!ok) add(m.index, 'phone number', m[0].trim());
  }

  for (const re of HOME_PATHS)
    for (const m of text.matchAll(re)) if (!PLACEHOLDER_USER.test(m[1])) add(m.index, 'home path with a real user name', m[0]);

  return problems;
}

export function checkPrivacy(root = REPO_ROOT) {
  const problems = [];
  for (const rel of listFiles(root).map((f) => f.split(path.sep).join('/'))) {
    if (DATA_FILES.has(path.posix.basename(rel)) && !DATA_FILE_OK_DIRS.some((d) => rel.startsWith(d)))
      problems.push({ file: rel, line: 0, kind: 'user-data file outside fixtures/ and templates/', value: path.posix.basename(rel) });
    const buf = fs.readFileSync(path.join(root, rel));
    if (buf.length > 2_000_000 || buf.subarray(0, 8000).includes(0)) continue; // binary or huge: name check only
    problems.push(...scanText(rel, buf.toString('utf8')));
  }
  return problems;
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root && args.root !== true ? path.resolve(args.root) : REPO_ROOT;
  const problems = checkPrivacy(root);
  if (args.json) console.log(JSON.stringify({ ok: !problems.length, problems }, null, 2));
  else if (!problems.length) console.log('check-privacy: ok — no personal data found');
  else {
    console.log(`check-privacy: ${problems.length} problem(s). Replace real data with placeholders (see rules/privacy.md):`);
    for (const p of problems) console.log(`  ${p.file}${p.line ? `:${p.line}` : ''}  ${p.kind}: ${p.value}`);
  }
  process.exit(problems.length ? 1 : 0);
}
