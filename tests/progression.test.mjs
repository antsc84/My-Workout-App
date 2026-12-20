// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultExercises, defaultSettings } from '../js/program.js';
import { ladder, nextGoal, entryGoal, hitGoal, verdict, goalText, applyGoal, findStep } from '../js/progression.js';

const S = defaultSettings();
const EX = Object.fromEntries(defaultExercises().map((e) => [e.id, e]));
const last = (entry) => ({ entry, session: { date: '2027-01-01' } });
// Build an entry as the app would for a goal, then log results.
function logged(ex, goal, results, extra = {}) {
  const e = { kind: ex.kind, light: false, sets: [], ...extra };
  applyGoal(ex, e, goal);
  results.forEach((v, i) => {
    const key = { reps: 'reps', cossack: 'reps', carry: 'm', emom: 'rounds', complex: 'rounds' }[ex.kind];
    if (!e.sets[i]) e.sets[i] = {};
    e.sets[i][key] = v; e.sets[i].done = true;
  });
  return e;
}

test('first session starts at the starting bell, bottom of range', () => {
  const n = nextGoal(EX.goblet, null, S);
  assert.deepEqual(n.goal, { bell: 16, sets: 3, reps: 8 });
  assert.equal(n.reason, 'start');
  assert.deepEqual(nextGoal(EX.press, null, S).goal, { bell: 12, sets: 3, reps: 6 });
});

test('hit every set -> +1 rep; top of range -> next bell at bottom (no 14kg)', () => {
  const g = EX.goblet;
  let n = nextGoal(g, last(logged(g, { bell: 16, sets: 3, reps: 8 }, [8, 8, 8])), S);
  assert.deepEqual(n.goal, { bell: 16, sets: 3, reps: 9 }); assert.equal(n.reason, 'reps');
  n = nextGoal(g, last(logged(g, { bell: 16, sets: 3, reps: 10 }, [10, 10, 10])), S);
  assert.deepEqual(n.goal, { bell: 20, sets: 3, reps: 8 }); assert.equal(n.reason, 'bell');
  n = nextGoal(EX.press, last(logged(EX.press, { bell: 12, sets: 3, reps: 8 }, [8, 8, 8])), S);
  assert.deepEqual(n.goal, { bell: 16, sets: 3, reps: 6 }, 'press goes straight 12 -> 16kg');
});

test('miss any set -> repeat; never steps back', () => {
  const g = EX.goblet;
  const n = nextGoal(g, last(logged(g, { bell: 20, sets: 3, reps: 8 }, [8, 7, 6])), S);
  assert.deepEqual(n.goal, { bell: 20, sets: 3, reps: 8 }); assert.equal(n.reason, 'repeat');
  const unticked = logged(g, { bell: 16, sets: 3, reps: 9 }, [9, 9]);
  assert.equal(nextGoal(g, last(unticked), S).reason, 'repeat', 'an unticked set counts as a miss');
});

test('grind blocks progression even when all sets are hit', () => {
  const e = logged(EX.deadlift, { bell: 16, sets: 3, reps: 9 }, [9, 9, 9], { grind: true });
  const n = nextGoal(EX.deadlift, last(e), S);
  assert.deepEqual(n.goal, { bell: 16, sets: 3, reps: 9 }); assert.equal(n.reason, 'grind');
});

test('lighter week holds the step with half sets', () => {
  const e = logged(EX.goblet, { bell: 16, sets: 3, reps: 9 }, [9, 9, 9]);
  const n = nextGoal(EX.goblet, last(e), S, true);
  assert.deepEqual(n.goal, { bell: 16, sets: 3, reps: 9 }); assert.equal(n.reason, 'light');
  assert.equal(goalText(EX.goblet, n.goal, S, true), '16kg 2x9');
  const le = { kind: 'reps', light: true, sets: [] }; applyGoal(EX.goblet, le, n.goal);
  assert.equal(le.sets.length, 2);
});

test('top of the ladder holds', () => {
  const e = logged(EX.goblet, { bell: 20, sets: 3, reps: 10 }, [10, 10, 10]);
  assert.equal(nextGoal(EX.goblet, last(e), S).reason, 'top');
});

test('swings: 15 -> 20 reps, then next bell at 15', () => {
  assert.deepEqual(ladder(EX.swings, S).filter((x) => x.bell === 16).map((x) => x.reps), [15, 20]);
  const n = nextGoal(EX.swings, last(logged(EX.swings, { bell: 16, sets: 5, reps: 20 }, [20, 20, 20, 20, 20])), S);
  assert.deepEqual(n.goal, { bell: 20, sets: 5, reps: 15 });
});

test('EMOM: 10 -> 12 -> 15 swings a minute, then bell up', () => {
  const ex = EX.swingemom;
  let n = nextGoal(ex, last(logged(ex, { bell: 16, mins: 10, reps: 10 }, [10])), S);
  assert.deepEqual(n.goal, { bell: 16, mins: 10, reps: 12 });
  n = nextGoal(ex, last(logged(ex, { bell: 16, mins: 10, reps: 15 }, [10])), S);
  assert.deepEqual(n.goal, { bell: 20, mins: 10, reps: 10 });
  n = nextGoal(ex, last(logged(ex, { bell: 16, mins: 10, reps: 12 }, [8])), S);
  assert.equal(n.reason, 'repeat', 'only 8 of 10 minutes done');
});

test('carry: 30 -> 40 -> 50m, then bell up', () => {
  const ex = EX.carry;
  assert.deepEqual(nextGoal(ex, last(logged(ex, { bell: 16, sets: 3, m: 30 }, [30, 30, 30])), S).goal, { bell: 16, sets: 3, m: 40 });
  assert.deepEqual(nextGoal(ex, last(logged(ex, { bell: 16, sets: 3, m: 50 }, [50, 50, 50])), S).goal, { bell: 20, sets: 3, m: 30 });
});

