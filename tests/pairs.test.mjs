// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultExercises, defaultSettings } from '../js/program.js';
import { ladder, nextGoal, findStep, goalText, applyGoal, loadsFor, loadText, exName, verdict } from '../js/progression.js';
import { newEntry, summary } from '../js/progress.js';

const EX = Object.fromEntries(defaultExercises().map((e) => [e.id, e]));
const S = (bells, pairs) => ({ ...defaultSettings(), bells, pairs });
const BELLS = [8, 10, 12, 16, 20];
const on = (ex) => ({ ...ex, prog: { ...ex.prog, pairs: true } });
const loads = (ex, st) => loadsFor(ex, st).map(loadText).join(', ');
const done = (ex, goal) => { const e = { name: ex.name, kind: ex.kind, sets: [] }; applyGoal(ex, e, goal); e.sets.forEach((s) => { s.done = true; }); return e; };
const last = (entry) => ({ entry, session: { date: '2027-01-01' } });

test('no pairs owned: every ladder is the same as before', () => {
  for (const ex of Object.values(EX)) {
    assert.deepEqual(ladder(ex, S(BELLS, [])), ladder({ ...ex, prog: { ...ex.prog, pairs: false } }, S(BELLS, [12, 16])), ex.id);
    assert.ok(!ladder(ex, S(BELLS, [])).some((s) => s.pair));
  }
});

test('squat and deadlift order pairs by total weight, and skip a total you own as one bell', () => {
  assert.equal(loads(EX.goblet, S(BELLS, [12])), '8kg, 10kg, 12kg, 16kg, 20kg, 2 x 12kg');
  assert.equal(loads(EX.deadlift, S([...BELLS, 24], [16])), '8kg, 10kg, 12kg, 16kg, 20kg, 24kg, 2 x 16kg');
  assert.equal(loads(EX.goblet, S([...BELLS, 24], [12, 8])), '8kg, 10kg, 12kg, 16kg, 20kg, 24kg');
  assert.equal(loads(EX.goblet, S([...BELLS, 36], [16])), '8kg, 10kg, 12kg, 16kg, 20kg, 2 x 16kg, 36kg');
});

test('press and complex: off by default; when on, a pair follows the same single bell', () => {
  assert.ok(!loads(EX.press, S(BELLS, [12])).includes('2 x'));
  assert.equal(loads(on(EX.press), S(BELLS, [12])), '8kg, 10kg, 12kg, 2 x 12kg, 16kg, 20kg');
  assert.equal(loads(on(EX.complex), S(BELLS, [12])), '8kg, 10kg, 12kg, 2 x 12kg, 16kg, 20kg');
});

test('row, carry, swings, EMOM and Cossack never use pairs', () => {
  for (const id of ['row', 'carry', 'swings', 'swingemom', 'cossack']) assert.ok(!ladder(EX[id], S(BELLS, [12, 16, 20])).some((s) => s.pair), id);
});

test('finishing 20kg moves on to the pair, with its own name and no "per side"', () => {
  const st = S(BELLS, [12]);
  const n = nextGoal(EX.goblet, last(done(EX.goblet, { bell: 20, sets: 3, reps: 10 })), st);
  assert.deepEqual(n.goal, { bell: 12, pair: true, sets: 3, reps: 8 }); assert.equal(n.reason, 'pair');
  const e = newEntry(EX.goblet, 9, st, null, last(done(EX.goblet, { bell: 20, sets: 3, reps: 10 })));
  assert.equal(e.name, 'Double front squat'); assert.equal(e.pair, true); assert.equal(e.bell, 12);
  assert.equal(goalText(EX.goblet, e.goal, st), '2 x 12kg 3x8');
  assert.equal(goalText(on(EX.press), { bell: 12, pair: true, sets: 3, reps: 6 }, st), '2 x 12kg 3x6');
  assert.match(verdict(EX.goblet, done(EX.goblet, { bell: 20, sets: 3, reps: 10 }), st).text, /Next time: Double front squat, 2 x 12kg 3x8/);
});

test('a pair of 12s is not confused with a single 12, and progresses in turn', () => {
  const st = S(BELLS, [12, 16]); const lad = ladder(EX.goblet, st);
  assert.notEqual(findStep(lad, { bell: 12, reps: 8 }, EX.goblet), findStep(lad, { bell: 12, pair: true, reps: 8 }, EX.goblet));
  const n = (goal) => nextGoal(EX.goblet, last(done(EX.goblet, goal)), st).goal;
  assert.deepEqual(n({ bell: 12, pair: true, sets: 3, reps: 8 }), { bell: 12, pair: true, sets: 3, reps: 9 });
  assert.deepEqual(n({ bell: 12, pair: true, sets: 3, reps: 10 }), { bell: 16, pair: true, sets: 3, reps: 8 });
  assert.equal(summary(done(EX.goblet, { bell: 12, pair: true, sets: 3, reps: 8 }), EX.goblet), '2 x 12kg 8/8/8');
});

test('changing what you own never loses your place without need', () => {
  const at = (ex, goal, st) => ladder(ex, st)[findStep(ladder(ex, st), goal, ex)];
  const pair = { bell: 12, pair: true, sets: 3, reps: 9 };
  assert.deepEqual(at(EX.goblet, pair, S([...BELLS, 24], [12])), { bell: 24, sets: 3, reps: 9 }, 'bought a 24kg: same total, same reps');
  assert.deepEqual(at(EX.goblet, pair, S([...BELLS, 28], [12])), pair, 'bought a heavier bell: stay');
  assert.deepEqual(at(EX.goblet, pair, S(BELLS, [])), { bell: 20, sets: 3, reps: 8 }, 'pair gone: heaviest that is lighter');
  assert.deepEqual(at(on(EX.press), { bell: 12, pair: true, sets: 3, reps: 6 }, S(BELLS, [])), { bell: 12, sets: 3, reps: 8 }, 'press: top of the single bell');
});

test('with automatic progression off, the pair is still remembered', () => {
  const ex = { ...EX.goblet, prog: { on: false, pairs: true } }; const st = S(BELLS, [12]);
  const L = last({ name: 'x', kind: 'reps', bell: 12, pair: true, sets: [{ reps: 9, done: true }] });
  const e = newEntry(ex, 9, st, L, L);
  assert.equal(e.pair, true); assert.equal(e.name, exName(ex, e)); assert.equal(e.sets[0].reps, 9);
  assert.equal(newEntry(ex, 9, S(BELLS, []), L, L).pair, undefined, 'not once you no longer own two');
});
