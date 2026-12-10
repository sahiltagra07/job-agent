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

## Steps

1. **Plan the story** from `analysis.angle` and the strong matches: which 2–3 achievements
   should a reader see in the first 10 seconds?
2. **Select**: for each role/project, pick highlights that support the JD's must-haves,
   then nice-to-haves, then general strength. Keep the most recent role richest. Drop the
   rest. Older roles may collapse to 1–2 bullets.
3. **Rewrite bullets** — for each, start from the record text and:
   - lead with the outcome or a strong verb *the record supports* (don't upgrade
     "contributed" to "led")
   - use JD vocabulary only where it means the same thing (`analysis.keywords`)
   - keep every number exactly as recorded; approximate ones get "about"/"~"
   - you may merge two highlights from the same role, citing both
   - one or two lines each
4. **Summary and label**: 1–2 sentences / one line built from cited facts (`basics`,
   highlights, skills). No adjectives that aren't backed by anything ("world-class").
5. **Skills section**: JD-relevant claimable skills first; `with-caveat` skills shown with
   their caveat in `display`; never a `can_claim: "no"` skill; never a JD gap.
6. **Write** `jobs/<id>/resume.json` (schema `schema/tailored-resume.schema.json`):
   - `record_updated_at` = the record's `updated_at`
   - headers (company, title, dates, institution) copied exactly from the record
   - every `label`, `summary` and bullet has `sources` with record ids
   - `change_log`: what you emphasised, merged, dropped, reworded and why
7. **Self-review before validating** — the validator can't catch meaning. For each bullet
   ask: would the user be comfortable defending this sentence in an interview, with the
   cited entry as their only proof? If not, tone it down.
8. **Validate**: `$JOBAGENT_HOME/bin/ja validate jobs/<id>/resume.json`.
   - Errors → fix the *resume* (cite correctly, remove the claim, hedge the number) and
     re-run. Never edit `record.json` to make it pass.
   - Warnings → resolve or explain each to the user.
9. **Render**: `$JOBAGENT_HOME/bin/ja render jobs/<id>/resume.json` → `resume.html` + `resume.pdf`.
   If `preferences.resume.formats` includes `docx`, also build `resume.docx` from the same
   resume.json (use the docx skill if available), same content and order.
   Check page count against `resume.max_pages`; if over, drop the weakest bullets — don't
   shrink fonts below 10pt.
10. **Track**: `ja tracker update <id> --status tailored --set resume=jobs/<id>/resume.pdf`.

## Report to the user

- The file path(s).
- The change log in plain words (top 5 changes).
- JD requirements left unaddressed because they're gaps — so the user isn't surprised.
- Any bullet you softened and why.
