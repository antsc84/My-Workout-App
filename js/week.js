// Weekly overview: which session belongs to which day, and its status.
// A "slot" is one scheduled day. Its id is the date it was scheduled for.
// settings.plan = { moves: {slotDate: newDate}, skips: {slotDate: true} }
import { addDays, dayFor } from './program.js';
import { performed } from './progress.js';

export function weekDates(monday) { return Array.from({ length: 7 }, (_, i) => addDays(monday, i)); }
export function planOf(settings) {
  const p = settings.plan || {};
  return { moves: p.moves || {}, skips: p.skips || {} };
}

/**
 * Builds the week starting on `monday`.
 * Each slot: {date, day, kind: 'required'|'optional'|'rest'|'extra', effDate, from, session, status}
 * status: done | progress | today | missed | upcoming | skipped | optional | notdone | rest
 */
export function buildWeek(monday, today, settings, sessions) {
  const { moves, skips } = planOf(settings);
  const dates = weekDates(monday);
  const sunday = dates[6];
  const slots = dates.map((date) => {
    const day = dayFor(date, settings);
    const kind = day === 'OFF' ? 'rest' : day === 'LONG' ? 'optional' : 'required';
    const effDate = moves[date] && moves[date] !== date ? moves[date] : date;
    return { date, day, kind, effDate, from: effDate !== date ? date : null, session: null, status: '' };
  });
  const inWeek = sessions.filter((s) => s.date >= monday && s.date <= sunday
      && (s.completedAt || hasWork(s) || s.date >= today)) // opened or started on a past day but nothing logged: the day is still open
    .sort((a, b) => (a.date === b.date ? (a.createdAt || 0) - (b.createdAt || 0) : a.date < b.date ? -1 : 1));
  const extras = [];
  // 1. sessions linked to a slot explicitly
  for (const s of inWeek) {
    if (!s.slot) continue;
    const slot = slots.find((x) => x.date === s.slot && x.day === s.day && !x.session);
    if (slot) slot.session = s; else extras.push(s);
  }
  // 2. sessions logged before slots existed (or via "different session today")
  for (const s of inWeek) {
    if (s.slot || extras.includes(s)) continue;
    const open = slots.filter((x) => x.day === s.day && !x.session);
    const pick = open.find((x) => x.date === s.date) || open.find((x) => x.effDate === s.date)
      || open.find((x) => x.effDate <= s.date) || null;
    if (pick) pick.session = s;
    else if (hasWork(s) || s.completedAt) extras.push(s);
  }
  for (const slot of slots) slot.status = statusOf(slot, today, skips);
  const extraSlots = extras.map((s) => ({ date: s.date, day: s.day, kind: 'extra', effDate: s.date, from: null, session: s, status: statusOf({ kind: 'extra', session: s, effDate: s.date }, today, skips) }));
  const all = [...slots, ...extraSlots].sort((a, b) => (a.effDate === b.effDate ? (a.date < b.date ? -1 : 1) : a.effDate < b.effDate ? -1 : 1));
  const required = slots.filter((x) => x.kind === 'required');
  return {
    monday, sunday, slots: all,
    required: required.length,
    done: required.filter((x) => x.status === 'done').length,
    skipped: required.filter((x) => x.status === 'skipped').length,
  };
}

function hasWork(s) { return !!s && Object.values(s.entries || {}).some(performed); }

function statusOf(slot, today, skips) {
  if (slot.kind === 'rest') return 'rest';
  const s = slot.session;
  if (s && (s.completedAt || (hasWork(s) && s.date < today))) return 'done';
  if (s && (hasWork(s) || s.startedAt)) return 'progress';
  if (slot.kind !== 'extra' && skips[slot.date]) return 'skipped';
  if (slot.effDate === today) return 'today';
  if (slot.kind === 'optional') return slot.effDate < today ? 'notdone' : 'optional';
  if (slot.effDate < today) return 'missed';
  return 'upcoming';
}

/** Days a slot can be moved to: later days of the same week, from today on, excluding where it is now. */
export function moveTargets(slot, monday, today) {
  return weekDates(monday).filter((d) => d >= today && d !== slot.effDate);
}
