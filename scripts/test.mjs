#!/usr/bin/env node
// Test suite: honesty validator against fixtures, plus tracker and init in a temp home.
// Run: npm test   (no dependencies)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT } from './lib.mjs';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'jobagent-test-'));
const env = { ...process.env, JOBAGENT_HOME: tmpHome };
const run = (script, ...args) => spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts', script), ...args], { env, encoding: 'utf8' });
const RECORD = path.join(REPO_ROOT, 'fixtures/persona/record.json');
const validate = (file) => JSON.parse(run('validate-resume.mjs', path.join(REPO_ROOT, file), '--record', RECORD, '--json').stdout);

let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.log(`  ✗ ${name}\n    ${e.message}`);
    process.exitCode = 1;
  }
};

console.log('validator');
test('honest resume passes with no errors', () => {
  const r = validate('fixtures/resumes/good.json');
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

const bad = validate('fixtures/resumes/dishonest.json');
const has = (re) => bad.errors.some((e) => re.test(`${e.where}: ${e.msg}`));
for (const [name, re] of [
  ['inflated years', /summary: number "7"/],
  ['can_claim:no skill in text', /summary: mentions "Flutter"/],
  ['changed job title', /title "Lead Mobile Engineer"/],
  ['invented count', /number "20"/],
  ['invented percentage', /number "90%"/],
  ['highlight from another employer', /belongs to "w.kite"/],
  ['approximate number stated as exact', /"200k" is approximate/],
  ['caveat skill without caveat (text)', /mentions "Kotlin" without its caveat/],
  ['unknown source id', /unknown record id "w.lumen.h9"/],
  ['can_claim:no skill in skills list', /skills\[0\]: "Flutter"/],
  ['caveat skill without caveat (skills list)', /skills\[1\]: "Kotlin" must be shown/],
  ['skill not in record', /ref "s.go" is not in the record/],
])
  test(`catches: ${name}`, () => assert.ok(has(re), `missing error matching ${re}`));
test('warns on unsupported leadership verb', () => assert.ok(bad.warnings.some((w) => /leadership verb/.test(w.msg))));
test('warns when record changed after tailoring', () => assert.ok(bad.warnings.some((w) => /record changed/.test(w.msg))));
test('exit code is 1 on errors', () =>
  assert.equal(run('validate-resume.mjs', path.join(REPO_ROOT, 'fixtures/resumes/dishonest.json'), '--record', RECORD).status, 1));

console.log('init & tracker');
test('init creates the data folder and launcher', () => {
  assert.equal(run('init.mjs').status, 0);
  for (const f of ['preferences.json', 'tracker/applications.jsonl', 'rules/truthfulness.md', 'bin/ja', 'config.json'])
    assert.ok(fs.existsSync(path.join(tmpHome, f)), `${f} missing`);
});
test('init is idempotent and keeps user files', () => {
  fs.writeFileSync(path.join(tmpHome, 'preferences.json'), '{"mine":true}');
  run('init.mjs');
  assert.equal(fs.readFileSync(path.join(tmpHome, 'preferences.json'), 'utf8'), '{"mine":true}');
});
test('job ids are stable', () => {
  const a = run('job-id.mjs', '--company', 'Acme', '--title', 'iOS Engineer', '--url', 'https://x.com/j/1?ref=li').stdout;
  const b = run('job-id.mjs', '--company', 'Acme', '--title', 'iOS Engineer', '--url', 'https://x.com/j/1').stdout;
  assert.equal(a, b);
  assert.match(a.trim(), /^acme-ios-engineer-[0-9a-f]{6}$/);
});
test('tracker add/update/history/dedupe', () => {
  assert.equal(run('tracker.mjs', 'add', '--job-id', 'j1', '--company', 'Acme', '--title', 'iOS').status, 0);
  assert.equal(run('tracker.mjs', 'add', '--job-id', 'j1', '--company', 'Acme', '--title', 'iOS').status, 1);
  assert.equal(run('tracker.mjs', 'update', 'j1', '--status', 'applied', '--note', 'hi').status, 0);
  assert.equal(run('tracker.mjs', 'update', 'j1', '--status', 'nope').status, 2);
  const row = JSON.parse(run('tracker.mjs', 'get', 'j1').stdout);
  assert.equal(row.status, 'applied');
  assert.ok(row.applied_at);
  assert.equal(row.history.length, 2);
});
test('seen / mark-seen', () => {
  assert.equal(run('tracker.mjs', 'seen', 'zz').status, 1);
  run('tracker.mjs', 'mark-seen', 'zz');
  assert.equal(run('tracker.mjs', 'seen', 'zz').status, 0);
});

fs.rmSync(tmpHome, { recursive: true, force: true });
console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
