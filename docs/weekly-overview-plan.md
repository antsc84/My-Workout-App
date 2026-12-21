# Plan: weekly overview as the home screen

Status: **draft, awaiting decisions** (see the end). Nothing is implemented yet.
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

## Open decisions
1. **Missed sessions:** if you do Wednesday's session on Thursday, does Thursday's scheduled session still show as today's (so you'd do two), or does the week shift by a day?
2. **Counting:** 5 sessions a week, with Saturday optional and not counted. Correct?
3. **Upcoming days:** show a preview of targets (as in the mockup), or just the session name?
4. **"Progress this week" card:** keep it, or leave the week screen to the day list only?
