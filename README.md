# Workout Tracker

A home-gym workout tracker for a 12-week kettlebell + conditioning program. Offline PWA, no backend, no dependencies, no build step.

## Install on iPhone
1. Open the GitHub Pages URL in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it once while online so it caches itself. After that it works offline.

## Hosting (GitHub Pages)
Repo **Settings > Pages > Build and deployment**: Source "Deploy from a branch", branch `main`, folder `/ (root)`.

## Updating the app
When you change any file, bump `VERSION` in `sw.js`, or phones keep serving the old cached copy. Bump `VERSION` in `js/app.js` to match. The app checks on every open and shows an "Update ready" pop-up; Update now reloads into the new version. It waits for the interval timer and the retest form.

## Data
- Stored in IndexedDB on the phone only. Deleting the home-screen app deletes the data.
- **Settings > Export** produces one CSV. Each row has a `record` type (`settings`, `exercise`, `session`, `set`, `retest`).
  - `set` rows are readable per-set logs for spreadsheets.
  - Import restores from the JSON `data` column and **ignores `set` rows**, so edits made to set rows in a spreadsheet are not imported.
- Import replaces all data on the phone.

## Files
| File | Purpose |
|---|---|
| `js/program.js` | Built-in program, week/day logic, lighter-week halving |
| `js/progress.js` | Session entries, last-time lookups, summaries |
| `js/week.js` | Weekly overview: day slots, statuses, moves and skips |
| `js/theme.js` | Light/dark theme, applied before the page draws |
| `js/progression.js` | Automatic progression ladders (pure functions, unit-tested) |
| `js/timer.js` | Interval / EMOM timer, sounds, wake lock |
| `js/db.js` | IndexedDB |
| `js/csv.js` | CSV export/import |
| `js/chart.js` | Retest line charts |
| `js/app.js` | Screens and interactions |

## Tests
`node --test tests/*.test.mjs` (Node 18+, no dependencies).

## Week screen
The app opens to the current week: each day's session and its status. Tap the card marked Today to log today's session; finishing returns to the week. A missed session can be done today, moved to a later day (Saturday is the make-up day) or skipped. A done session opens the same read-only screen from the week and from History; Edit log changes it.

Start session runs a session clock and Finish session saves the minutes. The start time is stored, so the clock keeps counting with the phone locked or the app closed. Starting is optional; the time can be typed in or corrected under Edit log. Over 6 hours counts as left running and is not saved.

## Light and dark mode
Settings > Appearance: Match phone (default), Light or Dark. All colours are variables at the top of `css/app.css`; `js/theme.js` picks the set. The interval timer keeps its own colours in both. The strip behind the iPhone status bar stays dark because the installed app always shows white clock and battery text.

## Automatic progression (strength days)
Each strength exercise has a ladder (reps, then bell, band, tempo or level). Hit every prescribed set and it moves up a step next session; miss any set, or mark it "That was a grind", and it repeats. Lighter weeks hold the step with half the sets. It never steps back automatically. See `docs/auto-progression-plan.md`.

## iOS limitations
- With the screen locked or the app in the background, iOS suspends the page: no beeps and no ticking. The timer uses timestamps, so it shows the correct state when you return. The app keeps the screen awake while a timer runs.
- Web vibration is not supported on iPhone, so cues there are sound only.
