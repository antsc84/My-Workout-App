# Pairs of kettlebells (parked on `double-bells`)

Built and tested on 23 December 2026. Not merged: to be revisited before buying a second bell.

## How it works
- Settings > Kettlebells: tap any weight you own two of (`settings.pairs`).
- **Goblet squat, deadlift (on by default):** a pair counts as its total weight, in order with the single bells. A pair is skipped if one bell already weighs the same (2 x 12kg when there is a 24kg).
- **Press, complex (off by default):** a pair is no heavier per arm, so it comes right after the same single bell. Switch it on in the exercise editor.
- Rows, carries, swings, EMOM and Cossack stay single.
- With two bells the exercise shows its own name and note (`pairName`, `pairNote`, both editable).
- Settings warns when a pair is more than 35% heavier than the step before it (20kg to 2 x 16kg).
- With no pairs marked, every ladder is the same as before.

## Buying advice given
Single 24kg first (it helps seven exercises), then a second 16kg. A second 12kg only suits double presses or complexes.

## When merging
1. Rebase onto the latest `main` and rerun `node --test tests/*.test.mjs`.
2. Bump `VERSION` in `sw.js` and `js/app.js` (left at 1.4.2 here on purpose).
3. Decide whether a large jump should start at fewer reps. Today it starts at the bottom of the normal range.
