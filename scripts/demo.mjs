#!/usr/bin/env node
// Seed a demo data folder with a fictional candidate and pipeline, so you can try the
// dashboard (and take screenshots) without any real personal data.
//
//   ja demo [--home DIR]          seeds DIR (default: $TMPDIR/jobagent-demo) and prints how to open it
//   ja demo --home DIR --serve    seeds, then starts the dashboard on that folder (port 4478)
//
// Everything here is made up: the candidate is the fixture "Asha Verma" and every company is
// fictional. The demo never touches your real $JOBAGENT_HOME.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { REPO_ROOT, parseArgs } from './lib.mjs';
import { recordReview } from './review.mjs';

const args = parseArgs(process.argv.slice(2));
const home = path.resolve(typeof args.home === 'string' ? args.home : path.join(os.tmpdir(), 'jobagent-demo'));
const real = path.resolve(process.env.JOBAGENT_HOME || path.join(os.homedir(), '.jobagent'));
if (home === real) {
  console.error(`Refusing to seed demo data into your real data folder (${real}). Pass --home <empty dir>.`);
  process.exit(1);
}
fs.rmSync(home, { recursive: true, force: true });
const env = { ...process.env, JOBAGENT_HOME: home };
process.env.JOBAGENT_HOME = home; // review.mjs resolves the data folder lazily
const node = (script, ...a) => {
  const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts', script), ...a], { env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${script} ${a.join(' ')} failed:\n${r.stderr || r.stdout}`);
  return r.stdout;
};

node('init.mjs');
fs.copyFileSync(path.join(REPO_ROOT, 'fixtures/persona/record.json'), path.join(home, 'profile', 'record.json'));
const baseResume = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'fixtures/resumes/good.json'), 'utf8'));
const write = (file, data) => fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
const dayFromNow = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Next actions, so "Due today" and the cards' next steps have something to show.
const NEXT = {
  'Orbit Payments': [0, 'posting closes today'],
  'Juniper Bank': [0, 'decide whether to prepare'],
  'Lattice Travel': [7, 'follow up with the recruiter'],
  'Cobalt Media': [2, 'interview, 3 pm'],
};

// [company, title, location, status, fit, recommendation, prepared?, review decision]
const JOBS = [
  ['Orbit Payments', 'Senior React Native Engineer', 'Bengaluru · hybrid', 'tailored', 84, 'apply', true, null],
  ['Northwind Health', 'Mobile Engineering Lead', 'Remote (India)', 'tailored', 79, 'apply', true, 'approved'],
  ['Kestrel Labs', 'Staff Mobile Engineer', 'Pune · hybrid', 'tailored', 72, 'apply-with-note', true, 'changes_requested'],
  ['Juniper Bank', 'Senior iOS Engineer', 'Mumbai · onsite', 'shortlisted', 68, 'apply-with-note', false, null],
  ['Bluefin Logistics', 'React Native Developer', 'Remote (India)', 'found', 63, 'apply-with-note', false, null],
  ['Fernhill Retail', 'Engineering Manager, Mobile', 'Bengaluru · hybrid', 'found', 52, 'stretch', false, null],
  ['Lattice Travel', 'Senior Mobile Engineer', 'Remote (India)', 'applied', 81, 'apply', false, null],
  ['Cobalt Media', 'Senior Mobile Engineer, Player', 'Bengaluru · hybrid', 'interview', 76, 'apply', false, null],
];

for (const [i, [company, title, location, status, fit, rec, prepared, decision]] of JOBS.entries()) {
  const id = node('job-id.mjs', '--company', company, '--title', title).trim();
  node('tracker.mjs', 'add', '--job-id', id, '--company', company, '--title', title, '--location', location, '--fit', String(fit), '--source', 'demo', '--url', `https://example.com/jobs/${id}`);
  if (status !== 'found') node('tracker.mjs', 'update', id, '--status', status);
  if (NEXT[company]) node('tracker.mjs', 'update', id, '--next', `${dayFromNow(NEXT[company][0])}: ${NEXT[company][1]}`);
  const dir = path.join(home, 'jobs', id);
  fs.mkdirSync(dir, { recursive: true });
  write(path.join(dir, 'jd.md'), `---\ncompany: "${company}"\ntitle: "${title}"\nlocation: "${location}"\nsource: demo (fictional)\n---\n\nA fictional posting used for the jobagent demo.\n`);
  write(path.join(dir, 'analysis.json'), {
    job_id: id, company, title, location, fit_score: fit, recommendation: rec,
    salary: i % 2 ? 'not stated' : 'INR 45–60 L (posted)',
    reason: rec === 'stretch'
      ? 'Leadership-heavy role; the record shows tech-lead work but no people management yet.'
      : 'Strong React Native + TypeScript match; the crash-rate and migration results map directly to the must-haves.',
    red_flags: rec === 'apply' ? [] : ['Kotlin listed as a must-have; the record only has it as a caveat skill.'],
    requirements: [], score_breakdown: {}, dealbreakers_hit: [], keywords: [], angle: '',
  });
  if (!prepared) continue;
  write(path.join(dir, 'resume.json'), { ...baseResume, job_id: id });
  node('render-resume.mjs', path.join(dir, 'resume.json'), '--html-only');
  write(path.join(dir, 'resume.pdf'), '%PDF-1.4\n% demo placeholder: run `ja render` with Chrome installed for a real PDF\n');
  write(path.join(dir, 'answers.json'), [
    { question: 'Are you legally authorised to work in India?', answer: 'Yes', source: 'preferences.application_answers.work_authorization' },
    { question: 'Years of React Native experience', answer: '5', source: 'record: s.rn (computed from role dates)' },
    { question: 'Notice period', answer: '60 days', source: 'preferences.application_answers.notice_period' },
    { question: 'Current CTC', answer: '', source: 'preferences: decline to state', needs_input: true },
  ]);
  write(path.join(dir, 'cover-letter.md'), `Dear ${company} hiring team,\n\nI led a 14-screen React Native migration at Lumen Health that cut the crash rate from 2.1% to 0.4%, and I'd like to bring that focus on reliability to the ${title} role.\n\n— Asha Verma (fictional demo candidate)\n`);
  if (decision) {
    recordReview(id, decision, decision === 'changes_requested' ? 'Lead with the crash-rate result and shorten the summary to two lines.' : '');
    if (decision === 'changes_requested') {
      // The revision redrafted the cover letter, so the earlier decision no longer matches the files.
      fs.appendFileSync(path.join(dir, 'cover-letter.md'), '\nP.S. (revised) Summary shortened to two lines as requested.\n');
      write(path.join(dir, 'revision.json'), { status: 'done', started_at: daysAgo(0.02), finished_at: daysAgo(0.01), exit_code: 0, log: null, note: 'Lead with the crash-rate result and shorten the summary to two lines.' });
    }
  }
}
write(path.join(home, 'inbox', `${new Date().toISOString().slice(0, 10)}-digest.md`), '# Job digest (demo)\n\n**New matches: 3** — all fictional.\n');

console.log(`Demo data (fictional) written to ${home}`);
if (args.serve) {
  console.log('Starting the dashboard on the demo folder…');
  spawn(process.execPath, [path.join(REPO_ROOT, 'scripts', 'dashboard.mjs'), '--port', String(args.port || 4478), '--no-auto-revise'], { env, stdio: 'inherit' });
} else {
  console.log(`Open it with:\n  JOBAGENT_HOME="${home}" ja dashboard --port 4478 --no-auto-revise`);
}
