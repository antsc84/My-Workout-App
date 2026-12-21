# Plan: weekly overview as the home screen

Status: **implemented** on this branch (v1.2.0). Decisions are recorded at the end; where they differ from the plan above, the decisions win.
Mockup: `docs/mockups/weekly-overview.png` (source: `weekly-overview.html`).

## Goal
Open the app to the whole week and where you stand, start today's session from there, and return to the week when you finish.

## Screens and flow
1. **Week (new home screen, replaces "Today" in the tab bar)**
   - Header: "Week 3 of 12", date range (Mon to Sun), lighter-week badge when it applies, and arrows to look at previous or next weeks.
   - Progress bar: "2 of 5 sessions done". Saturday's long session is optional, so it doesn't count toward the 5 (it shows as a bonus when done).
   - One row per day (Mon to Sun), each with the scheduled session and a status:

     | Status | When | Second line |
     |---|---|---|
     | Done | a session for that day has any logged work | short summary, e.g. "3 moved up, 1 repeat" or "Air bike, 10/10 rounds" |
     | Today | today's date | key targets; big **Start** (or **Continue** if partly logged) |
     | Missed | past day, nothing logged | "Not logged: tap to do it today" |
     | Upcoming | future day | today's targets for that session (e.g. "Complex 12kg 5 rounds") |
     | Optional | Saturday long session | "30+ min" |
     | Rest | rest day | |

   - "Progress this week" card: one chip per strength exercise moved up (green) or repeated (amber).
   - Retest and backup reminders move here from the Today screen.
2. **Session screen** (today's logging screen as it is now), with a "< Week 3" back link at the top. Opened by tapping a day:
   - today: logs today's session;
   - missed day: logs it **today** (dated today, counted for this week);
   - past done day: opens it for viewing/editing, as History does now;
   - upcoming day: read-only preview of targets, with "Do it today instead".
3. **Finish session** saves, shows "Session saved", and returns to the Week screen with the day turned green.

## Technical approach
- New `viewWeek()` in `js/app.js`; routes `#week`, `#week/<n>` and `#day/<date>`.
- Status per day is worked out from saved sessions and the schedule; no new stored data, so nothing to migrate.
- "Do a different session today" stays at the bottom of the session screen.
- Fix while here: the interval card shows its description twice (header and body).
- Bump `VERSION` in `sw.js` and `js/app.js` (v1.2.0).
- Tests: Node unit tests for the week-status logic (done, missed, today, optional, rest, a session moved to another day); Playwright checks of the flow in iPhone emulation, including upgrading from v1.1.0 with existing data.

## Decisions (21 Dec 2026)
1. Missed sessions do not shift the week. A missed (or upcoming) session can be done today, moved to a later day this week (Saturday, the optional day, is highlighted as the make-up day), or skipped. Skipped stays marked as skipped. Moves and skips can be undone.
2. 5 required sessions a week; Saturday's long session is optional and not counted.
3. The week view shows day, session name and status only: no targets.
4. No "Progress this week" card (read as "leave it out"; easy to add back).

## As built
- Week rows: Done, In progress, Today, Missed, Upcoming, Skipped, Optional, Not done (past optional), Rest. Moved sessions show on their new day with "Moved from Wed".
- Tap any day's card to open it. Today opens the logging screen (nothing is saved until you log something). Every other day opens the same detail screen: one card per exercise with its target, the reason for it, and its details (complex steps, warm-up and mobility items, interval and EMOM structure, cardio options, Cossack levels, notes). A done day adds what you did and the progression verdict, with an Edit log button. A missed or upcoming day adds what you did last time, with Start now / Do it today, Move to and Skip (or Undo skip) for the current week. On a missed day, Do it today and Move to sit above the exercises; Skip stays at the bottom. The logging screen shows the same exercise details.
- Moves and skips are stored in settings (`settings.plan`), so they are included in CSV backups.
- Sessions now record the day they were scheduled for (`session.slot`). Older sessions are matched to their day automatically.
- The app now checks for a new version each time it opens or comes back to the foreground.
- Fixed: interval card showed its description twice.
- Tests: `tests/week.test.mjs` (8 cases). Playwright: upgraded from v1.1.0 with existing data, then move, do-it-today, finish-returns-to-week, skip/undo, week navigation.
