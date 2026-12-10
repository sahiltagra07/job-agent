# jobagent

**A local, honest job-search agent built from skills.** It learns your real experience
once, finds and scores jobs, tailors your resume for each one without inventing anything,
and helps you apply — with you approving every submit.

- **Honest by construction.** Every resume bullet cites an entry in your career record. A
  deterministic validator rejects invented skills, inflated numbers, changed titles and
  achievements moved to the wrong employer — before anything is rendered or sent.
- **You stay in control.** The agent prepares; you approve each application and message.
  Unattended runs can search and draft, never submit.
- **Local and private.** Your data lives in `~/.jobagent` on your machine. No server, no
  account, nothing to host.
- **Runs on your Claude plan.** Built as a Claude Code plugin (skills + agent + commands).
  The heavy lifting outside judgement — filtering, dedupe, tracking, validation, rendering —
  is plain code with zero dependencies.

## How it works

```
 persona ──► career record (source of truth)
                 │
 job-search ──► jd-analyzer ──► company-research ──► resume-tailor ──► validate ──► apply*
 (job-alert, daily)   fit score        brief            cited bullets      ja validate   you approve
                 │
       application-tracker ◄── outreach-writer* · interview-prep
                                                     * = needs your explicit yes to send
```

| Skill | What it does |
|---|---|
| `persona` | Imports your resume + LinkedIn data export, interviews you from facts to motivations, writes the career record |
| `job-search` | Public ATS APIs (Greenhouse, Lever, Ashby), job sites and web search → filtered, de-duplicated jobs |
| `jd-analyzer` | Requirements vs your record → fit score, gaps, red flags, recommendation |
| `resume-tailor` | Reorders, rewords and selects — never adds — then validates and renders PDF |
| `outreach-writer` | Cover letters, recruiter notes, referral asks, follow-ups, thank-yous |
| `linkedin-assist` | Works in *your* logged-in LinkedIn tab at human pace; pauses before every submit |
| `job-alert` | Unattended daily scan → digest in your inbox, top matches pre-tailored |
| `application-tracker` | Pipeline, follow-ups, weekly review of what's working |
| `company-research` | Sourced brief: product, stage, news, layoffs, stack, legitimacy |
| `interview-prep` | Likely questions mapped to your stories, gap plan, mock interviews |

The **`job-agent`** subagent runs the batch pipeline work. It has no browser or messaging
tools, so it structurally cannot submit or send — that happens in your conversation.

## Quick start

Requirements: [Claude Code](https://claude.com/claude-code), Node 18+, Chrome/Edge/Chromium
(for PDF rendering).

```sh
git clone https://github.com/<you>/jobagent && cd jobagent
npm test                       # optional: 21 checks, no dependencies
```

Install as a plugin in Claude Code (from inside the repo, or point a marketplace at it):

```
/plugin marketplace add ./
/plugin install jobagent
```

Then:

| Command | |
|---|---|
| `/jobagent:setup` | Create `~/.jobagent`, build your career record, set preferences |
| `/jobagent:run` | Home screen: new matches, ready to apply, follow-ups, next step |
| `/jobagent:find [overrides]` | Search now and rank by fit |
| `/jobagent:prepare <ids \| url \| top 3>` | Research + tailored, validated resume (+ cover letter) |
| `/jobagent:apply [ids]` | Apply, approving each submit |
| `/jobagent:status [update]` | Pipeline, follow-ups, weekly review |
| `/jobagent:prep <job> [mock]` | Interview brief or mock interview |
| `/jobagent:daily` | Unattended scan (for the scheduler — see [docs/scheduling.md](docs/scheduling.md)) |

## The rules

Everything follows the short files in [`rules/`](rules): [truthfulness](rules/truthfulness.md),
[approval gates](rules/approval-gates.md), [privacy](rules/privacy.md),
[platform etiquette](rules/platform-etiquette.md), [data layout](rules/data-layout.md).

## A note on LinkedIn and other platforms

Many platforms prohibit automated access in their terms. jobagent prefers official public
APIs, and on logged-in sites works only as an assistant in your own browser session: human
pacing, daily caps, stop on CAPTCHAs, and your approval for every submit and message. You
are responsible for how you use it on third-party sites.

## Data

```
~/.jobagent/
  profile/record.json        your career record (schema/career-record.schema.json — JSON Resume field names)
  preferences.json           targets, filters, limits, autonomy
  jobs/<id>/                 jd.md · analysis.json · company.md · resume.json/.pdf · cover-letter.md · prep.md
  tracker/applications.jsonl
  inbox/                     daily digests, weekly reviews
```

## Contributing

See [docs/ROADMAP.md](docs/ROADMAP.md). Good first contributions: resume themes
(`templates/*.css`), job-source notes for more regions, and validator test cases. Never put
real personal data in a PR — use `fixtures/` (fictional people only).

MIT licensed.
