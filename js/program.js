// Built-in 12-week program, week/day calculation and per-week prescriptions.

export const DAY_NAMES = {
  A: 'Strength A',
  INT: 'Intervals',
  B: 'Strength B',
  EASY: 'Easy cardio + mobility',
  C: 'Strength C',
  LONG: 'Long session (optional)',
  OFF: 'Rest day',
  WARMUP: 'Warm-up (every session)',
};
export const TRAINING_DAYS = ['A', 'INT', 'B', 'EASY', 'C', 'LONG'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const KINDS = {
  reps: 'Sets x reps',
  time: 'Sets x seconds',
  emom: 'EMOM (timer)',
  complex: 'Complex (rounds)',
  carry: 'Carry (metres)',
  cossack: 'Reps + regression levels',
  interval: 'Intervals (timer)',
  cardio: 'Cardio (minutes)',
  checklist: 'Checklist',
};

export function defaultSettings() {
  return {
    id: 'settings',
    startDate: mondayOf(todayISO()),
    bells: [8, 10, 12, 16, 20],
    pairs: [], // weights you own two of
    // pull-up assistance bands, most assistance first
    bands: ['Heaviest (most help)', 'Heavy', 'Medium', 'Light', 'Lightest (least help)'],
    // index = JS getDay(): Sun..Sat
    schedule: ['OFF', 'A', 'INT', 'B', 'EASY', 'C', 'LONG'],
    weeks: 12,
    lightWeeks: [4, 8],
    retestWeeks: [4, 8, 12],
    sound: true,
    vibrate: true,
    theme: 'auto', // auto (match the phone) | light | dark
  };
}

export function defaultExercises() {
  const list = [
    { id: 'warmup', day: 'WARMUP', kind: 'checklist', name: 'Warm-up',
      items: ['90/90 hip switches: 8/side', 'Cat-cow: 8', 'Band pull-aparts: 15',
        'Goblet squat hold: 30 sec', 'Dead bug: 6/side'] },

    { id: 'goblet', day: 'A', kind: 'reps', name: 'Goblet squat', sets: 3, repMin: 8, repMax: 10, bell: true, defaultBell: 16, prog: { pairs: true },
      pairName: 'Double front squat', pairNote: 'One bell in each hand, resting at your shoulders.' },
    { id: 'press', day: 'A', kind: 'reps', name: '1-arm KB press', sets: 3, repMin: 6, repMax: 8, perSide: true, bell: true, defaultBell: 12, prog: { pairs: false },
      pairName: 'Double KB press', pairNote: 'Press both bells together.' },
    { id: 'deadlift', day: 'A', kind: 'reps', name: 'KB deadlift', sets: 3, repMin: 8, repMax: 10, bell: true, defaultBell: 16, prog: { pairs: true },
      pairName: 'Double KB deadlift', pairNote: 'One bell in each hand.' },
    { id: 'swingemom', day: 'A', kind: 'emom', name: 'Swings EMOM', rounds: 10, reps: 10, defaultBell: 16, prog: { reps: [10, 12, 15] } },

    { id: 'hang', day: 'B', kind: 'time', name: 'Dead hang', sets: 3, note: 'Max hold', prog: {} },
    { id: 'scap', day: 'B', kind: 'reps', name: 'Scap pulls', sets: 3, repMin: 5, repMax: 5, bell: false, prog: { top: 10 } },
    { id: 'negs', day: 'B', kind: 'reps', name: 'Pull-up negatives', sets: 3, repMin: 3, repMax: 3, bell: false, prog: { top: 5, tempos: [5, 8] } },
    { id: 'bandpu', day: 'B', kind: 'reps', name: 'Band-assisted pull-ups', sets: 3, repMin: 3, repMax: 5, bell: false, fromWeek: 5, prog: { bands: true } },
    { id: 'row', day: 'B', kind: 'reps', name: '1-arm row', sets: 3, repMin: 8, repMax: 10, perSide: true, bell: true, defaultBell: 16, prog: {} },
    { id: 'swings', day: 'B', kind: 'reps', name: 'Swings', sets: 5, repMin: 15, repMax: 15, bell: true, defaultBell: 16, prog: { step: 5, top: 20 } },
    { id: 'carry', day: 'B', kind: 'carry', name: 'Suitcase carry', sets: 3, metres: 30, perSide: true, defaultBell: 16, prog: { metres: [30, 40, 50] } },

    { id: 'complex', day: 'C', kind: 'complex', name: 'KB complex (per side)', minRounds: 4, maxRounds: 6, defaultBell: 12,
      note: '5 clean, 5 front squat, 5 press, 5 row. Rest 60-90 sec.', prog: { pairs: false },
      pairName: 'Double KB complex', pairNote: 'Both bells together for every rep.' },
    { id: 'cossack', day: 'C', kind: 'cossack', name: 'Cossack squat', sets: 2, reps: 5, perSide: true, defaultBell: 8,
      levels: ['Weight shifts', 'Supported', 'To a box', 'Bodyweight', 'Light KB'], prog: {} },

    { id: 'intervals', day: 'INT', kind: 'interval', name: 'Intervals',
      blocks: [
        { from: 1, to: 4, name: 'Air bike 10 x (20s hard / 40s easy)', warmup: 0, rounds: 10, hard: 20, easy: 40, lastEasy: true },
        { from: 5, to: 8, name: 'Rower 8 x (1 min hard / 1 min easy)', warmup: 0, rounds: 8, hard: 60, easy: 60, lastEasy: true },
        { from: 9, to: 12, name: '5 min warm-up, then 4 x 4 min hard / 3 min easy', warmup: 300, rounds: 4, hard: 240, easy: 180, lastEasy: false },
      ] },

    { id: 'easycardio', day: 'EASY', kind: 'cardio', name: 'Easy cardio', minutes: 25, modes: ['Rower', 'Bike', 'Walk', 'Jog'], note: 'Conversational pace' },
    { id: 'mobility', day: 'EASY', kind: 'checklist', name: 'Mobility (5 min)', items: ['Couch stretch', 'Pigeon', 'T-spine rotations'] },

    { id: 'long', day: 'LONG', kind: 'cardio', name: 'Long session', minutes: 30, modes: ['Walk', 'Run-walk'], note: '30+ min, optional' },
  ];
  list.forEach((e, i) => { e.order = i; });
  return list;
}

// ---------- dates ----------
export function todayISO(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // noon avoids DST edge cases
}
export function addDays(iso, n) {
  const d = parseISO(iso); d.setDate(d.getDate() + n); return todayISO(d);
}
export function mondayOf(iso) {
  const d = parseISO(iso); const wd = (d.getDay() + 6) % 7; return addDays(iso, -wd);
}
export function weekdayOf(iso) { return parseISO(iso).getDay(); }
export function fmtDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return parseISO(iso).toLocaleDateString(undefined, opts);
}

