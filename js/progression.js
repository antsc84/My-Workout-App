// Automatic progression for strength work.
// Each exercise has a ladder of targets ("steps"). After a normal-week session:
//   every prescribed set hit, and not marked a grind -> next step
//   anything else                                     -> repeat the step
// Lighter-week sessions never move the ladder, and it never steps back.

export const AUTO_KINDS = ['reps', 'carry', 'emom', 'complex', 'cossack', 'time'];
export const half = (n) => Math.max(1, Math.ceil(n / 2));

export function isAuto(ex) {
  return AUTO_KINDS.includes(ex.kind) && !(ex.prog && ex.prog.on === false);
}

function range(a, b, step = 1) {
  const out = [];
  if (a == null || b == null) return out;
  for (let v = a; v <= b; v += Math.max(1, step)) out.push(v);
  if (out[out.length - 1] !== b && b > a) out.push(b);
  return out;
}
/**
 * Loads an exercise can use, lightest first: single bells, plus pairs if the exercise allows them and you own two.
 * Both hands on one load (squat, deadlift): a pair counts as its total, and is left out if a single bell weighs the same.
 * One arm at a time (press, complex): a pair is no heavier per arm, so it comes right after the same single bell.
 */
const perHand = (ex) => !!ex.perSide || ex.kind === 'complex';
const weight = (ex, s) => (perHand(ex) ? s.bell + (s.pair ? 0.01 : 0) : s.bell * (s.pair ? 2 : 1));
export function loadsFor(ex, settings) {
  const singles = settings.bells.map((bell) => ({ bell }));
  const canPair = ex.prog?.pairs && ((ex.kind === 'reps' && ex.bell) || ex.kind === 'complex');
  const pairs = canPair ? (settings.pairs || []).filter((kg) => settings.bells.includes(kg) && (perHand(ex) || !settings.bells.includes(kg * 2)))
    .map((bell) => ({ bell, pair: true })) : [];
  return [...singles, ...pairs].sort((a, b) => weight(ex, a) - weight(ex, b));
}
export const loadText = (s) => `${s.pair ? '2 x ' : ''}${s.bell}kg`;
/** The movement changes with two bells, so it can have its own name. */
export const exName = (ex, s) => (s?.pair ? ex.pairName || `${ex.name} (two bells)` : ex.name);

const bellsOf = (settings) => [...settings.bells].sort((a, b) => a - b);

/** All steps for an exercise, easiest first. Dead hang ("time") has no ladder. */
export function ladder(ex, settings) {
  const p = ex.prog || {};
  const bells = bellsOf(settings);
  const sets = ex.sets || 1;
  switch (ex.kind) {
    case 'reps': {
      const reps = range(ex.repMin, Math.max(ex.repMin, p.top ?? ex.repMax), p.step || 1);
      if (ex.bell) return loadsFor(ex, settings).flatMap((load) => reps.map((r) => ({ ...load, sets, reps: r })));
      if (p.bands) {
        const n = Math.max(1, (settings.bands || []).length);
        return Array.from({ length: n }, (_, band) => band).flatMap((band) => reps.map((r) => ({ band, sets, reps: r })));
      }
      const tempos = p.tempos && p.tempos.length ? p.tempos : [null];
      return tempos.flatMap((tempo) => reps.map((r) => (tempo == null ? { sets, reps: r } : { tempo, sets, reps: r })));
    }
    case 'carry': {
      const ms = p.metres && p.metres.length ? p.metres : [ex.metres];
      return bells.flatMap((bell) => ms.map((m) => ({ bell, sets, m })));
    }
    case 'emom': {
      const rs = p.reps && p.reps.length ? p.reps : [ex.reps];
      return bells.flatMap((bell) => rs.map((r) => ({ bell, mins: ex.rounds, reps: r })));
    }
    case 'complex':
      return loadsFor(ex, settings).flatMap((load) => range(ex.minRounds, ex.maxRounds).map((rounds) => ({ ...load, rounds })));
    case 'cossack': {
      const n = (ex.levels || []).length;
      if (!n) return [];
      const lower = Array.from({ length: n - 1 }, (_, level) => ({ level, sets, reps: ex.reps }));
      const loaded = bells.filter((b) => b >= (ex.defaultBell ?? bells[0])).map((bell) => ({ level: n - 1, bell, sets, reps: ex.reps }));
      return [...lower, ...loaded];
    }
    default: return [];
  }
}