test('complex: 4 -> 5 -> 6 rounds, then bell up and back to 4', () => {
  const ex = EX.complex;
  assert.deepEqual(nextGoal(ex, null, S).goal, { bell: 12, rounds: 4 });
  assert.deepEqual(nextGoal(ex, last(logged(ex, { bell: 12, rounds: 4 }, [4])), S).goal, { bell: 12, rounds: 5 });
  assert.deepEqual(nextGoal(ex, last(logged(ex, { bell: 12, rounds: 6 }, [6])), S).goal, { bell: 16, rounds: 4 });
});

test('cossack: needs all reps AND controlled; last level then heavier bells', () => {
  const ex = EX.cossack;
  const notCtl = logged(ex, { level: 0, sets: 2, reps: 5 }, [5, 5], { controlled: false });
  assert.equal(nextGoal(ex, last(notCtl), S).reason, 'repeat');
  assert.match(verdict(ex, notCtl, S).text, /not marked controlled/);
  const ctl = logged(ex, { level: 0, sets: 2, reps: 5 }, [5, 5], { controlled: true });
  assert.deepEqual(nextGoal(ex, last(ctl), S).goal, { level: 1, sets: 2, reps: 5 });
  const top = logged(ex, { level: 3, sets: 2, reps: 5 }, [5, 5], { controlled: true });
  assert.deepEqual(nextGoal(ex, last(top), S).goal, { level: 4, bell: 8, sets: 2, reps: 5 });
  const kb = logged(ex, { level: 4, bell: 8, sets: 2, reps: 5 }, [5, 5], { controlled: true });
  assert.deepEqual(nextGoal(ex, last(kb), S).goal, { level: 4, bell: 10, sets: 2, reps: 5 });
});

test('pull-up work: scap pulls to 10, negatives then slower tempo, bands', () => {
  assert.deepEqual(ladder(EX.scap, S).map((x) => x.reps), [5, 6, 7, 8, 9, 10]);
  const negs = ladder(EX.negs, S);
  assert.deepEqual(negs.map((x) => `${x.tempo}s:${x.reps}`), ['5s:3', '5s:4', '5s:5', '8s:3', '8s:4', '8s:5']);
  const n = nextGoal(EX.negs, last(logged(EX.negs, { tempo: 5, sets: 3, reps: 5 }, [5, 5, 5])), S);
  assert.deepEqual(n.goal, { tempo: 8, sets: 3, reps: 3 }); assert.equal(n.reason, 'tempo');
  const b = nextGoal(EX.bandpu, last(logged(EX.bandpu, { band: 0, sets: 3, reps: 5 }, [5, 5, 5])), S);
  assert.deepEqual(b.goal, { band: 1, sets: 3, reps: 3 }); assert.equal(b.reason, 'band');
  assert.equal(goalText(EX.bandpu, b.goal, S), 'Heavy band, 3x3');
});

test('dead hang: beat last best by 5 sec', () => {
  const e = { kind: 'time', sets: [{ sec: 30, done: true }, { sec: 35, done: true }, { sec: 28, done: true }] };
  assert.deepEqual(nextGoal(EX.hang, last(e), S).goal, { sets: 3, sec: 40 });
});

test('entries logged before this update still progress', () => {
  // old format: no goal, complex had a numeric target
  const oldGoblet = { kind: 'reps', bell: 16, rxSets: 3, sets: [{ reps: 10, done: true }, { reps: 10, done: true }, { reps: 10, done: true }] };
  assert.deepEqual(nextGoal(EX.goblet, last(oldGoblet), S).goal, { bell: 20, sets: 3, reps: 8 });
  const oldComplex = { kind: 'complex', bell: 12, target: 5, sets: [{ rounds: 5, done: true }] };
  assert.deepEqual(entryGoal(EX.complex, oldComplex), { bell: 12, rounds: 5 });
  assert.deepEqual(nextGoal(EX.complex, last(oldComplex), S).goal, { bell: 12, rounds: 6 });
  const oldNegs = { kind: 'reps', rxSets: 3, sets: [{ reps: 3, done: true }, { reps: 3, done: true }, { reps: 3, done: true }] };
  assert.deepEqual(nextGoal(EX.negs, last(oldNegs), S).goal, { tempo: 5, sets: 3, reps: 4 });
});

test('removed bell: falls back to the nearest lighter bell', () => {
  const s2 = { ...S, bells: [8, 10, 12, 20] };
  const lad = ladder(EX.goblet, s2);
  const i = findStep(lad, { bell: 16, sets: 3, reps: 9 });
  assert.equal(lad[i].bell, 12);
});

test('verdict text', () => {
  const ok = logged(EX.goblet, { bell: 16, sets: 3, reps: 8 }, [8, 8, 8]);
  assert.equal(verdict(EX.goblet, ok, S).text, 'All hit. Next time: 16kg 3x9.');
  const miss = logged(EX.goblet, { bell: 16, sets: 3, reps: 8 }, [8, 8, 7]);
  assert.equal(verdict(EX.goblet, miss, S).text, 'Missed: repeat 16kg 3x8 next time.');
  const partial = logged(EX.goblet, { bell: 16, sets: 3, reps: 8 }, [8, 8]);
  assert.equal(verdict(EX.goblet, partial, S), null, 'no verdict until all sets ticked');
  assert.equal(hitGoal(EX.goblet, ok, ok.goal), true);
});
