#!/usr/bin/env node
// Revise a prepared application after the user requested changes on the dashboard.
//   ja revise <job-id>            start a headless `claude -p "/jobagent:prepare <job-id>"` run
//   ja revise <job-id> --status   show the last revision run
//
// The run reads the user's note from jobs/<id>/review.json (the prepare command passes it to
// job-agent as the revision brief). Like scripts/daily.sh it gets no browser or messaging tools,
// so it can redraft files but can never submit, upload or send anything.
// State: jobs/<id>/revision.json  {status: running|done|failed, started_at, finished_at, exit_code, pid, log}
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, jobagentHome, homePath, writeJsonAtomic, nowIso, parseArgs } from './lib.mjs';
import { jobDir, readReview } from './review.mjs';

// Same allow-list as scripts/daily.sh: file + web tools, subagents, and jobagent's own `ja`
// launcher. Deliberately no general `node`: `node -e` could make requests or drive a browser.
function allowedTools() {
  const home = jobagentHome();
  return ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill', 'Task', 'Agent', `Bash(${home}/bin/ja:*)`];
}

function claudeEnv() {
  const extra = [path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.npm-global/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  return { ...process.env, JOBAGENT_HOME: jobagentHome(), PATH: [...extra, process.env.PATH || ''].join(path.delimiter) };
}

function findClaude(env) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['claude'], { env, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split('\n')[0].trim() : null;
}

function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readRevision(jobId) {
  const p = path.join(jobDir(jobId), 'revision.json');
  if (!fs.existsSync(p)) return null;
  try {
    const r = JSON.parse(fs.readFileSync(p, 'utf8'));
    // A run whose process vanished without recording an exit (e.g. machine slept/rebooted).
    // No pid yet = the runner is still starting (it writes its pid within a moment).
    const starting = r.status === 'running' && !r.pid && Date.now() - Date.parse(r.started_at) < 30000;
    if (r.status === 'running' && !starting && !alive(r.pid)) return { ...r, status: 'unknown', error: 'the run ended while the dashboard was not watching it; check the log' };
    return r;
  } catch {
    return null;
  }
}

/** Start a revision run in the background. Returns the revision state. */
export function startRevision(jobId) {
  const dir = jobDir(jobId); // validates the id
  if (!fs.existsSync(dir)) throw new Error(`No job folder for ${jobId}`);
  const review = readReview(jobId);
  if (review?.decision !== 'changes_requested') throw new Error('Revisions start only after "Request changes" with a note');
  const current = readRevision(jobId);
  if (current?.status === 'running') return current; // one run per job at a time

  const env = claudeEnv();
  const claude = process.env.JOBAGENT_CLAUDE_BIN || findClaude(env); // override for tests
  const logDir = homePath('logs');
  fs.mkdirSync(logDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').toLowerCase();
  const logName = `revise-${jobId}-${stamp}.log`;
  const logFile = path.join(logDir, logName);
  const statePath = path.join(dir, 'revision.json');

  if (!claude) {
    const failed = { status: 'failed', started_at: nowIso(), finished_at: nowIso(), error: 'claude CLI not found on PATH', log: null, note: review.note };
    writeJsonAtomic(statePath, failed);
    return failed;
  }

  // A small detached runner owns the claude process and records its result itself, so the
  // outcome is saved even if the dashboard is restarted or closed mid-run.
  // Written BEFORE spawning: the runner rewrites this file itself (with its pid) and records
  // the result, so a fast-finishing runner can't have its result overwritten by us.
  const state = { status: 'running', started_at: nowIso(), log: logName, note: review.note };
  writeJsonAtomic(statePath, state);
  const runner = spawn(process.execPath, [fileURLToPath(import.meta.url), '__run', jobId, logName, claude], {
    cwd: jobagentHome(),
    env,
    stdio: 'ignore',
    detached: true,
  });
  runner.unref();
  return { ...state, pid: runner.pid };
}

/** Runner body: run claude for one job, then record how it ended. */
function runRevision(jobId, logName, claude) {
  const statePath = path.join(jobDir(jobId), 'revision.json');
  const review = readReview(jobId);
  const state = { status: 'running', started_at: nowIso(), pid: process.pid, log: logName, note: review?.note || '' };
  writeJsonAtomic(statePath, state);
  const out = fs.openSync(homePath('logs', logName), 'a'); // closed when the runner exits
  fs.writeSync(out, `# ${nowIso()} revise ${jobId}\n# note: ${state.note}\n\n`);
  // Args are passed as an array (no shell), and the job id is already validated.
  // Plugin slash commands may not resolve in headless mode, so spell the workflow out.
  const prompt = [
    `/jobagent:prepare ${jobId}`,
    '',
    `If that command is not available, do the same thing by hand: read ${path.join(REPO_ROOT, 'commands', 'prepare.md')} and ${path.join(REPO_ROOT, 'agents', 'job-agent.md')}, and follow them for job ${jobId}.`,
    `This is a revision: the user's change request is the "note" in ${path.join(jobDir(jobId), 'review.json')}. Read $JOBAGENT_HOME/rules/*.md first.`,
    'Re-run `ja validate` and `ja render` on the resume, update answers.json if the note asks for it, never write review.json, and never submit, upload or send anything.',
  ].join('\n');
  const child = spawn(claude, ['-p', prompt, '--allowedTools', ...allowedTools()], {
    cwd: jobagentHome(),
    env: claudeEnv(),
    stdio: ['ignore', out, out],
  });
  child.on('exit', (code) => {
    fs.writeSync(out, `\n# ${nowIso()} exit ${code}\n`);
    writeJsonAtomic(statePath, { ...state, status: code === 0 ? 'done' : 'failed', finished_at: nowIso(), exit_code: code });
  });
  child.on('error', (e) => {
    writeJsonAtomic(statePath, { ...state, status: 'failed', finished_at: nowIso(), error: e.message });
  });
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '__run') {
    runRevision(process.argv[3], process.argv[4], process.argv[5]);
  } else {
  const args = parseArgs(process.argv.slice(2));
  const [jobId] = args._;
  if (!jobId) {
    console.error('usage: ja revise <job-id> [--status]');
    process.exit(2);
  }
  try {
    if (args.status) {
      console.log(JSON.stringify(readRevision(jobId) || { status: 'none' }, null, 2));
    } else {
      const s = startRevision(jobId);
      console.log(`revision ${s.status}${s.log ? ` — log: ${homePath('logs', s.log)}` : ''}${s.error ? ` — ${s.error}` : ''}`);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
}