const loadKey = (s) => [s.bell, s.pair ? 'pair' : '', s.band, s.tempo, s.level].map((v) => (v == null ? '' : v)).join('|');
const amount = (s) => s.reps ?? s.m ?? s.rounds ?? 0;
const sameStep = (a, b) => loadKey(a) === loadKey(b) && amount(a) === amount(b);

/** Index of a target in the ladder; falls back to the nearest step when the ladder changed. */
export function findStep(lad, t, ex) {
  if (!t) return -1;
  const exact = lad.findIndex((s) => sameStep(s, t));
  if (exact >= 0) return exact;
  const same = lad.map((s, i) => ({ s, i })).filter((c) => loadKey(c.s) === loadKey(t));
  if (same.length) {
    const below = same.filter((c) => amount(c.s) <= amount(t));
    return (below.length ? below[below.length - 1] : same[0]).i;
  }
  if (t.bell != null) {
    const w = (s) => weight(ex || {}, s);
    const lighter = lad.map((s, i) => ({ s, i })).filter((c) => c.s.bell != null && w(c.s) <= w(t) && (t.level == null || c.s.level === t.level));
    if (lighter.length) {
      const best = lighter[lighter.length - 1].s;
      const steps = lighter.filter((c) => loadKey(c.s) === loadKey(best));
      // Same total in another form (a pair of 12s became a 24kg bell): keep the reps.
      if (w(best) === w(t)) { const below = steps.filter((c) => amount(c.s) <= amount(t)); return (below.pop() || steps[0]).i; }
      // The second bell is gone but the first remains (press, complex): that weight was already finished.
      if (t.pair && best.bell === t.bell) return steps[steps.length - 1].i;
      return steps[0].i;
    }
  }
  return -1;
}

/** Where a new exercise starts: its starting bell at the bottom of the range. */
export function startIndex(ex, lad, settings) {
  if (!lad.length) return -1;
  const start = ex.defaultBell;
  if (start != null && ex.kind !== 'cossack') {
    const bells = bellsOf(settings);
    const b = bells.includes(start) ? start : bells.reduce((a, c) => (Math.abs(c - start) < Math.abs(a - start) ? c : a), bells[0]);
    const i = lad.findIndex((s) => s.bell === b && !s.pair);
    if (i >= 0) return i;
  }
  return 0;
}

/** The target an entry was given. Entries logged before auto-progression get one inferred. */
export function entryGoal(ex, e) {
  if (e.goal) return e.goal;
  const nums = (key) => (e.sets || []).map((s) => Number(s[key])).filter((n) => Number.isFinite(n));
  const minOf = (key, dflt) => (nums(key).length ? Math.min(...nums(key)) : dflt);
  const sets = e.rxSets || (e.sets || []).length || ex.sets;
  switch (ex.kind) {
    case 'reps': {
      const g = { sets, reps: minOf('reps', ex.repMin) };
      if (ex.bell) { g.bell = e.bell; if (e.pair) g.pair = true; }
      else if (ex.prog?.bands) g.band = e.band ?? 0;
      else if (ex.prog?.tempos?.length) g.tempo = e.tempo ?? ex.prog.tempos[0];
      return g;
    }
    case 'carry': return { bell: e.bell, sets, m: minOf('m', ex.metres) };
    case 'emom': return { bell: e.bell, mins: ex.rounds, reps: ex.prog?.reps?.[0] ?? ex.reps };
    case 'complex': return { bell: e.bell, ...(e.pair ? { pair: true } : {}), rounds: typeof e.target === 'number' ? e.target : ex.minRounds };
    case 'cossack': {
      const n = (ex.levels || []).length;
      const g = { level: e.level ?? 0, sets, reps: ex.reps };
      if (g.level === n - 1) g.bell = e.bell;
      return g;
    }
    default: return null;
  }
}

