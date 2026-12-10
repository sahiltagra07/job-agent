# Rule: platform etiquette

Third-party sites (LinkedIn, Naukri, job boards, ATS portals) have terms of service, and
many prohibit automated access. jobagent works as an **assistant inside the user's own
browser session**, not a bot farm.

## Source preference (best first)

1. Official public APIs and feeds — Greenhouse, Lever, Ashby job-board APIs, company RSS,
   Adzuna API.
2. Company career pages, read like a person would — only where the site's robots.txt allows
   those pages. Where it doesn't, or the site answers 403 or 429, use web search results
   instead and open postings only in the user's own browser while they are present. Never
   use endpoints that need a login, CSRF token or other credentials, and never retry
   around a block.
3. General web search results.
4. Logged-in platforms (LinkedIn etc.) — **assisted mode only**, see below.

## Assisted mode (logged-in platforms)

- Only in the user's own browser, with the user's own session. No credential storage, no
  headless "farms", no multiple accounts.
- Human pacing: wait a few seconds between page actions; no parallel tabs hammering a site.
- Caps from `preferences.json` → `limits` (defaults: 15 applications/day, 10 messages/day,
  60 job pages viewed/hour). Stop when a cap is reached and tell the user.
- Every submit/send passes the approval gate.
- **Stop immediately** on a CAPTCHA, "unusual activity" warning, rate-limit page, or
  security check. Tell the user; don't try to bypass it.
- Don't scrape profiles in bulk or export connection lists.

## Honesty to the site

Don't misrepresent who is acting where a site asks (e.g. "are you a robot"). The user
completes those checks themselves.
