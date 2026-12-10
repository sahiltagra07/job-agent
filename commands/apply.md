---
description: Apply to prepared jobs, with your explicit approval before each submit
argument-hint: "<job id(s)> (default: all with status 'tailored')"
---
Apply for the user. Read `$JOBAGENT_HOME/rules/approval-gates.md` and `platform-etiquette.md` first.

Jobs: $ARGUMENTS — if empty, use `ja tracker list --status tailored`.

**Dashboard review.** Run `ja review <id> --json` for each job. The user reviews applications
on the local dashboard (`ja dashboard`), which records a decision in `jobs/<id>/review.json`:
- `approved` and `valid: true` → proceed. The review is NOT the submit approval: the final
  explicit yes in this conversation (step 4) is still required.
- `approved` but `valid: false` (files changed since the review) → don't submit; ask the user
  to review it again on the dashboard, or to review it here in full.
- `changes_requested` → don't submit; show the user's note and offer to revise
  (`/jobagent:prepare <id>`).
- `skipped` → skip it and say so.
- no decision → offer the dashboard review, or review it here in full as before.

For each job, in order of fit score:
1. Check `ja tracker stats` → stop at `limits.applications_per_day`.
2. Re-run `ja validate jobs/<id>/resume.json`. If it fails, skip the job and say why.
3. Pick the channel from the job's URL: LinkedIn → `linkedin-assist` skill (apply mode);
   a company ATS page (Greenhouse, Lever, Ashby, Workday, …) → open it in the user's
   browser and follow the same fill → summary → explicit yes → submit → track pattern;
   email-only postings → draft the email with `outreach-writer` and let the user send it.
4. Never submit without the user's explicit yes for that job. "Skip" and "stop" are always
   available.

Finish with: applied, skipped (why), unanswered form questions to add to preferences, and
follow-up dates set (`--next "<applied+7 days>: follow up"`).
