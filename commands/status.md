---
description: Show your job pipeline, follow-ups due, or update a status
argument-hint: "[e.g. 'interview with Orbit on Friday' | 'weekly review']"
---
Use the `application-tracker` skill. User's request: $ARGUMENTS
If empty, show the pipeline summary and follow-ups due.
For "weekly review", delegate the analysis to the `job-agent` subagent (task: "review") and show its report.