/** Did the logged work meet its target on every prescribed set? */
export function hitGoal(ex, e, g) {
  if (!g || !e.sets) return false;
  const n = (k) => Number(k) || 0;
  const light = !!e.light;
  const first = (count) => {
    const s = e.sets.slice(0, count);
    return s.length === count && s.every((x) => x.done) ? s : null;
  };
  switch (ex.kind) {
    case 'reps': case 'cossack': {
      const s = first(light ? half(g.sets) : g.sets);
      if (!s || !s.every((x) => n(x.reps) >= g.reps)) return false;
      return ex.kind === 'cossack' ? !!e.controlled : true;
    }
    case 'carry': { const s = first(light ? half(g.sets) : g.sets); return !!s && s.every((x) => n(x.m) >= g.m); }
    case 'emom': { const s = first(1); return !!s && n(s[0].rounds) >= (light ? half(g.mins) : g.mins); }
    case 'complex': { const s = first(1); return !!s && n(s[0].rounds) >= (light ? half(g.rounds) : g.rounds); }
    default: return false;
  }
}

/** Are all prescribed sets ticked (so a verdict can be shown)? */
export function allTicked(ex, e) {
  const g = entryGoal(ex, e);
  if (!g || !e.sets) return false;
  const need = ['emom', 'complex'].includes(ex.kind) ? 1 : (e.light ? half(g.sets) : g.sets);
  const s = e.sets.slice(0, need);
  return s.length === need && s.every((x) => x.done);
}

function changeReason(a, b) {
  if (b.pair && !a.pair) return 'pair';
  if (a.bell !== b.bell || a.pair !== b.pair) return 'bell';
  if (a.band !== b.band) return 'band';
  if (a.tempo !== b.tempo) return 'tempo';
  if (a.level !== b.level) return 'level';
  if (a.rounds !== b.rounds) return 'rounds';
  if (a.m !== b.m) return 'metres';
  return 'reps';
}

/**
 * Target for the next session, from the last normal-week entry.
 * last: {entry, session} | null (lighter-week entries must already be excluded).
 * Returns {goal, reason, index, ladder}.
 */
export function nextGoal(ex, last, settings, light = false) {
  if (ex.kind === 'time') {
    const best = last ? Math.max(0, ...(last.entry.sets || []).filter((s) => s.done).map((s) => Number(s.sec) || 0)) : 0;
    return { goal: { sets: ex.sets || 1, sec: best ? best + 5 : 20 }, reason: best ? 'beat' : 'start', index: -1, ladder: [] };
  }
  const lad = ladder(ex, settings);
  if (!lad.length) return null;
  if (!last) { const i = startIndex(ex, lad, settings); return { goal: lad[i], reason: 'start', index: i, ladder: lad }; }
  let i = findStep(lad, entryGoal(ex, last.entry), ex);
  if (i < 0) i = startIndex(ex, lad, settings);
  const out = (idx, reason) => ({ goal: lad[idx], reason, index: idx, ladder: lad });
  if (light) return out(i, 'light');
  const ok = hitGoal(ex, last.entry, lad[i]) || hitGoal(ex, last.entry, entryGoal(ex, last.entry));
  if (!ok) return out(i, 'repeat');
  if (last.entry.grind) return out(i, 'grind');
  if (i >= lad.length - 1) return out(i, 'top');
  return out(i + 1, changeReason(lad[i], lad[i + 1]));
}

export const REASONS = {
  start: 'Starting point',
  bell: 'Bell up',
  pair: 'Two bells now',
  reps: 'More reps',
  band: 'Lighter band',
  tempo: 'Slower lowering',
  level: 'Next level',
  rounds: 'One more round',
  metres: 'Further',
  repeat: 'Repeat: missed last time',
  grind: 'Repeat: last time was a grind',
  top: 'Top of the ladder: hold',
  light: 'Lighter week: half sets, no progression',
  beat: 'Beat last time',
  manual: 'Your choice',
};

