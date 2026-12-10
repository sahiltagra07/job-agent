#!/usr/bin/env node
// Application review decisions, recorded from the dashboard (or by hand).
//   ja review <job-id>                       show the decision and whether it is still valid
//   ja review <job-id> --json
//   ja review list [--json]                  every job that has a review
//
// A decision lives in jobs/<id>/review.json:
//   { decision: "approved" | "changes_requested" | "skipped", note, at, fingerprint, files, history: [...] }
// `fingerprint` is a hash of the exact application the user reviewed (REVIEWED_FILES).
// If any of those files changes afterwards, the approval is stale and must be reviewed again.
// An approval here is a review decision only: /jobagent:apply still asks for a final yes in chat.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { homePath, readJsonl, writeJsonAtomic, nowIso, parseArgs } from './lib.mjs';

export const REVIEWED_FILES = ['resume.json', 'resume.pdf', 'cover-letter.md', 'answers.json'];
export const DECISIONS = ['approved', 'changes_requested', 'skipped'];
const ID_RE = /^[a-z0-9][a-z0-9._-]*$/;

export function jobDir(jobId) {
  if (!ID_RE.test(jobId) || jobId.includes('..')) throw new Error(`Bad job id: ${jobId}`);
  return homePath('jobs', jobId);
}

/** Hash of the application as it is now: file names + contents of whichever REVIEWED_FILES exist. */
export function fingerprint(jobId) {
  const dir = jobDir(jobId);
  const h = crypto.createHash('sha256');
  const files = [];
  for (const f of REVIEWED_FILES) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) continue;
    files.push(f);
    h.update(f + '\0');
    h.update(fs.readFileSync(p));
    h.update('\0');
  }
  return { fingerprint: h.digest('hex'), files };
}

export function readReview(jobId) {
  const p = path.join(jobDir(jobId), 'review.json');
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

/** The review plus whether it still applies to the files on disk. */
export function reviewStatus(jobId) {
  const r = readReview(jobId);
  if (!r) return { job_id: jobId, decision: null, valid: false, reason: 'not reviewed' };
  const now = fingerprint(jobId);
  const valid = r.fingerprint === now.fingerprint;
  return {
    job_id: jobId,
    decision: r.decision,
    note: r.note || '',
    at: r.at,
    valid,
    reason: valid ? 'matches the reviewed files' : 'files changed since the review — review again',
  };
}

export function recordReview(jobId, decision, note = '') {
  if (!DECISIONS.includes(decision)) throw new Error(`decision must be one of ${DECISIONS.join(', ')}`);
  if (decision === 'changes_requested' && !String(note).trim()) throw new Error('A note is required when requesting changes');
  const dir = jobDir(jobId);
  if (!fs.existsSync(dir)) throw new Error(`No job folder for ${jobId}`);
  if (!fs.existsSync(path.join(dir, 'resume.json'))) throw new Error('Nothing to review yet: no tailored resume');
  const prev = readReview(jobId);
  const fp = fingerprint(jobId);
  const entry = { decision, note: String(note).slice(0, 4000), at: nowIso(), fingerprint: fp.fingerprint, files: fp.files };
  const review = { ...entry, history: [...(prev?.history || []), entry] };
  writeJsonAtomic(path.join(dir, 'review.json'), review);
  return review;
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const [target] = args._;
  if (!target) {
    console.error('usage: ja review <job-id> [--json] | ja review list [--json]');
    process.exit(2);
  }
  const ids =
    target === 'list'
      ? readJsonl(homePath('tracker', 'applications.jsonl'))
          .map((t) => t.job_id)
          .filter((id) => readReview(id))
      : [target];
  const out = ids.map(reviewStatus);
  if (args.json) console.log(JSON.stringify(target === 'list' ? out : out[0], null, 2));
  else if (!out.length) console.log('(no reviews)');
  else
    for (const r of out)
      console.log(`${r.job_id}: ${r.decision ?? 'not reviewed'}${r.decision ? (r.valid ? ' (valid)' : ' (STALE — files changed)') : ''}${r.note ? ` — ${r.note}` : ''}`);
}
