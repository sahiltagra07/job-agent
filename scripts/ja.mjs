#!/usr/bin/env node
// `ja` command dispatcher — the seed of the jobagent CLI.  ja <command> [args...]
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT } from './lib.mjs';

const COMMANDS = {
  init: ['init', 'create/refresh the data folder'],
  validate: ['validate-resume', 'honesty-check a tailored resume.json'],
  render: ['render-resume', 'validate, then render resume.json to HTML + PDF'],
  tracker: ['tracker', 'add/update/list applications, follow-ups, seen jobs'],
  'job-id': ['job-id', 'stable id for a job'],
  dashboard: ['dashboard', 'local dashboard + application review at http://localhost:4477'],
  review: ['review', 'show review decisions made on the dashboard'],
  revise: ['revise', 'redraft an application after "Request changes" (headless)'],
  demo: ['demo', 'seed a fictional demo pipeline to try the dashboard'],
  'posting-guard': ['posting-guard', 'flag hidden text and AI-directed instructions in a posting'],
};

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd || !COMMANDS[cmd]) {
  console.error('usage: ja <command> [args]\n');
  for (const [c, [, d]] of Object.entries(COMMANDS)) console.error(`  ${c.padEnd(9)} ${d}`);
  process.exit(cmd ? 2 : 0);
}
const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts', `${COMMANDS[cmd][0]}.mjs`), ...rest], { stdio: 'inherit' });
process.exit(r.status ?? 1);
