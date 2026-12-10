---
name: resume-tailor
description: Tailor the user's resume to one job description using only facts from their career record — reorder, reword and select with every bullet citing its record source — then run the honesty validator and render PDF/DOCX. Use when the user asks to update, tailor, customise or optimise their resume or CV for a job, or as part of applying.
---

# Resume tailor

The point is a resume that's **more relevant, not more impressive than the truth**. Read
`$JOBAGENT_HOME/rules/truthfulness.md` before every run — it lists exactly what is allowed.

## Inputs

- `jobs/<id>/jd.md` and `jobs/<id>/analysis.json`. If the analysis is missing, run
  `jd-analyzer` first. If its recommendation is `skip`, confirm the user still wants this.
- `profile/record.json` and `preferences.json` (`resume.max_pages`, `resume.formats`).

## What gets a resume picked

Two readers decide: an applicant tracking system (ATS) that matches keywords and parses
text, then a recruiter who skims page 1 for a few seconds before deciding to read on.
Design for both, in this order:

- **Title match.** The label sits right under the name and uses the job's title family
  (e.g. "Director of Engineering", "Senior Engineering Manager") — only if the record has
  that title or the equivalent scope.
- **Must-haves visible on page 1.** Every must-have the user strongly or partly matches
  should be provable from the summary or the first role's bullets, not buried on page 2.
- **Numbers early.** Bullets with recorded metrics (scale, %, revenue, team size) go first
  in each role. Scope + action + result, in that order of what the record supports.
- **The job's own words.** ATS matching is mostly literal. Where a JD term means the same
  as a record fact, use the JD term in the bullet *and* list it in skills.
- **Length.** Respect `preferences.resume.max_pages`; if it's unset, use 2 for 10+ years
  or leadership roles and 1 otherwise. Page 1 must stand alone; page 2 is for proof, not filler.

## Steps

1. **Map requirements to evidence.** From `analysis.json`, list each must-have and
   nice-to-have with the record ids that prove it. The record may have changed since the
   analysis: re-check `evidence` against the current record, and if a match improved
   (e.g. gap → partial), update `analysis.json` and `ja tracker update <id> --fit <score>`.
2. **Plan the story** from `analysis.angle` and the strongest mapped evidence: which 2–3
   achievements should a reader see in the first 10 seconds? Put them in the summary.
3. **Select**: for each role, pick highlights that prove must-haves, then nice-to-haves,
   then general strength (metrics first). Budget for a 2-page resume of a senior
   candidate: 5–7 bullets for the most recent senior role(s), 3–5 for the next, 1–2 for
   roles older than ~8 years. Never drop a role from the timeline (gaps raise questions);
   collapse it to one bullet instead.
4. **Rewrite bullets** — for each, start from the record text and:
   - lead with the outcome or a strong verb *the record supports* (don't upgrade
     "contributed" to "led", "team built" to "built")
   - use JD vocabulary only where it means the same thing (`analysis.keywords`)
   - keep every number exactly as recorded; approximate ones get "about"/"~"
   - you may merge two highlights from the same role, citing both
   - one or two lines each; no bullet without a concrete noun (what, for whom, how big)
5. **Summary and label**: label = title family (one line). Summary = 3–4 lines: years and
   level, domains/scale matching the JD, 2 headline results with numbers, and what the
   user leads (teams, platforms). Built only from cited facts (`basics`, highlights,
   skills). No unbacked adjectives ("world-class", "visionary").
6. **Skills section**: JD-relevant claimable skills first, spelled as the JD spells them
   when the record lists that alias; `with-caveat` skills shown with their caveat in
   `display`; never a `can_claim: "no"` skill; never a JD gap. 12–20 skills.
7. **Keyword check**: for each term in `analysis.keywords`, note whether it appears in the
   resume text. Report coverage (e.g. 11/14) and which missing terms are true gaps vs
   wording you could still use honestly. Never add a gap to reach coverage.
8. **Write** `jobs/<id>/resume.json` (schema `schema/tailored-resume.schema.json`):
   - `record_updated_at` = the record's `updated_at`
   - headers (company, title, dates, institution) copied exactly from the record
   - every `label`, `summary` and bullet has `sources` with record ids (cite `basics` for
     facts from the record's `basics`, such as years of experience in its `summary`)
   - `change_log`: what you emphasised, merged, dropped, reworded and why
9. **Self-review before validating** — the validator can't catch meaning. For each bullet
   ask: would the user be comfortable defending this sentence in an interview, with the
   cited entry as their only proof? If not, tone it down.
10. **Validate**: `$JOBAGENT_HOME/bin/ja validate jobs/<id>/resume.json`.
   - Errors → fix the *resume* (cite correctly, remove the claim, hedge the number) and
     re-run. Never edit `record.json` to make it pass.
   - Warnings → resolve or explain each to the user.
11. **Render**: `$JOBAGENT_HOME/bin/ja render jobs/<id>/resume.json` → `resume.html` + `resume.pdf`.
   If `preferences.resume.formats` includes `docx`, also build `resume.docx` from the same
   resume.json (use the docx skill if available), same content and order.
   Check page count against `resume.max_pages`; if over, drop the weakest bullets — don't
   shrink fonts below 10pt.
12. **Track**: `ja tracker update <id> --status tailored --set resume=jobs/<id>/resume.pdf`.

## Report to the user

- The file path(s).
- The change log in plain words (top 5 changes) and the keyword coverage.
- JD requirements left unaddressed because they're gaps — so the user isn't surprised.
- Any bullet you softened and why.
