---
name: interview-prep
description: Prepare the user for a specific interview — likely questions for the role and company, answers built from their own STAR stories and record, technical topics to brush up on gaps, questions to ask the interviewer, and an optional mock interview with feedback. Use when the user has an interview scheduled, asks to practise, or wants a prep brief.
---

# Interview prep

Output: `$JOBAGENT_HOME/jobs/<id>/prep.md`. Answers come from the user's real
experience (`record.stories`, highlights) — never coach them to claim something they
haven't done.

## Inputs

- `jd.md`, `analysis.json`, `company.md` (run `company-research` if missing), the resume
  sent (`resume.json`) — the interviewer will ask about what's on it.
- Interview details from the user: stage (recruiter screen, technical, system design, live
  coding, hiring manager, culture), interviewer names/roles if known, format, duration.

## Build the brief

1. **30-second and 2-minute "tell me about yourself"** — built from the resume they sent,
   aimed at this role's angle.
2. **Likely questions (10–15)** by stage:
   - from the JD's must-haves ("How have you handled performance issues in React Native?")
   - from the resume's bullets (every bullet is fair game — "walk me through the 14-screen
     migration")
   - behavioural themes (conflict, failure, leadership, ambiguity)
   - company-specific (from `company.md` news/product)
   For each: which story or highlight answers it (by id), 3–4 talking points, a likely
   follow-up.
3. **Gaps plan**: for each must-have `gap`/`caveat` in the analysis — an honest framing
   ("I haven't, here's the closest thing I've done and how I'd ramp up") and 2–3 topics to
   revise before the interview, with good free resources.
4. **Technical refresh** for the stage (e.g. mobile system design: offline sync, caching,
   pagination, push, app startup, release strategy) — a checklist, not a textbook.
5. **Questions to ask them** (5): specific to team, product and what `company.md` raised.
6. **Logistics**: time (user's timezone), link/location, who, what to have open.

## Mock interview (on request)

Play the interviewer for the chosen stage. Ask one question at a time, wait for the
answer, follow up like a real interviewer. After 4–6 questions give feedback per answer:
structure (STAR), specificity (numbers from the record), length, and one concrete
improvement. Don't invent achievements to "improve" their answer — suggest which real
story would land better.

## After the interview

Offer: a thank-you note (`outreach-writer`), tracker update
(`ja tracker update <id> --status interview --note "<stage> done, <date>"`), and adding any
new story they told well to the record (via `persona`, with their OK).