/** Human-readable target, e.g. "20kg 3x8/side". */
export function goalText(ex, g, settings, light = false) {
  if (!g) return '';
  const h = (v) => (light ? half(v) : v);
  const side = ex.perSide && !g.pair ? '/side' : ''; // two bells work both sides at once
  const kg = g.bell != null ? `${loadText(g)} ` : '';
  switch (ex.kind) {
    case 'reps': {
      const band = g.band != null ? `${(settings.bands || [])[g.band] ?? `Band ${g.band + 1}`} band, ` : '';
      const tempo = g.tempo != null ? `, ${g.tempo} sec lowering` : '';
      return `${kg}${band}${h(g.sets)}x${g.reps}${side}${tempo}`;
    }
    case 'carry': return `${kg}${h(g.sets)}x${g.m}m${side}`;
    case 'emom': return `${kg}${g.reps} swings x ${h(g.mins)} min`;
    case 'complex': return `${kg}${h(g.rounds)} rounds`;
    case 'cossack': {
      const lv = (ex.levels || [])[g.level] ?? `Level ${g.level + 1}`;
      return `${lv}${g.bell != null ? ` ${g.bell}kg` : ''}, ${h(g.sets)}x${g.reps}${side}`;
    }
    case 'time': return `${h(g.sets)} x ${g.sec} sec`;
    default: return '';
  }
}

/** Fills an entry's sets and load from a goal (keeps sets already ticked). */
export function applyGoal(ex, e, g) {
  e.goal = { ...g };
  if (g.bell != null) e.bell = g.bell;
  if (g.pair) e.pair = true; else delete e.pair;
  if (e.name) e.name = exName(ex, g);
  if (g.band != null) e.band = g.band; else delete e.band;
  if (g.tempo != null) e.tempo = g.tempo; else delete e.tempo;
  if (g.level != null) e.level = g.level;
  const h = (v) => (e.light ? half(v) : v);
  const fill = (count, make) => {
    const keep = (e.sets || []).filter((s) => s.done);
    if (keep.length) { e.sets.forEach((s) => { if (!s.done) Object.assign(s, make()); }); return; }
    e.sets = Array.from({ length: count }, () => ({ ...make(), done: false }));
  };
  switch (ex.kind) {
    case 'reps': case 'cossack': e.rxSets = h(g.sets); fill(h(g.sets), () => ({ reps: g.reps })); break;
    case 'carry': fill(h(g.sets), () => ({ m: g.m })); break;
    case 'emom': fill(1, () => ({ rounds: h(g.mins) })); break;
    case 'complex': fill(1, () => ({ rounds: h(g.rounds) })); break;
    case 'time': fill(h(g.sets), () => ({ sec: g.sec })); break;
  }
}

/** Live verdict once every set is ticked. */
export function verdict(ex, e, settings) {
  if (!isAuto(ex) || ex.kind === 'time' || !allTicked(ex, e)) return null;
  if (e.light) return { tone: 'info', text: 'Lighter week: this session does not change your progression.' };
  const lad = ladder(ex, settings);
  const g = entryGoal(ex, e);
  const i = findStep(lad, g, ex);
  if (!hitGoal(ex, e, g)) {
    const why = ex.kind === 'cossack' && !e.controlled && hitGoal(ex, { ...e, controlled: true }, g) ? ' (not marked controlled)' : '';
    return { tone: 'repeat', text: `Missed${why}: repeat ${goalText(ex, g, settings)} next time.` };
  }
  if (e.grind) return { tone: 'repeat', text: `Hit, but a grind: repeat ${goalText(ex, g, settings)} next time.` };
  if (i < 0 || i >= lad.length - 1) return { tone: 'top', text: 'All hit, at the top of the ladder. Holding here.' };
  const next = lad[i + 1];
  return { tone: 'up', text: `All hit. Next time: ${!!next.pair !== !!g.pair ? `${exName(ex, next)}, ` : ''}${goalText(ex, next, settings)}.` };
}
