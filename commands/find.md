---
description: Search for matching jobs now and rank them by fit
argument-hint: "[optional overrides, e.g. 'remote only, senior iOS']"
---
Delegate to the `job-agent` subagent with the task: "find jobs" plus these overrides: $ARGUMENTS

When it returns, show its Top matches table and ask which ones to prepare
(tailored resume + cover letter if needed) — then run `/jobagent:prepare` with the chosen ids.
If the user wants LinkedIn included and is here now, run the `linkedin-assist` skill's search
mode yourself (it needs the user's browser), then send the saved jobs to `job-agent` for analysis.
