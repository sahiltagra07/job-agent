# Changelog

## Unreleased

### Added
- Job search: SmartRecruiters feeds (`sources.smartrecruiters_companies`) and company career
  sites (`sources.career_sites`, with access `feed`, `page` or `search-only`).
- `skills/job-search/company-sources.md`: where DoorDash, Lyft, Airbnb, Delivery Hero, Amazon,
  Apple, Snap, Google and Revolut publish jobs, how jobagent may read each, and how to add
  another company.
- Big job boards are filtered by title and location from the list before any full posting
  is fetched.

### Changed
- Resume tailoring: a method aimed at what gets a resume picked (ATS keyword match, then a
  recruiter's skim of page 1). Map each requirement to record evidence, keep must-haves and
  numbers on page 1, use the job's own words where they mean the same, report keyword
  coverage, and refresh the fit score when the record has improved. 2 pages by default for
  10+ years or leadership roles.
- Resume template: long roles can now split across pages (titles stay with their first
  bullet), so page 1 is no longer left part-empty.
- Platform etiquette: read career pages only where robots.txt allows; on a 403, 429, CAPTCHA
  or robots.txt block, stop using that site and use web search instead. Never use endpoints
  that need credentials, and never retry around a block.

## 0.3.0 — 2026-12-10

### Changed
- Dashboard redesign: new layout and spacing, light and dark themes with a toggle, a fit
  filter (Any / 70+ / 80+), board and list views, a job details drawer, and a redesigned
  application review screen. System fonts only; the page still loads nothing from the internet.

### Added
- "Due today" panel and a next-step line on every job, from the tracker's `next_action` dates
  and stale applications. `/api/state` now includes `next_action`, `next_date`, `due` and `today`.
- `#job=<id>` links open a job's details; `?theme=light|dark` and `?view=board|list` set the
  theme and view.
- `ja demo` seeds next actions so the demo shows due items.

### Fixed
- `ja tracker due` and the dashboard share one rule for what is due (`dueInfo` in `lib.mjs`).

## 0.2.0 — 2026-12-10

### Added
- Local dashboard (`ja dashboard`): pipeline board, fit scores, review queue.
- Application review: Approve / Request changes / Skip, bound to a fingerprint of the exact
  resume, cover letter and answers reviewed. Any change clears the approval.
- "Request changes" starts a background redraft (`ja revise`) with no browser tools.
- `ja demo`: a fictional pipeline for trying the dashboard and taking screenshots.
- `ja posting-guard` and `rules/untrusted-content.md`: job postings are data, never
  instructions.
- Tests for review, revise and the dashboard API; CI privacy check.
- README setup guide with screenshots; CONTRIBUTING, SECURITY, code of conduct.

### Fixed
- Daily scan on macOS: `ja init` copies `daily.sh` to `~/.jobagent/bin`, since background
  jobs can't read `~/Documents`.
- Daily scan now passes `--plugin-dir`, so `/jobagent:daily` resolves even when the plugin
  is installed for a single project.
- The `ja` launcher falls back to the installed plugin when the repo isn't readable.

## 0.1.0

First release: career record, 10 skills, `job-agent` subagent, 8 commands, honesty
validator, tracker, HTML/PDF renderer, daily headless run.