/** Week number: 0 before the start date (baseline), 1..n after. */
export function weekOf(iso, settings) {
  if (!settings.startDate) return 1;
  const diff = Math.round((parseISO(iso) - parseISO(settings.startDate)) / 86400000);
  if (diff < 0) return 0;
  return Math.floor(diff / 7) + 1;
}
export function isLight(week, settings) { return settings.lightWeeks.includes(week); }
export function dayFor(iso, settings) { return settings.schedule[weekdayOf(iso)]; }

/** Week used for prescriptions: week 0 uses week 1, past the end uses the last week. */
export function progWeek(week, settings) { return Math.min(Math.max(week, 1), settings.weeks); }

const half = (n) => Math.max(1, Math.ceil(n / 2));

/** Exercises scheduled for a day in a given week (warm-up first). */
export function exercisesFor(day, week, exercises, settings) {
  if (day === 'OFF') return [];
  const pw = progWeek(week, settings);
  const sorted = [...exercises].sort((a, b) => a.order - b.order);
  return [
    ...sorted.filter((e) => e.day === 'WARMUP'),
    ...sorted.filter((e) => e.day === day && (!e.fromWeek || pw >= e.fromWeek)),
  ];
}

export function intervalBlock(ex, week, settings) {
  const pw = progWeek(week, settings);
  const blocks = ex.blocks || [];
  return blocks.find((b) => pw >= b.from && pw <= b.to) || blocks[blocks.length - 1];
}

/** Prescription for this week, with lighter-week halving applied. */
export function prescription(ex, week, settings) {
  const light = isLight(week, settings);
  const h = (n) => (light ? half(n) : n);
  switch (ex.kind) {
    case 'reps': case 'time': case 'carry': case 'cossack':
      return { sets: h(ex.sets || 1), light };
    case 'emom': return { rounds: h(ex.rounds || 10), light };
    case 'complex': return { light, h };
    case 'interval': {
      const b = intervalBlock(ex, week, settings);
      return b ? { block: b, rounds: h(b.rounds), light } : { light };
    }
    default: return { light };
  }
}

export function rxText(ex, week, settings) {
  const p = prescription(ex, week, settings);
  const side = ex.perSide ? '/side' : '';
  switch (ex.kind) {
    case 'reps': {
      const r = ex.repMin === ex.repMax ? ex.repMin : `${ex.repMin}-${ex.repMax}`;
      return `${p.sets} x ${r}${side}`;
    }
    case 'time': return `${p.sets} x max (sec)`;
    case 'carry': return `${p.sets} x ${ex.metres}m${side}`;
    case 'cossack': return `${p.sets} x ${ex.reps}${side}`;
    case 'emom': return `${ex.reps} swings x ${p.rounds} min`;
    case 'complex': return `${p.h(ex.minRounds)}-${p.h(ex.maxRounds)} rounds`;
    case 'interval': return p.block ? p.block.name + (p.light ? ` (lighter: ${p.rounds} rounds)` : '') : 'No block set';
    case 'cardio': return `${ex.minutes}+ min`;
    case 'checklist': return `${(ex.items || []).length} items`;
    default: return '';
  }
}
