# Changelog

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
