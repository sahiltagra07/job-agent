#!/usr/bin/env node
// Application tracker: $JOBAGENT_HOME/tracker/applications.jsonl (one JSON object per job).
//
//   add     --job-id ID --company C --title T [--url U] [--source S] [--status found] [--fit N] [--location L]
//   update  ID [--status S] [--fit N] [--note TEXT] [--next "YYYY-MM-DD: action"] [--set key=value ...]
//   get     ID
//   list    [--status S[,S2]] [--json]
//   due     [--days 7]          follow-ups: next action due, or applied with no change for N days
//   stats                       counts per status, applications today
//   seen    ID                  exit 0 if the job was seen before, 1 if not
//   mark-seen ID [ID ...]       record job ids as seen (dedupe for alerts)
import fs from 'node:fs';
import { homePath, nowIso, parseArgs, readJsonl, writeJsonl } from './lib.mjs';

const STATUSES = ['found', 'shortlisted', 'tailored', 'applied', 'screening', 'interview', 'offer', 'rejected', 'withdrawn', 'archived'];
const FILE = homePath('tracker', 'applications.jsonl');
const SEEN = homePath('seen.jsonl');

const [cmd, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
const die = (msg, code = 2) => {
  console.error(msg);
  process.exit(code);
};
const str = (v) => (typeof v === 'string' ? v : undefined);

function load() {
  if (!fs.existsSync(FILE)) die(`Tracker not found at ${FILE}. Run: node scripts/init.mjs`);
  return readJsonl(FILE);
}
function checkStatus(s) {
  if (s && !STATUSES.includes(s)) die(`Unknown status "${s}". Use one of: ${STATUSES.join(', ')}`);
}
function line(r) {
  const fit = r.fit_score !== undefined ? String(r.fit_score).padStart(3) : '  -';
  return `${r.status.padEnd(11)} ${fit}  ${r.job_id}  ${r.title} — ${r.company}${r.next_action ? `  [next: ${r.next_action}]` : ''}`;
}
const today = () => nowIso().slice(0, 10);

switch (cmd) {
  case 'add': {
    const id = str(args['job-id']);
    if (!id || !str(args.company) || !str(args.title)) die('add needs --job-id, --company and --title');
    const rows = load();
    if (rows.some((r) => r.job_id === id)) die(`${id} is already tracked — use update`, 1);
    const status = str(args.status) || 'found';
    checkStatus(status);
    const now = nowIso();
    const row = {
      job_id: id,
      company: args.company,
      title: args.title,
      url: str(args.url),
      location: str(args.location),
      source: str(args.source),
      status,
      fit_score: args.fit !== undefined ? Number(args.fit) : undefined,
      created_at: now,
      updated_at: now,
      history: [{ at: now, status }],
    };
    rows.push(row);
    writeJsonl(FILE, rows);
    console.log(`added ${id} (${status})`);
    break;
  }

  case 'update': {
    const id = args._[0];
    if (!id) die('update needs a job id');
    const rows = load();
    const row = rows.find((r) => r.job_id === id);
    if (!row) die(`${id} is not tracked`, 1);
    const now = nowIso();
    const event = { at: now };
    if (str(args.status)) {
      checkStatus(args.status);
      if (args.status !== row.status) {
        row.status = args.status;
        event.status = args.status;
        if (args.status === 'applied' && !row.applied_at) row.applied_at = now;
      }
    }
    if (args.fit !== undefined) row.fit_score = Number(args.fit);
    if (str(args.note)) event.note = args.note;
    if (str(args.next)) row.next_action = args.next;
    if (args.next === 'none') delete row.next_action;
    for (const kv of [].concat(args.set || [])) {
      const i = String(kv).indexOf('=');
      if (i < 1) die(`--set expects key=value, got "${kv}"`);
      const key = kv.slice(0, i);
      if (['job_id', 'history', 'created_at'].includes(key)) die(`${key} can't be changed`);
      row[key] = kv.slice(i + 1);
    }
    row.updated_at = now;
    if (Object.keys(event).length > 1) row.history.push(event);
    writeJsonl(FILE, rows);
    console.log(line(row));
    break;
  }

  case 'get': {
    const row = load().find((r) => r.job_id === args._[0]);
    if (!row) die(`${args._[0]} is not tracked`, 1);
    console.log(JSON.stringify(row, null, 2));
    break;
  }

  case 'list': {
    const want = str(args.status)?.split(',');
    want?.forEach(checkStatus);
    const rows = load().filter((r) => !want || want.includes(r.status));
    if (args.json) console.log(JSON.stringify(rows, null, 2));
    else if (!rows.length) console.log('(no jobs)');
    else rows.forEach((r) => console.log(line(r)));
    break;
  }

  case 'due': {
    const days = Number(str(args.days) || 7);
    const cutoff = Date.now() - days * 864e5;
    const t = today();
    const rows = load().filter((r) => {
      const nextDate = r.next_action?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
      if (nextDate && nextDate <= t) return true;
      return ['applied', 'screening', 'interview'].includes(r.status) && Date.parse(r.updated_at) < cutoff;
    });
    if (!rows.length) console.log('(nothing due)');
    rows.forEach((r) => console.log(line(r)));
    break;
  }

  case 'stats': {
    const rows = load();
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    rows.forEach((r) => counts[r.status]++);
    const appliedToday = rows.filter((r) => r.applied_at?.startsWith(today())).length;
    console.log(JSON.stringify({ total: rows.length, applied_today: appliedToday, ...counts }, null, 2));
    break;
  }

  case 'seen': {
    const id = args._[0];
    if (!id) die('seen needs a job id');
    process.exit(readJsonl(SEEN).some((r) => r.job_id === id) ? 0 : 1);
  }

  case 'mark-seen': {
    if (!args._.length) die('mark-seen needs at least one job id');
    const rows = readJsonl(SEEN);
    const have = new Set(rows.map((r) => r.job_id));
    const at = nowIso();
    let n = 0;
    for (const id of args._) if (!have.has(id)) rows.push({ job_id: id, at }), have.add(id), n++;
    writeJsonl(SEEN, rows);
    console.log(`marked ${n} new job(s) as seen`);
    break;
  }

  default:
    die(
      'Usage: tracker.mjs <add|update|get|list|due|stats|seen|mark-seen> ...\nSee the header of scripts/tracker.mjs for options.'
    );
}
