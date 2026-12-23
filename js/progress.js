// Entries, pre-fill from last time, and double-progression suggestions.
import { prescription, isLight, weekOf, fmtDate } from './program.js';
import { isAuto, nextGoal, applyGoal, loadsFor, loadText, exName } from './progression.js';

const half = (n) => Math.max(1, Math.ceil(n / 2));

export function performed(entry) {
  if (!entry) return false;
  if (entry.checked) return entry.checked.some(Boolean);
  return (entry.sets || []).some((s) => s.done);
}

/** Whole minutes between start and finish. Null when it was clearly left running (over 6 hours) or the clock went backwards. */
export function sessionMinutes(startedAt, endedAt) {
  const ms = endedAt - startedAt;
  if (!(ms >= 0) || ms > 6 * 3600000) return null;
  return Math.max(1, Math.round(ms / 60000));
}
export function fmtMinutes(min) {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}
/** Running clock: 4:05, or 1:04:05 past the hour. */
export function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

function sortKey(s) { return `${s.date}|${String(s.createdAt || 0).padStart(15, '0')}`; }

/** Most recent performed entry for an exercise, before the given session. */
export function lastEntry(exId, session, sessions, accept = () => true) {
  const key = sortKey(session);
  let best = null, bestKey = '';
  for (const s of sessions) {
    if (s.id === session.id) continue;
    const k = sortKey(s);
    if (k >= key) continue;
    const e = s.entries && s.entries[exId];
    if (performed(e) && accept(e) && k > bestKey) { best = { entry: e, session: s }; bestKey = k; }
  }
  return best;
}

export function snapBell(kg, bells) {
  if (kg == null || !bells.length) return kg;
  if (bells.includes(kg)) return kg;
  return bells.reduce((a, b) => (Math.abs(b - kg) < Math.abs(a - kg) ? b : a));
}
export function nextBell(kg, bells) {
  return [...bells].sort((a, b) => a - b).find((b) => b > kg);
}
const usesBell = (ex) => ['emom', 'complex', 'carry', 'cossack'].includes(ex.kind) || (ex.kind === 'reps' && ex.bell);

/** Last normal-week (not lighter-week) entry: the basis for progression. */
export function lastNormal(exId, session, sessions) {
  return lastEntry(exId, session, sessions, (e) => !e.light);
}

export function newEntry(ex, week, settings, last, lastNormalEntry) {
  const p = prescription(ex, week, settings);
  if (isAuto(ex)) {
    const n = nextGoal(ex, lastNormalEntry, settings, p.light);
    if (n) {
      const e = { name: ex.name, kind: ex.kind, note: '', light: p.light, reason: n.reason, sets: [] };
      if (ex.kind === 'cossack') e.controlled = false;
      applyGoal(ex, e, n.goal);
      return e;
    }
  }
  const L = last && last.entry;
  const e = { name: ex.name, kind: ex.kind, note: '', light: p.light };
  if (usesBell(ex)) e.bell = snapBell(L?.bell ?? ex.defaultBell, settings.bells);
  if (L?.pair && L.bell === e.bell && loadsFor(ex, settings).some((l) => l.pair && l.bell === e.bell)) { e.pair = true; e.name = exName(ex, e); }
  const fromLast = (i, key, dflt) => {
    const ls = L?.sets; if (!ls || !ls.length) return dflt;
    return (ls[i] ?? ls[ls.length - 1])[key] ?? dflt;
  };
  switch (ex.kind) {
    case 'reps': {
      const sameBell = !ex.bell || (L && L.bell === e.bell && !!L.pair === !!e.pair);
      e.rxSets = p.sets;
      e.sets = Array.from({ length: p.sets }, (_, i) => ({ reps: sameBell ? fromLast(i, 'reps', ex.repMin) : ex.repMin, done: false }));
      break;
    }
    case 'time':
      e.sets = Array.from({ length: p.sets }, (_, i) => ({ sec: fromLast(i, 'sec', 20), done: false }));
      break;
    case 'carry':
      e.sets = Array.from({ length: p.sets }, (_, i) => ({ m: fromLast(i, 'm', ex.metres), done: false }));
      break;
    case 'cossack':
      e.level = L?.level ?? 0; e.controlled = false; e.rxSets = p.sets;
      e.sets = Array.from({ length: p.sets }, () => ({ reps: ex.reps, done: false }));
      break;
    case 'emom':
      e.sets = [{ rounds: p.rounds, done: false }];
      break;
    case 'complex':
      e.target = L?.target ?? ex.minRounds;
      e.sets = [{ rounds: p.light ? half(e.target) : e.target, done: false }];
      break;
    case 'interval':
      e.block = p.block?.name || '';
      e.sets = [{ rounds: p.rounds || 0, done: false }];
      break;
    case 'cardio':
      e.mode = L?.mode ?? (ex.modes || [])[0] ?? '';
      e.sets = [{ min: fromLast(0, 'min', ex.minutes), km: '', done: false }];
      break;
    case 'checklist':
      e.checked = (ex.items || []).map(() => false);
      break;
  }
  return e;
}

export function summary(entry, ex) {
  if (!entry) return '';
  const bell = entry.bell != null ? `${loadText(entry)} ` : '';
  const done = (entry.sets || []).filter((s) => s.done);
  switch (entry.kind) {
    case 'reps': return done.length ? `${bell}${done.map((s) => s.reps).join('/')}` : 'not done';
    case 'time': return done.length ? `${done.map((s) => s.sec).join('/')} sec` : 'not done';
    case 'carry': return done.length ? `${bell}${done.length} x ${done.map((s) => s.m).join('/')}m` : 'not done';
    case 'cossack': {
      const lv = ex?.levels?.[entry.level] ?? `level ${entry.level + 1}`;
      return done.length ? `${lv}${entry.level === (ex?.levels?.length ?? 0) - 1 ? ' ' + bell.trim() : ''}: ${done.map((s) => s.reps).join('/')}${entry.controlled ? ', controlled' : ''}` : 'not done';
    }
    case 'emom': return done.length ? `${bell}${done[0].rounds} min` : 'not done';
    case 'complex': return done.length ? `${bell}${done[0].rounds} rounds` : 'not done';
    case 'interval': return done.length ? `${done[0].rounds} rounds` : 'not done';
    case 'cardio': return done.length ? `${entry.mode} ${done[0].min} min${done[0].km ? `, ${done[0].km} km` : ''}` : 'not done';
    case 'checklist': return `${entry.checked.filter(Boolean).length}/${entry.checked.length} done`;
    default: return '';
  }
}

export function lastText(last, ex) {
  if (!last) return '';
  return `Last (${fmtDate(last.session.date)}): ${summary(last.entry, ex)}`;
}

export { isLight, weekOf };
