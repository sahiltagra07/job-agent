---
description: Prepare applications — research, fit analysis, tailored and validated resume, cover letter — for chosen jobs
argument-hint: "<job ids | job URL | 'top 3'>"
---
Delegate to the `job-agent` subagent with the task: "prepare $ARGUMENTS".
If $ARGUMENTS is a URL, ask job-agent to analyse it first and include the job id in its report.

Ask job-agent to also write `jobs/<id>/answers.json` for each job: the application form's
questions it can see, as `[{"question", "answer", "source", "needs_input"}]`, where `source` is
`preferences`, `record` or `draft`, and `needs_input: true` marks anything only the user can
answer (missing salary figure, legal attestations, unknowns). If `jobs/<id>/review.json` says
`changes_requested`, pass its `note` to job-agent as the revision brief.

Show its report. For each job that's ready, show the resume path and the top changes from its
change log, and offer: open the resume, edit something, review it on the dashboard (`ja dashboard`, http://localhost:4477), or go to
`/jobagent:apply <id>`.
