# Rule: data layout

All skills read and write the same files so they can hand work to each other. Create the
layout with `node scripts/init.mjs`.

```
$JOBAGENT_HOME/                     (default ~/.jobagent)
├── profile/
│   ├── record.json                 career record — source of truth (schema/career-record.schema.json)
│   ├── persona-notes.md            free-form answers from the persona interview
│   └── sources/                    original resume(s), LinkedIn export, etc.
├── preferences.json                targets, filters, limits, autonomy (schema/preferences.schema.json)
├── jobs/
│   └── <job-id>/                   one folder per job (id from scripts/job-id.mjs)
│       ├── jd.md                   job description as fetched, with url + fetched_at header
│       ├── analysis.json           fit score, requirements, gaps, red flags
│       ├── company.md              company research notes
│       ├── resume.json             tailored resume with sources (must pass validator)
│       ├── resume.pdf / .docx      rendered output
│       ├── cover-letter.md         optional
│       ├── answers.json            drafted form answers [{question, answer, source, needs_input}]
│       ├── review.json             the user's dashboard review decision (scripts/review.mjs)
│       ├── messages/               outreach drafts and sent copies
│       └── prep.md                 interview prep
├── tracker/
│   └── applications.jsonl          one JSON object per job (managed by scripts/tracker.mjs)
├── companies/<slug>.md             company research not tied to one job
├── inbox/
│   └── YYYY-MM-DD-digest.md        job alert digests and weekly reviews for the user
├── logs/                           output of scheduled runs
├── bin/ja                          launcher for the helper scripts (created by init)
├── seen.jsonl                      job ids already seen (dedupe for alerts)
└── rules/                          copy of the repo rules (so skills always find them)
```

## Conventions

- Dates: ISO 8601 (`2026-12-07`, `2026-12-07T16:30:00+05:30`).
- Never delete a job folder; set tracker status to `archived` instead.
- Write files atomically where possible (write temp → rename) so a crash can't corrupt
  `record.json` or the tracker.
- Tracker statuses: `found → shortlisted → tailored → applied → screening → interview →
  offer | rejected | withdrawn | archived`.
