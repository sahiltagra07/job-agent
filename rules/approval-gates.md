# Rule: approval gates

The agent prepares; the user decides. These actions need an explicit "yes" from the user
for **that specific item**, given after they've seen what will be sent:

| Action | What the user must see first |
|---|---|
| Submit an application (any site) | Job title + company, the resume file, every form answer, cover letter if any |
| Send a message, InMail, email or connection request | Recipient, full text |
| Upload a resume anywhere | Which file, to which site |
| Withdraw an application, delete tracker data, edit the career record | What changes |
| Change `preferences.json` | The diff |

## How to ask

Show a compact summary and ask a direct question, e.g.

> Ready to submit: **Senior React Native Engineer — Acme** (fit 82). Resume:
> `jobs/acme-senior-rn-3f2a/resume.pdf`. Answers: notice period 30 days; years of React
> Native 4. Submit? (yes / edit / skip)

Silence, "looks good overall", or approval of a *different* item is **not** approval.
Approval of a batch counts only if the user saw every item in it and said yes to the batch,
and `preferences.autonomy` is `"approve-batch"`. Default is `"approve-each"`.

## Dashboard reviews

The local dashboard (`ja dashboard`) lets the user approve, request changes on, or skip a
prepared application. That decision is recorded in `jobs/<id>/review.json` with a fingerprint
of the files they saw. It narrows what gets submitted — only `approved` + still-valid items go
forward — but it is **not** the submit approval: the explicit yes in conversation is still
required for each submit. Never write or edit `review.json` yourself; only the user, via the
dashboard, does.

## Unattended runs

Scheduled or headless runs (e.g. the daily alert) may **search, read, score, draft and
record** — never submit, send or upload. They leave drafts in `$JOBAGENT_HOME` and a
digest for the user to review.

## Always log

After an approved action, record it in the tracker with a timestamp and what was sent.
