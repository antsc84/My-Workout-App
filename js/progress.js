// Entries, pre-fill from last time, and double-progression suggestions.
import { prescription, isLight, weekOf, fmtDate } from './program.js';

const half = (n) => Math.max(1, Math.ceil(n / 2));

export function performed(entry) {
  if (!entry) return false;
  if (entry.checked) return entry.checked.some(Boolean);
  return (entry.sets || []).some((s) => s.done);
}

function sortKey(s) { return `${s.date}|${String(s.createdAt || 0).padStart(15, '0')}`; }

/** Most recent performed entry for an exercise, before the given session. */
export function lastEntry(exId, session, sessions) {
  const key = sortKey(session);
  let best = null, bestKey = '';
  for (const s of sessions) {
    if (s.id === session.id) continue;
    const k = sortKey(s);
    if (k >= key) continue;
    const e = s.entries && s.entries[exId];
    if (performed(e) && k > bestKey) { best = { entry: e, session: s }; bestKey = k; }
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

export function newEntry(ex, week, settings, last) {
  const p = prescription(ex, week, settings);
  const L = last && last.entry;
  const e = { name: ex.name, kind: ex.kind, note: '', light: p.light };
  if (usesBell(ex)) e.bell = snapBell(L?.bell ?? ex.defaultBell, settings.bells);
  const fromLast = (i, key, dflt) => {
    const ls = L?.sets; if (!ls || !ls.length) return dflt;
    return (ls[i] ?? ls[ls.length - 1])[key] ?? dflt;
  };
  switch (ex.kind) {
    case 'reps': {
      const sameBell = !ex.bell || (L && L.bell === e.bell);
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

/** Suggestion for the current entry, based on the last performed entry. */
export function suggestion(ex, last, settings) {
  const L = last && last.entry;
  if (!L) return null;
  const bells = settings.bells;
  const done = (L.sets || []).filter((s) => s.done);
  if (ex.kind === 'reps' && ex.bell && ex.repMax > ex.repMin) {
    const all = done.length >= (L.rxSets || L.sets.length) && done.length === L.sets.length && done.every((s) => Number(s.reps) >= ex.repMax);
    if (!all) return null;
    const nb = nextBell(L.bell, bells);
    if (!nb) return { text: `You hit ${ex.repMax} on every set with the heaviest bell (${L.bell}kg). Try a slower tempo or a pause.` };
    return { text: `Last time you hit ${ex.repMax} on every set at ${L.bell}kg. Move up to ${nb}kg?`, apply: { bell: nb } };
  }
  if (ex.kind === 'complex') {
    const r = Number(done[0]?.rounds || 0);
    if (L.light || !done.length || r < L.target) return null;
    if (L.target >= ex.maxRounds) {
      const nb = nextBell(L.bell, bells);
      if (!nb) return { text: `${ex.maxRounds} rounds done at the heaviest bell. Hold here.` };
      return { text: `${r} rounds done at ${L.bell}kg. Move up to ${nb}kg and drop to ${ex.minRounds} rounds?`, apply: { bell: nb, target: ex.minRounds } };
    }
    return { text: `${r} rounds done last week. Add a round (${L.target + 1})?`, apply: { target: L.target + 1 } };
  }
  if (ex.kind === 'cossack') {
    const levels = ex.levels || [];
    const all = done.length >= (L.rxSets || L.sets.length) && done.every((s) => Number(s.reps) >= ex.reps);
    if (!all || !L.controlled || L.level >= levels.length - 1) return null;
    return { text: `${L.sets.length}x${ex.reps}/side was controlled at "${levels[L.level]}". Move up to "${levels[L.level + 1]}"?`, apply: { level: L.level + 1 } };
  }
  return null;
}

export function applySuggestion(ex, entry, apply) {
  if (apply.bell != null) {
    entry.bell = apply.bell;
    if (ex.kind === 'reps') entry.sets.forEach((s) => { s.reps = ex.repMin; });
  }
  if (apply.target != null) {
    entry.target = apply.target;
    entry.sets[0].rounds = entry.light ? half(apply.target) : apply.target;
  }
  if (apply.level != null) { entry.level = apply.level; entry.controlled = false; }
  entry.sug = 'applied';
}

export function summary(entry, ex) {
  if (!entry) return '';
  const bell = entry.bell != null ? `${entry.bell}kg ` : '';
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
