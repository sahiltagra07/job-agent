# Contributing to jobagent

Thanks for helping. jobagent handles people's careers and personal data, so a few rules
matter more than usual.

## Ground rules

1. **No real personal data, ever.** Not in code, tests, issues, screenshots or logs. Use
   `fixtures/` (fictional people with `example.com` emails and zeroed phone numbers).
   CI runs `node scripts/check-privacy.mjs` and fails on real-looking emails, phone numbers,
   home-folder paths or data files outside `fixtures/`.
2. **Honesty is the product.** Don't weaken the validator (`scripts/validate-resume.mjs`) or
   the rules in `rules/` to make a test pass. Changes to `rules/` need maintainer review.
3. **Nothing submits without the user.** Unattended paths (`daily.sh`, `ja revise`, the
   `job-agent` subagent) never get browser or messaging tools. Don't add them.
4. **Zero dependencies.** Scripts run on plain Node 18+. Ask in an issue before adding one.

## Workflow

- Bug fixes, docs and fixtures: open a PR directly.
- New features, skills, commands or job sources: open an issue first so we can agree on the
  shape.
- Run before pushing:

  ```sh
  npm test
  npm run check:privacy
  ```

- Try UI changes with fake data: `npm run demo` (dashboard on http://localhost:4478).
  Screenshots in `docs/images/` must come from the demo, never your own pipeline.

## Good first contributions

- Resume themes (`templates/*.css`)
- Job-source notes for more countries and regions (`skills/job-search/SKILL.md`)
- Validator test cases (`fixtures/resumes/`)
- Windows scheduling (a PowerShell port of `scripts/daily.sh`)
