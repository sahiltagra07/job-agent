---
name: persona
description: Build or update the user's career record (the single source of truth about their experience, skills and stories) by importing their resume and LinkedIn data and interviewing them from objective facts to subjective motivations. Use at first setup, when the user wants to add a new role/project/skill, or when another skill finds the record missing or stale.
---

# Persona — build the career record

The career record (`$JOBAGENT_HOME/profile/record.json`, schema in
`schema/career-record.schema.json`) is the only thing other skills may say about the user.
This skill is the only one that writes it, and only with the user's confirmation.

## Before you start

1. Data folder is `$JOBAGENT_HOME` (default `~/.jobagent`). If `$JOBAGENT_HOME/bin/ja` is
   missing, run `node <repo>/scripts/init.mjs` (the repo root is two folders above this
   skill's folder).
2. Read `$JOBAGENT_HOME/rules/truthfulness.md` and `privacy.md`.
3. If `record.json` exists, this is an **update**: load it, ask what changed, and only
   touch those parts. Otherwise it's a **first build** — run all rounds.

## How to ask

- Use the AskUserQuestion tool for choices (levels, yes/no, can_claim), and plain questions
  for open answers. Ask in small batches (3–5 questions), never a wall of 30.
- Go from **objective to subjective**: facts first (they're quick and build trust), then
  achievements, then stories, then motivations.
- Never fill in a number, date or skill level yourself. If the user doesn't know, record it
  as unknown or `confidence: "approximate"` with their best estimate — their words.
- Show what you'll save before saving. Saving the record needs a yes (approval gate).

## Round 0 — Import

Ask for whatever they have:
- **Resume** (PDF/DOCX): copy into `profile/sources/`, extract roles, bullets, skills, education.
- **LinkedIn**: preferred is the official data export (LinkedIn → Settings → Data privacy →
  Get a copy of your data; it includes Positions, Skills, Education, Certifications as
  CSV). Copy the zip to `profile/sources/` and read the CSVs. Alternatively, with the user's
  OK, read their own profile page in their browser — one page, no crawling.
- Portfolio links (GitHub, App Store / Play Store, personal site) — note URLs only.

Merge into a **draft** record: one `work` entry per role, each bullet as a `highlight` with
an id like `w.<company-slug>.h1`. Mark every imported fact as unconfirmed in your notes —
nothing is final until Round 1.

## Round 1 — Confirm the facts (objective)

For each role, confirm: company name as it should appear, title, start/end (YYYY-MM),
employment type, location. Then walk its highlights:
- "Is this accurate as written?" → fix wording with them.
- For every number: "Where does this come from?" → `evidence`; "Exact or estimate?" →
  `confidence`.
- "Which skills does this show?" → `skills`.
Same for projects, education, certificates.

## Round 2 — Skills inventory

List every skill found so far plus common neighbours for their field, and for each ask
(AskUserQuestion, multi-select friendly):
- level: learning / working / strong / expert; years; last used
- **can_claim**: yes / with-caveat (ask for the wording, e.g. "working knowledge",
  "currently learning") / no
Also ask: "What are you learning right now?" → `with-caveat` entries. And "Anything people
assume you know but you don't?" → `can_claim: "no"` (so the agent never claims it).
Link each skill's `evidence` to highlight ids.

## Round 3 — Achievements deep-dive

Per role, 2–4 prompts, e.g.: "What are you proudest of here?", "What would your manager
say you were known for?", "What broke and how did you fix it?", "What changed because you
were there — users, speed, cost, quality, team?" Turn answers into new highlights (with
the user approving the wording and any numbers).

## Round 4 — Stories

Draft STAR stories for: a hard technical problem, a performance/quality win, conflict or
disagreement, a failure and what they learned, leading without authority, ambiguity.
Each story cites the highlight ids it draws on. Write in the user's voice; they approve.

## Round 5 — Motivations and fit (subjective)

Into `values` (never used as resume claims): what energises them, what drains them,
team size and pace they like, management vs IC, what they want to learn next, what they'll
avoid (on-call, travel, domains). Separate genuine **dealbreakers** and offer to add them
to `preferences.json`.

## Round 6 — Preferences

Fill `$JOBAGENT_HOME/preferences.json` (schema `schema/preferences.schema.json`): target
roles, seniority, locations, work mode, salary floor and currency, notice period, standard
application answers, job sources to enable, daily limits, autonomy (default
`approve-each`). Show the diff; save on yes.

## Save

1. Set `version: 1` and `updated_at` to now (ISO 8601 with offset).
2. Make sure every id is unique and every `evidence`/`sources` reference exists.
3. Write atomically: write `record.json.tmp`, then rename over `record.json`. Keep the
   previous version as `profile/record.<timestamp>.bak.json`.
4. Append a short dated summary of the session to `profile/persona-notes.md`.
5. Tell the user: roles, highlights, skills (by can_claim), stories captured; and the
   biggest gaps worth filling next time.

## Updates later

"I learned X", "I got promoted", "add this project": load the record, ask only the
relevant round's questions, save with a new `updated_at`. Tailored resumes made from the
older record will show a "record changed" warning in the validator — that's intended.
