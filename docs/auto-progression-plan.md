# Plan: automatic progression for strength days

Status: **implemented** on this branch (v1.1.0). Decisions are recorded at the end; where they differ from the proposals above, the decisions win.

## Goal
Log the work, and the app decides the next target: more reps, a heavier bell, a lighter band, a slower tempo, or hold. No Yes/Not yet prompts; the next session is simply pre-filled with the new target, with a one-tap override.

## How it works today (for comparison)
- Pre-fill copies what you did last time.
- Suggestions exist only for rep-range bell lifts, the complex and the Cossack squat, and you must accept them.
- Fixed-rep work (swings, carries, scap pulls, negatives, EMOM) never progresses.

## The rule engine
Every strength exercise gets a **ladder**: an ordered list of targets, generated from a few settings per exercise (not hand-typed). Each session:

| Result last time (at the current step) | Next session |
|---|---|
| Hit the target on **every** set | Move **up one step** |
| Missed any set (or sets not ticked) | **Repeat** the same step |
| Lighter week (4, 8) | **Hold** the step, sets halved; a lighter-week session never moves you up or down |
| Top of the ladder reached | Hold, and show "Maxed out: needs a heavier bell" |

"Hit the target" means every prescribed set ticked done with reps (or metres, rounds, minutes) at or above the target.

## Proposed ladders (starting points from the program)

### Strength A
| Exercise | Ladder |
|---|---|
| Goblet squat (16kg) | 3x8 > 3x9 > 3x10 > **20kg** 3x8 > 3x9 > 3x10 > top |
| KB deadlift (16kg) | same pattern as goblet squat |
| 1-arm KB press (12kg) | 3x6 > 3x7 > 3x8 > **16kg** 3x6 > ... (no bridge sets, per decision 1) |
| Swings EMOM (16kg) | 10 min x 10 > x12 > x15 > **20kg** 10 min x 10 > ... |

### Strength B
| Exercise | Ladder |
|---|---|
| Dead hang | No ladder: target is "beat your best": last best + 5 sec, shown on the card |
| Scap pulls | 3x5 > 3x6 > 3x8 > 3x10 > top |
| Pull-up negatives (5 sec lowering) | 3x3 > 3x4 > 3x5 > then lowering 8 sec at 3x3 > 3x4 > 3x5 > top |
| Band-assisted pull-ups (wk 5+) | 3x3 > 3x4 > 3x5 > **lighter band** 3x3 > ... (needs a list of your bands) |
| 1-arm row (16kg) | same pattern as goblet squat |
| Swings (16kg) | 5x15 > 5x20 > **20kg** 5x15 > 5x20 > top |
| Suitcase carry (16kg) | 3x30m > 3x40m > 3x50m > **20kg** 3x30m > ... |

### Strength C
| Exercise | Ladder |
|---|---|
| KB complex (12kg) | 4 > 5 > 6 rounds > **16kg** 4 rounds > ... (your existing rule; it runs once a week, so it is "a round a week") |
| Cossack squat | level 1 > 2 > 3 > 4 > 5 (light KB 8kg) > 10kg > 12kg > top. Moving up also requires the "All reps controlled" toggle |


## What changes in the app
1. **Card header shows today's target and why**, e.g. "Today: 20kg 3x8, bell up" or "Today: 3x9, +1 rep" or "Repeat 3x9 (missed last time)".
2. **Live verdict** under the sets once you tick them: "All hit: next time 3x10" or "Missed: repeat next time".
3. **Override**: "Use a different target" opens the step list so you can pick any step (e.g. if a bell is in use, or you feel off). The engine continues from whatever you actually did.
4. **History** shows target vs. actual for each exercise.
5. **Settings > Exercises**: per-exercise progression settings (rep step, bridge sets, metres step, band list, on/off).
6. Suggestion banners (Yes / Not yet) are removed for strength exercises.

## Technical approach
- New `js/progression.js`: a pure function `nextTarget(exercise, history)` that returns `{target, reason}`. No UI code, so it can be unit-tested.
- Each logged entry stores the **target it was given** (`entry.target`) alongside what you did. Old entries without a target get one inferred from what was logged, so your existing history keeps working.
- Targets are still worked out from history (as now), so editing an old session in History updates later targets automatically.
- Automated tests (Node, no new dependencies) for each ladder: progress, repeat, three misses, light week, top of ladder, removed bell, edited history.
- Bump `VERSION` in `sw.js` so phones pick up the update.
- CSV export/import unchanged apart from the new `target` fields (carried in the JSON data column).

## Decisions (20 Dec 2026)
1. Press: keep it simple; same pattern as the other lifts (12kg 3x8 goes straight to 16kg 3x6).
2. Pull-up work: ladders added. Bands are listed in Settings > Pull-up bands, most assistance first.
3. Swings and EMOM: progress reps, then bell.
4. "That was a grind" toggle: added; it blocks progression.
5. No automatic step back. A miss always means repeat.

## Upgrade safety
- Saved data is untouched by an update; old entries get a target inferred from what was logged.
- `sw.js` VERSION bumped to v1.1.0, and the update now downloads files fresh (`cache: 'reload'`), so a phone cannot cache stale copies.
- Tested: logged sessions and a retest on v1.0.0, swapped the same address to v1.1.0, and all data was kept with correct next targets.
