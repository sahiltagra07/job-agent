// Shared helpers for jobagent scripts. Zero dependencies, Node 18+.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function jobagentHome() {
  const raw = process.env.JOBAGENT_HOME || path.join(os.homedir(), '.jobagent');
  return raw.startsWith('~') ? path.join(os.homedir(), raw.slice(1)) : path.resolve(raw);
}

export function homePath(...parts) {
  return path.join(jobagentHome(), ...parts);
}

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`File not found: ${file}`);
    throw new Error(`Could not parse JSON in ${file}: ${err.message}`);
  }
}

/** Write via temp file + rename so a crash never leaves a half-written file. */
export function writeFileAtomic(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, file);
}

export function writeJsonAtomic(file, value) {
  writeFileAtomic(file, JSON.stringify(value, null, 2) + '\n');
}

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line, i) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(`Bad JSON on line ${i + 1} of ${file}`);
      }
    });
}

export function writeJsonl(file, rows) {
  writeFileAtomic(file, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
}

export function slugify(s, max = 40) {
  return String(s)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** Stable job id: company-title-hash. The hash uses the URL when known so reposts of the same title stay distinct. */
export function jobId({ company, title, url }) {
  const basis = url ? url.replace(/[?#].*$/, '').toLowerCase() : `${company}|${title}`.toLowerCase();
  const hash = crypto.createHash('sha1').update(basis).digest('hex').slice(0, 6);
  return `${slugify(company, 24)}-${slugify(title, 32)}-${hash}`;
}

export function nowIso() {
  // Local time with offset, e.g. 2026-12-07T16:30:00+05:30
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(off / 60)}:${pad(off % 60)}`
  );
}

/** Today's local date, YYYY-MM-DD. */
export const today = () => nowIso().slice(0, 10);

/** Date part of a tracker next_action ("YYYY-MM-DD: action"), or null. */
export const nextDate = (row) => row.next_action?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || null;

/**
 * Is a tracker row due for attention? Due when its next action date is today or past, or when an
 * application in flight (applied/screening/interview) has not changed for `days` days.
 * Returns null when not due, else { overdue, reason }.
 */
export function dueInfo(row, { days = 7, on = today(), now = Date.now() } = {}) {
  const d = nextDate(row);
  if (d && d <= on) return { overdue: d < on, reason: row.next_action.slice(d.length).replace(/^[\s:–-]+/, '') || 'Next action due' };
  if (['applied', 'screening', 'interview'].includes(row.status) && Date.parse(row.updated_at) < now - days * 864e5)
    return { overdue: true, reason: `No change for ${days}+ days: follow up` };
  return null;
}

/** Minimal --flag value parser. Returns { _: positional[], flag: value|true }. */
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else {
        if (out[key] !== undefined) out[key] = [].concat(out[key], next);
        else out[key] = next;
        i++;
      }
    } else out._.push(a);
  }
  return out;
}
