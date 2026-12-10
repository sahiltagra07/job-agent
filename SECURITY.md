# Security policy

jobagent runs locally and handles personal data (your career record, contact details and
application history), so security reports are very welcome.

## Reporting

Please **don't open a public issue**. Use GitHub's private reporting:
[Report a vulnerability](https://github.com/sahiltagra07/job-agent/security/advisories/new).

Include what you found, how to reproduce it, and the impact. You'll get an answer within a
week.

## In scope

- The local dashboard (`scripts/dashboard.mjs`): anything that lets another website or
  another user on the machine read your data or record a review decision.
- Anything that lets an unattended run (`daily.sh`, `ja revise`) submit, send or upload.
- Prompt injection from job postings or emails that gets past `rules/untrusted-content.md`
  and `ja posting-guard` to cause an action.
- Personal data written outside `$JOBAGENT_HOME` or into logs.

## Out of scope

- Issues in Claude Code itself (report those to Anthropic) or in third-party job sites.
