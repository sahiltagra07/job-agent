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
| `job-search` | Public ATS APIs (Greenhouse, Lever, Ashby, SmartRecruiters), company career sites and web search → filtered, de-duplicated jobs. Known sources for big companies: [`company-sources.md`](skills/job-search/company-sources.md) |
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

## Setup

**You need:** [Claude Code](https://claude.com/claude-code) (logged in), Node 18+, and
Chrome, Edge or Chromium for PDF resumes.

**1. Get the code.** On macOS, clone somewhere *outside* `~/Documents`, `~/Desktop` and
`~/Downloads` — background jobs (the daily scan) can't read those folders.

```sh
git clone https://github.com/sahiltagra07/job-agent.git ~/code/job-agent
cd ~/code/job-agent
npm test            # optional: runs the test suite, no dependencies to install
```

**2. Install the plugin.** In Claude Code, from inside the repo folder:

```
/plugin marketplace add ./
/plugin install jobagent@jobagent
```

Restart Claude Code if the `/jobagent:*` commands don't appear.

**3. Try the dashboard with fake data (optional, 10 seconds).**

```sh
npm run demo        # fictional candidate + 8 fictional jobs → http://localhost:4478
```

**4. Create your data folder and career record.**

```
/jobagent:setup
```

This creates `~/.jobagent` (your data never goes into the repo), imports your resume and
optionally your LinkedIn data export, and interviews you to fill gaps — facts first, then
what you want next. It finishes with your preferences: target roles, locations, salary
floor, dealbreakers and daily caps.

**5. Find and prepare jobs.**

```
/jobagent:find                  # search now, ranked by fit
/jobagent:prepare top 3         # research + tailored, validated resume + cover letter + form answers
```

**6. Review on the dashboard, then apply.**

```sh
~/.jobagent/bin/ja dashboard    # http://localhost:4477 — this machine only
```

```
/jobagent:apply                 # uses your dashboard decisions; asks for a final yes before each submit
```

**7. Optional: daily scan at 9am.** See [docs/scheduling.md](docs/scheduling.md) — it
searches, scores and pre-drafts while you sleep, and never applies.

## Dashboard

A local page (`ja dashboard`, bound to 127.0.0.1) showing your whole pipeline: fit scores,
what needs review, what's approved, and follow-ups.

- **Due today**: posting deadlines and follow-ups from each job's next action
  (`ja tracker update <id> --next "YYYY-MM-DD: what to do"`).
- **Review queue**: every prepared application, with its review state.
- **Pipeline**: a board (Found → Shortlisted → Ready to apply → Applied → Interviewing) or a
  list view, filtered by company, role or fit. Click any job for its details, fit reasons, red
  flags, files and history.
- Light and dark themes (follows your system until you pick one). Links like `#job=<id>` and
  `#review=<id>` open a job or its review directly.

![jobagent dashboard: due today, review queue and pipeline board with fit scores](docs/images/dashboard.png)

## Review and approval flow

Nothing is submitted without two separate yeses from you: one on the dashboard, one in chat.

```
/jobagent:prepare ──► needs review ──► Approve ─────────────► /jobagent:apply ──► final yes in chat ──► submitted
                          │                                         (Claude fills the form and stops before Submit)
                          ├──► Request changes + note ──► Claude redrafts in the background ──► revised · needs review
                          └──► Skip
```

1. **Review.** Click *Review application* to see the exact resume PDF that will be uploaded,
   the cover letter, and every form answer with where it came from. Answers jobagent can't
   source from your record are highlighted as *Needs your input*.

   ![Review screen: resume preview, form answers with sources, cover letter, and Approve / Request changes / Skip](docs/images/review.png)

2. **Decide.**
   - **Approve** records that you reviewed *these exact files* (a fingerprint of the resume,
     cover letter and answers). If any of them changes later, the approval is cleared.
   - **Request changes** takes a note ("lead with the crash-rate result") and starts a
     background redraft (`ja revise`). That run has no browser tools, so it can edit but
     never submit. When it finishes, the application is back in *needs review*.
   - **Skip** drops it from the queue.

   ![After a revision: the earlier decision no longer counts, with the note and revision status shown](docs/images/review-revised.png)

3. **Apply.** `/jobagent:apply` checks your dashboard decision first: an approval that still
   matches the files goes ahead; a stale or missing one means you review it again (on the
   dashboard or in chat). Claude fills the form in your browser, shows a summary, and waits
   for your final *yes* before clicking Submit. Then the tracker is updated.

## Commands

| Command | |
|---|---|
| `/jobagent:setup` | Create `~/.jobagent`, build your career record, set preferences |
| `/jobagent:run` | Home screen: new matches, ready to apply, follow-ups, next step |
| `/jobagent:find [overrides]` | Search now and rank by fit |
| `/jobagent:prepare <ids \| url \| top 3>` | Research + tailored, validated resume (+ cover letter, form answers) |
| `/jobagent:apply [ids]` | Apply to approved applications, with a final yes for each submit |
| `/jobagent:status [update]` | Pipeline, follow-ups, weekly review |
| `/jobagent:prep <job> [mock]` | Interview brief or mock interview |
| `/jobagent:daily` | Unattended scan (for the scheduler — see [docs/scheduling.md](docs/scheduling.md)) |

Helper CLI (`~/.jobagent/bin/ja`, zero dependencies): `dashboard`, `review`, `revise`,
`validate`, `render`, `tracker`, `posting-guard`, `demo`. Run `ja` with no arguments for the list.

## The rules

Everything follows the short files in [`rules/`](rules): [truthfulness](rules/truthfulness.md),
[approval gates](rules/approval-gates.md), [privacy](rules/privacy.md),
[platform etiquette](rules/platform-etiquette.md), [untrusted content](rules/untrusted-content.md),
[data layout](rules/data-layout.md).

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
  jobs/<id>/                 jd.md · analysis.json · company.md · resume.json/.pdf · cover-letter.md
                             answers.json · review.json (your dashboard decision) · prep.md
  tracker/applications.jsonl
  inbox/                     daily digests, weekly reviews
  bin/                       ja launcher, daily.sh (what the scheduler runs)
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [roadmap](docs/ROADMAP.md). Good first
contributions: resume themes (`templates/*.css`), job-source notes for more regions, and
validator test cases. Never put real personal data in a PR — use `fixtures/` (fictional
people only); CI runs a privacy check. Security issues: see [SECURITY.md](SECURITY.md).

## Credits

Inspired by [career-ops](https://github.com/santifer/career-ops) by santifer, an
open-source job-search agent. jobagent is a separate implementation with its own design.

MIT licensed — see [LICENSE](LICENSE).
