---
name: job-alert
description: Run the unattended daily job scan — search for new postings, skip already-seen ones, score the best few, pre-draft tailored resumes for strong matches, and write a dated digest to the inbox for the user to review. Never applies or sends anything. Use for scheduled/headless runs, or when the user asks for "today's matches" or "new jobs since last time".
---

# Job alert (unattended-safe)

This runs on a schedule (cron/launchd calling `claude -p "/jobagent:daily"`), often with
nobody watching. Per `rules/approval-gates.md` it may **search, read, score, draft and
record** — never submit, send, upload or message. Nobody can answer questions, so don't ask
any: make the reasonable choice and note it in the digest.

## Steps

1. **Check setup.** `$JOBAGENT_HOME/profile/record.json` and `preferences.json` must exist.
   If not, write a digest saying setup is needed and stop.
2. **Search**: run the `job-search` skill, excluding LinkedIn assisted mode, with these
   differences: skip any id where `ja tracker seen <id>` exits 0; after the run,
   `ja tracker mark-seen <ids...>` for everything you looked at (kept or dropped).
3. **If nothing new survives the filters**, write a one-line digest ("No new matches —
   N postings checked, M filtered") and stop. This keeps quiet days cheap.
4. **Pre-rank cheaply** before using judgement: count how many of the record's
   `can_claim: "yes"` skill names and aliases appear in each JD, plus title match with
   `targets.roles`. Keep the top `limits.digest_size` (default 10).
5. **Analyse** those with `jd-analyzer`.
6. **Pre-draft** a tailored resume (`resume-tailor`, including validate + render) for the
   top 3 with recommendation `apply` — so the user can review and apply in minutes. Leave
   status `tailored`; don't apply.
7. **Follow-ups**: include `ja tracker due` output.
8. **Write the digest** to `$JOBAGENT_HOME/inbox/<YYYY-MM-DD>-digest.md`:

```markdown
# Job digest — 2026-12-07
**New matches: 6** (42 checked, 31 filtered: 12 location, 9 seniority, 6 seen, 4 excluded)

| Fit | Role | Company | Where | Salary | Why it fits | Gaps | Ready |
|---|---|---|---|---|---|---|---|
| 84 | Senior React Native Engineer | Orbit | Bengaluru · hybrid | not stated | RN migration + perf wins | Kotlin (caveat) | resume ✓ |

## Red flags
## Follow-ups due
## Notes (choices made without asking)
```

9. If a notification channel is configured (desktop notification, email draft via a
   connected mail tool), send only a short "N new matches, top: <role> at <company> (84)"
   pointer to the digest — not the user's data.

## Output to the scheduler

Print the digest path and a one-line summary as the final message.
