# Company sources

Where large companies publish their jobs, and how jobagent may read them. Checked
2026-12-10. Boards move: if a feed returns 404 or zero jobs, fall back to web search and
tell the user the entry needs updating.

Access levels (see `rules/platform-etiquette.md`):

- **feed**: a public job feed. Fetch it directly.
- **page**: no public feed, but robots.txt allows the careers pages. Read the search page and
  each posting the way a person would, paced, within `limits.pages_per_hour`.
- **search-only**: robots.txt disallows the job pages, or the site refuses automated
  requests. Find postings through web search only. Open a posting only in the user's own
  browser while they are present (assisted mode), never in an unattended run.

## Public ATS feeds

| Company | Put in preferences | Feed |
|---|---|---|
| DoorDash | `sources.greenhouse_boards`: `doordashusa` | `https://boards-api.greenhouse.io/v1/boards/doordashusa/jobs` |
| Lyft | `sources.greenhouse_boards`: `lyft` | `https://boards-api.greenhouse.io/v1/boards/lyft/jobs` |
| Airbnb | `sources.greenhouse_boards`: `airbnb` | `https://boards-api.greenhouse.io/v1/boards/airbnb/jobs` |
| Delivery Hero | `sources.smartrecruiters_companies`: `DeliveryHero` | `https://api.smartrecruiters.com/v1/companies/DeliveryHero/postings` |

## Company career sites

These go in `sources.career_sites` as `{ "company", "url", "access" }`.

| Company | access | How to read it |
|---|---|---|
| Amazon | feed | `https://www.amazon.jobs/en/search.json?base_query=<role>&loc_query=<location>&result_limit=100` (the JSON behind the amazon.jobs search page; robots.txt allows it). One query per target role × location. Each result has `title`, `location`, `posted_date`, `job_path` (posting at `https://www.amazon.jobs<job_path>`) and the qualifications text. |
| Apple | page | Search page `https://jobs.apple.com/en-in/search?search=<role>&location=<location>`; postings at `https://jobs.apple.com/en-in/details/<id>`. Use the locale and location for each target country. |
| Snap | page | `https://careers.snap.com/jobs`. Its Workday feed rate-limits automated requests: don't use it. |
| Google | search-only | robots.txt disallows `/about/careers/applications/jobs/results`. Web search: `"<role>" site:google.com/about/careers`. |
| Revolut | search-only | revolut.com refuses automated requests (403). Web search: `"<role>" site:revolut.com/careers`. |

## Adding another company

1. Check for a public ATS feed first: Greenhouse (`boards-api.greenhouse.io/v1/boards/<token>/jobs`),
   Lever (`api.lever.co/v0/postings/<company>`), Ashby (`api.ashbyhq.com/posting-api/job-board/<board>`),
   SmartRecruiters (`api.smartrecruiters.com/v1/companies/<id>/postings`). The token is usually in
   the company's careers-page links (`boards.greenhouse.io/<token>`, `jobs.lever.co/<company>`, …).
2. No feed: read the careers site's robots.txt. Job pages allowed → `page`; disallowed, or
   the site answers 403/429 → `search-only`.
3. Never use an endpoint that needs a login, a CSRF token or other credentials, and never
   retry around a block.
