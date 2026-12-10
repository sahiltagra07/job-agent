# Roadmap

## v0.1 — skills, rules, agent

- [x] Career record schema (JSON Resume field names + ids, evidence, `can_claim`)
- [x] Preferences, job analysis and tailored-resume schemas
- [x] Rules: truthfulness, approval gates, privacy, platform etiquette, data layout
- [x] 10 skills, `job-agent` subagent, 8 commands
- [x] Honesty validator, tracker, job ids, HTML/PDF renderer, `ja` launcher — zero dependencies
- [x] Daily headless run + scheduling docs
- [x] Test suite + CI (Node 18/20/22)

## v0.2 — local dashboard and review

- [x] `ja dashboard`: zero-dependency local page (127.0.0.1 only, per-process token,
      origin + Host checks): pipeline board, fit scores, follow-up digests
- [x] Application review: exact resume PDF, cover letter and sourced form answers;
      Approve / Request changes / Skip recorded in `jobs/<id>/review.json`
- [x] Approvals bound to a fingerprint of the reviewed files — any change clears them
- [x] "Request changes" → background redraft (`ja revise`) with no browser tools
- [x] `ja demo`: fictional pipeline for trying the dashboard
- [x] `ja posting-guard` + `rules/untrusted-content.md`: postings are data, not instructions
- [x] Daily scan fixes: runs from `~/.jobagent/bin` (macOS privacy), loads the plugin via
      `--plugin-dir`; `ja` falls back to the installed plugin
- [x] Tests for review, revise and the dashboard API; CI privacy check

## v0.3 — MCP server, adapters and dashboard v2

- [ ] Persona questionnaire and resume-vs-record diff in the dashboard
- [ ] Approval tokens: submits require a token minted only by the dashboard/CLI prompt —
      makes the approval gate enforceable in code, not just in instructions
- [x] Dashboard UI revamp: new layout, light/dark themes, Due today panel, board and list
      views, job details drawer, redesigned review screen
- [ ] `packages/mcp-server`: expose search adapters, tracker, validator and renderer as MCP
      tools so any MCP client (not only Claude Code) can drive jobagent.
- [ ] Source adapters as code: Greenhouse, Lever, Ashby, RSS, Adzuna — with fetch-level
      rate limits; a documented adapter interface for community sources.
- [ ] Cheap pre-ranking in code (skill/alias overlap) before any model call.
- [ ] Browser package: Playwright over CDP to the user's own Chrome profile, with pacing,
      caps and CAPTCHA stop built in.

## v0.4 — more of the pipeline

- [ ] Faster, more targeted resume tailoring from the job description: map each
      requirement to record entries, update only the bullets that matter, and re-check
      with `ja validate` (reword and reorder only — never add facts)
- [ ] DOCX rendering and more resume themes
- [ ] JSON Resume import/export
- [ ] Gmail/Outlook status detection (opt-in), calendar events for interviews
- [ ] ATS form-filling profiles (Greenhouse, Lever, Workday)
- [ ] Hooks: block `Write` to `record.json` outside the persona skill; block browser
      clicks on submit buttons without an approval token
- [ ] Attended LinkedIn capture: save a posting you're reading in your own browser tab
      straight into `jobs/<id>/jd.md` (for sites that block automated fetches)

## Ideas

- Model-agnostic runner (any OpenAI-compatible or local model) for the non-Claude path
- Salary benchmarking and offer comparison
- Skill-gap learning plans from rejected/stretch roles
