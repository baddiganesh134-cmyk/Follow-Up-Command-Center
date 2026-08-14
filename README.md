# Follow-Up Command Center

A personal command center for managers who need to capture follow-ups the
moment they appear — in a meeting, on a Teams call, in the hallway — without
ever stopping to fill out a form.

Type a sentence, press Enter. Claude structures it in the background (person,
project, category, due date, status, next action, reference). The dashboard
surfaces overdue and due-today items so nothing gets missed.

```
"Follow up with Pramod tomorrow regarding the Vodafone Play issue."
"Check HARMAN ticket 3918 after the new build."
"Ask Bhavani Media for confirmation."
"Need to check payment gateway deployment."
```

## Setup

Requires Node.js 18+.

```bash
npm install
cp .env.example .env
```

Edit `.env` and paste your Anthropic API key (from console.anthropic.com):

```
ANTHROPIC_API_KEY=sk-ant-...
```

Then start the app:

```bash
npm start
```

Open `http://localhost:3000` and pin the tab in your browser — that's the
whole interface. No key configured? The app still works fully; captures are
stored as-is and flagged "⚠ check fields" so you can fix them with two clicks.

## How it's organized

- Everything lives in one local SQLite file at `data/tasks.db` — nothing
  leaves your laptop except the text of each capture, sent to the Claude API
  for structuring.
- **Daily / Monthly Mandatory** tasks reopen automatically once you mark them
  done and the day/month rolls over — no need to re-type recurring chores.
- **Blocked** is a first-class status for anything waiting on someone else's
  response, shown distinctly from a normal open task.
- Click **Edit** on any task to correct whatever the AI got wrong. Click
  **+ Note / history** to jot a quick timestamped update without losing the
  task's history.

## Everyday use

Keep the tab open (or pinned) throughout the day. Capture the moment
something comes up; the dashboard sorts overdue (red) → due today (amber) →
blocked (purple) → open → done, so a glance tells you what needs attention.

## Deploying publicly (Render)

The app has no login by default — fine on your own laptop/LAN, **not fine**
once it's reachable from the open internet. Before deploying anywhere public:

1. Set `APP_PASSWORD` (and ideally `SESSION_SECRET`, a separate random string)
   in your environment. Once `APP_PASSWORD` is set, every page and API route
   requires logging in at `/login.html` first; leaving it blank disables the
   login entirely (today's local behavior).
2. Push this project to a GitHub repo (Render deploys from a connected repo).
3. On [render.com](https://render.com), choose **New → Blueprint**, point it
   at your repo — it reads `render.yaml` in this project and creates the
   service, a 1GB persistent disk for the SQLite file, and the required env
   vars automatically (you'll be prompted to fill in `ANTHROPIC_API_KEY`,
   `APP_PASSWORD`, and `SESSION_SECRET` — these are marked `sync: false` so
   they're set once in Render's dashboard, never committed to the repo).
4. Deploy. Render gives you a URL like `https://followup-command-center.onrender.com`.

The free plan sleeps after 15 minutes idle — the first request after that
takes ~30s to wake back up. That's normal, not a bug.

Local development is unaffected by any of this: `DATA_DIR` and `APP_PASSWORD`
stay blank in your local `.env`, so `npm start` on your laptop keeps working
exactly as before.
