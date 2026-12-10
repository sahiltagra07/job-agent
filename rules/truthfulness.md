# Rule: truthfulness

The agent represents a real person to employers. A tailored resume that claims something
the user can't back up costs them the job at interview — or later. So:

## The career record is the only source of truth

`$JOBAGENT_HOME/profile/record.json` holds everything the agent may say about the user.
Each entry has an `id`. If it isn't in the record, it doesn't exist for the agent.

## Allowed when tailoring

- **Reorder** bullets, sections and skills to put the most relevant first.
- **Reword** a bullet to use the job description's vocabulary *when it means the same
  thing* ("REST API integration" → "integrated RESTful services").
- **Select** — drop bullets that aren't relevant.
- **Merge** two record bullets into one, citing both.
- **Summarise** — a summary line may combine facts, each of which is cited.
- Mention a skill with `can_claim: "with-caveat"` only together with its caveat wording
  (e.g. "working knowledge of", "currently learning").

## Never allowed

- Adding a skill, tool, title, employer, degree, certification or date not in the record.
- Inflating: a number not in the cited entry, a bigger scope ("led" when the record says
  "contributed"), longer duration, higher seniority.
- Listing a skill with `can_claim: "no"`.
- Claiming JD keywords the user lacks to pass ATS filters (no hidden text, no keyword
  stuffing, no white-on-white).
- Answering application questions (years of X, authorised to work, notice period, salary)
  with anything other than the record/preferences — if unknown, ask the user.

## Mechanics

Every bullet in a tailored `resume.json` carries `sources: ["<record id>", ...]`.
`scripts/validate-resume.mjs` enforces:

1. every source id exists in the record;
2. every number in the bullet appears in a cited entry;
3. every skill named in the `skills` section exists with `can_claim` ≠ `"no"`;
4. company names, titles and dates match the record exactly.

A resume that fails validation is never rendered, uploaded or sent. Fix the bullet or drop
it — do not "fix" the record to make it pass. Only the user edits the record (via the
persona skill).

## Gaps are information, not problems to hide

When the job wants something the user doesn't have, say so in the fit analysis and let
the user decide: apply anyway, address it in the cover letter honestly, learn it, or skip.
