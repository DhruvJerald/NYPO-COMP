# NYPO-COMP

# Meridian

*The point where preparation meets the exam.*

---

## What it is

Meridian is a board-exam preparation tracker that tells you what to study today — not just when your exams are. It computes a live Readiness Score per subject, surfaces the most at-risk subject first, and counts down every important date in one calm dashboard.

Built for CBSE Class 10 and 12 students. Works in any browser, on any device.

---

## Features

- One-click CBSE Class 10 preset (real 2027 board dates)
- Live countdown to every exam, practical, pre-board, admit card, and result day
- Per-subject chapter tracker with drag-and-drop reordering
- Readiness Score (0–100) weighted by progress and days remaining
- Today view that surfaces the most at-risk subject automatically
- Pomodoro focus timer, linked to individual subjects
- Chronological timeline grouped by month
- Data persists via Supabase — survives refresh and device changes

---

## Local setup

1. Clone or download the project folder.
2. Create a file called `config.js` in the root with:

```js
var SUPABASE_URL = "https://your-project.supabase.co";
var SUPABASE_ANON_KEY = "your-anon-key";
```

3. Open `index.html` with a local static server (VS Code Live Server, or run `npx serve .` in the terminal).
4. Do not open `index.html` directly as a file:// URL — Supabase auth requires HTTP.

---

## Supabase setup (click-by-click)

1. Go to supabase.com and create a free project.
2. In the left sidebar open the SQL Editor.
3. Paste the contents of `schema.sql` and click Run.
4. In Project Settings → API, copy the Project URL and the anon/public key.
5. Paste both into `config.js` as shown above.
6. In Authentication → Providers, confirm Anonymous sign-in is enabled.

---

## Environment variables (Edge Function only)

The optional AI suggestion line uses a Supabase Edge Function. If you are not using it, the app works fully without it.

If you deploy the Edge Function, set these in Supabase → Edge Functions → Secrets:

```
SUPABASE_SERVICE_ROLE_KEY   your service role key (never put this in app.js)
AI_API_KEY                  your Groq or Gemini free-tier key
```

---

## Simulated and demo features

| Feature | Status |
|---|---|
| CBSE 2027 preset dates | Hardcoded in app.js — not fetched from CBSE website |
| AI suggestion caption on Today tab | Falls back to rule-based text if API key is missing — this is intentional |
| Pomodoro timer | Runs in memory only, resets on refresh — no persistence needed |
| Anonymous auth | Each browser session gets its own account automatically — no email or password required |

---

## What was cut from MVP

- Notifications and push reminders
- Google Calendar / .ics export
- Exam clash smart warnings
- Full AI-assisted chapter replanning

These are scoped for a future version. No buttons for them exist in the current UI.

---

## Stack

- Vanilla HTML, CSS, JavaScript — no build step, no framework
- Supabase (Postgres + anonymous auth + Row Level Security)
- Chart.js for the readiness bar chart
- Native HTML5 drag-and-drop for chapter reordering

---

*Meridian — built in 60 minutes for a live coding competition.*
