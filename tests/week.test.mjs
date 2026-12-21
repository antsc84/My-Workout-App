// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings } from '../js/program.js';
import { buildWeek, moveTargets } from '../js/week.js';

const MON = '2027-01-04';
const S = (plan) => ({ ...defaultSettings(), startDate: '2026-12-21', plan });
let n = 0;
const sess = (date, day, extra = {}) => ({ id: `s${++n}`, date, day, createdAt: n, entries: { x: { kind: 'reps', sets: [{ reps: 8, done: true }] } }, ...extra });
const status = (w) => Object.fromEntries(w.slots.map((x) => [`${x.effDate}:${x.day}`, x.status]));

test('mid-week: done, missed, today, upcoming, optional, rest', () => {
  const w = buildWeek(MON, '2027-01-07', S(), [sess('2027-01-04', 'A'), sess('2027-01-05', 'INT')]);
  assert.deepEqual(w.slots.map((x) => x.status), ['done', 'done', 'missed', 'today', 'upcoming', 'optional', 'rest']);
  assert.equal(w.required, 5); assert.equal(w.done, 2);
});

test('missed day done later via "Do it today" (moved to today, linked by slot)', () => {
  const settings = S({ moves: { '2027-01-06': '2027-01-07' }, skips: {} });
  const w = buildWeek(MON, '2027-01-07', settings, [sess('2027-01-07', 'B', { slot: '2027-01-06', completedAt: 1 })]);
  const b = w.slots.find((x) => x.day === 'B');
  assert.equal(b.status, 'done'); assert.equal(b.effDate, '2027-01-07'); assert.equal(b.from, '2027-01-06');
  assert.equal(w.slots.find((x) => x.day === 'EASY').status, 'today', "Thursday's own session is still due");
});

test('moved to Saturday make-up day shows on Saturday alongside the long session', () => {
  const w = buildWeek(MON, '2027-01-07', S({ moves: { '2027-01-06': '2027-01-09' } }), []);
  const sat = w.slots.filter((x) => x.effDate === '2027-01-09');
  assert.deepEqual(sat.map((x) => `${x.day}:${x.status}`), ['B:upcoming', 'LONG:optional']);
});

test('skipped stays skipped and is not counted as done', () => {
  const w = buildWeek(MON, '2027-01-10', S({ skips: { '2027-01-06': true } }), [sess('2027-01-04', 'A')]);
  assert.equal(w.slots.find((x) => x.day === 'B').status, 'skipped');
  assert.equal(w.done, 1); assert.equal(w.skipped, 1);
});

test('old sessions without a slot still fill the right day', () => {
  // Strength B logged on Thursday via "different session today", no slot field
  const w = buildWeek(MON, '2027-01-08', S(), [sess('2027-01-07', 'B', { completedAt: 1 })]);
  assert.equal(w.slots.find((x) => x.day === 'B').status, 'done');
  assert.equal(w.slots.find((x) => x.day === 'EASY').status, 'missed');
});

test('partly logged today is in progress; long session not done in the past is not "missed"', () => {
  const w = buildWeek(MON, '2027-01-10', S(), [sess('2027-01-10', 'A', { slot: '2027-01-10' })]);
  assert.equal(w.slots.find((x) => x.day === 'LONG').status, 'notdone');
  const w2 = buildWeek(MON, '2027-01-04', S(), [sess('2027-01-04', 'A', { slot: '2027-01-04' })]);
  assert.equal(w2.slots[0].status, 'progress');
});

test('an extra session of a day already done shows as its own row', () => {
  const w = buildWeek(MON, '2027-01-08', S(), [sess('2027-01-04', 'A'), sess('2027-01-08', 'A', { completedAt: 1 })]);
  assert.equal(w.slots.filter((x) => x.kind === 'extra').length, 1);
  assert.equal(w.done, 1, 'extras do not inflate the count');
});

test('move targets: later days this week, not today or current day', () => {
  const w = buildWeek(MON, '2027-01-07', S(), []);
  const wed = w.slots.find((x) => x.day === 'B');
  assert.deepEqual(moveTargets(wed, MON, '2027-01-07'), ['2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']);
});
