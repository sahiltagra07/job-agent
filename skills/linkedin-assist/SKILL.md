---
name: linkedin-assist
description: Work in the user's own logged-in LinkedIn tab in their browser to search jobs, read postings, find possible referrers at a company, and fill Easy Apply forms with the tailored resume and answers from the career record — pausing for the user's explicit approval before every submit or message, at human pace and within daily caps. Use when the user asks to search or apply on LinkedIn, or to find connections at a company.
---

# LinkedIn assist (assisted mode)

LinkedIn's User Agreement restricts bots and automated access, and accounts that act
like bots get restricted. This skill works **as the user's assistant in their own browser
session**, never as an unattended bot. Read `$JOBAGENT_HOME/rules/platform-etiquette.md`
and `approval-gates.md` first.

## Hard rules

- Only when the user is present in this session. Unattended/scheduled runs never use
  this skill.
- Use the user's existing browser (Claude in Chrome, the app's built-in browser, or a
  Playwright session connected to their Chrome profile). Never type a password; if logged
  out, ask the user to log in.
- One tab, human pace: a few seconds between actions; no parallel tabs.
- Caps from `preferences.limits`; check `ja tracker stats` → `applied_today` before
  starting and stop at the cap.
- **Stop** on CAPTCHA, "unusual activity", restriction notices or security checks. Tell the
  user. Don't retry.
- No bulk profile scraping, no exporting connections, no automated connection requests.

## Mode: search

1. Open LinkedIn Jobs search with the user's target role and location (from
   `preferences.targets`, or what they said). Use filters: date posted (past week), work
   mode, experience level, and "Easy Apply" if the user wants quick applies.
2. Read the result list (titles, companies, locations). Open each promising posting once,
   capture the full description, and save as in `job-search` step 4 (source `linkedin`,
   the canonical `linkedin.com/jobs/view/<id>` url).
3. Stop after ~25 postings or the page cap. Hand off to `jd-analyzer`.

## Mode: find referrers

For a company the user is applying to: open the company page → People, and look for
1st/2nd-degree connections in relevant teams. List up to 5 (name, title, connection
degree, shared link) for the user. Drafting a message → `outreach-writer`; sending needs
approval.

## Mode: apply (Easy Apply)

Preconditions for each job: `analysis.json` exists, `resume.pdf` exists and
`ja validate jobs/<id>/resume.json` passes, tracker status is `tailored`.

1. Open the posting; confirm it's still open and is the same job (title/company match).
2. Start Easy Apply. For each form step:
   - Contact fields: from `record.basics` (check they match what LinkedIn prefilled).
   - Resume: upload `jobs/<id>/resume.pdf` (upload is part of the approval summary below).
   - Screening questions: answer from `preferences.application_answers` and the record
     (years of a skill = computed from role dates/`skills[].years`; never round up). Any
     question you can't answer from those → collect it for the user, don't guess.
   - Cover letter field: use `jobs/<id>/cover-letter.md` if approved, else leave empty.
3. Before the final **Submit**, stop and show the approval summary:
   job, company, resume file, every answer, cover letter (yes/no), anything you couldn't
   answer. Ask: submit / edit / skip.
4. Only on an explicit "submit" (or "yes") for this job: click Submit, confirm the
   success screen, then
   `ja tracker update <id> --status applied --note "LinkedIn Easy Apply"` and save a
   screenshot or the confirmation text to `jobs/<id>/applied.txt`.
5. On skip: `ja tracker update <id> --note "skipped at submit: <reason>"`.

External "Apply on company site" buttons: open the ATS page and follow the same pattern
(fill → summary → explicit yes → submit → track). Account creation on an ATS is done by the
user.

## Report

Jobs applied, skipped (why), questions the user should add to
`preferences.application_answers` for next time, and remaining cap for today.
