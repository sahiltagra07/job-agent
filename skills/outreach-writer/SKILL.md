---
name: outreach-writer
description: Draft cover letters, recruiter and hiring-manager messages, referral requests, follow-ups and thank-you notes that use only facts from the user's career record and are sent only after the user approves. Use when the user asks for a cover letter, a LinkedIn note or InMail, a referral ask, a follow-up after applying, or a post-interview thank-you.
---

# Outreach writer

Same truth rules as the resume (`rules/truthfulness.md`) and every send passes the
approval gate (`rules/approval-gates.md`). This skill **drafts**; sending is done by the
user or by `linkedin-assist` / email tools after an explicit yes.

## Inputs

- The job folder (`jd.md`, `analysis.json`, `company.md` if present).
- `profile/record.json` — highlights and `stories` for substance, `values` for "why this
  company/role" (sincerely, in the user's terms).
- Recipient details the user gives, or public info (name, title) — nothing more.

## Formats

| Type | Length | Shape |
|---|---|---|
| Cover letter | 200–300 words | Hook tied to the company's work → 2 proof points with numbers from the record → honest note on one gap if `apply-with-note` → close |
| LinkedIn connection note | ≤ 300 characters | Who you are, why them, one specific line, no ask for a job in the first line |
| Recruiter / hiring-manager message | 80–150 words | Role you applied for, best-fit proof point, light ask (a quick chat) |
| Referral ask | 80–120 words | How you know them (or the shared link), the role, why you fit, make it easy to say no, offer to send a blurb |
| Follow-up (7–10 days after applying) | 50–90 words | Polite, one new piece of value, no guilt |
| Thank-you after interview | 80–120 words | Specific thing discussed, one reinforcement, next step |

## Rules of the craft

- Specific beats flattering: reference something real about the company from the JD or
  `company.md` — never invent news or "I've long admired".
- Every claim about the user maps to a record id; keep a hidden list of sources and show it
  if the user asks.
- Don't apologise for gaps; address them only when they're must-haves, briefly and
  honestly (e.g. "I haven't shipped Kotlin in production; I've been building working
  knowledge and have shipped native iOS modules").
- Match the user's tone (look at `persona-notes.md`); plain words, no buzzword soup.
- Never mention salary unless the user asks.

## Output

- Save to `jobs/<id>/cover-letter.md` or `jobs/<id>/messages/<yyyy-mm-dd>-<type>.md`
  with a header: recipient, channel, status `draft`.
- Show the draft and ask: send / edit / skip. On "send", hand to the channel (the user
  pastes it, `linkedin-assist` sends it, or an email connector creates the draft) and
  record `ja tracker update <id> --note "sent <type> to <recipient>"`.
- Respect `limits.messages_per_day`.
