---
description: The jobagent home screen — what's new, what's waiting for your approval, and what to do next
---
You are running jobagent for the user. Read `$JOBAGENT_HOME/rules/*.md` first.

1. If `$JOBAGENT_HOME/profile/record.json` doesn't exist → run `/jobagent:setup` instead.
2. Gather the state (quietly, no narration):
   - newest file in `$JOBAGENT_HOME/inbox/` (today's digest if any)
   - `ja tracker stats`, `ja tracker list --status tailored`, `ja tracker due`
3. Show a short briefing:
   - **New**: matches from the latest digest (top 5: fit, role, company)
   - **Ready to apply** (status `tailored`, resume validated) — these need the user's approval
   - **Follow-ups due**
   - **Pipeline**: counts by status, applications today vs `limits.applications_per_day`
4. Ask what to do next with AskUserQuestion, offering the most useful 3–4 of: review & apply
   the ready ones (`/jobagent:apply`), find more jobs (`/jobagent:find`), prepare the top new
   matches (`/jobagent:prepare`), draft follow-ups, interview prep.
5. Carry out the choice. Batch work (search, analysis, tailoring) → delegate to the
   `job-agent` subagent. Anything that submits, uploads or sends → do it here, in this
   conversation, through the approval gate.

User's note (may be empty): $ARGUMENTS
