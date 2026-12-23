import { loadAll, put, del, replaceAll, uid } from './db.js';
import {
  DAY_NAMES, TRAINING_DAYS, WEEKDAYS, KINDS, defaultExercises, defaultSettings, todayISO, fmtDate, mondayOf, addDays,
  weekOf, isLight, dayFor, exercisesFor, prescription, rxText, intervalBlock, weekdayOf,
} from './program.js';
import { newEntry, lastEntry, lastNormal, summary, lastText, performed, sessionMinutes, fmtMinutes, fmtElapsed } from './progress.js';
import { buildWeek, moveTargets } from './week.js';
import { isAuto, ladder, findStep, entryGoal, goalText, applyGoal, verdict, REASONS, loadsFor, loadText, exName } from './progression.js';
import { Timer, intervalSegments, emomSegments, fmtClock, prefs, unlockAudio, sounds } from './timer.js';
import { toCSV, fromCSV } from './csv.js';
import { lineChart } from './chart.js';

const VERSION = '1.4.2';
const S = { settings: null, exercises: [], sessions: [], retests: [] };
const ui = { route: 'week', from: 'week', weekOffset: 0, menu: null, todayDay: null, draft: null, notes: new Set(), pick: new Set(), retest: null, timer: null };

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const exById = (id) => S.exercises.find((e) => e.id === id);

// ---------------------------------------------------------------- helpers
function getPath(o, p) { return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; }

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), Math.max(2200, msg.length * 65)); // longer messages stay longer
}

/** Pop-up for a new version. The timer covers it, and it waits while the retest form is open, which is not saved until you tap Save. */
function showUpdate() {
  $('#update').hidden = false;
  if (ui.route.split('/')[0] !== 'retest') document.activeElement?.blur(); // close the keyboard, so the pop-up is centred
}

/** "It is done" card, after an update, a reset or an erase. Closes by itself, or on a tap. */
function showDone(title, text) {
  $('#updated').hidden = false; // shown before the text is set, so screen readers announce it
  $('#updated-title').textContent = title; $('#updated-text').textContent = text;
  clearTimeout(showDone.t); showDone.t = setTimeout(() => { $('#updated').hidden = true; }, 2500);
}

/** Warnings for the actions that replace or remove everything and cannot be undone. The red button stays off until the word is typed. */
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const DANGER = {
  reset: { word: 'RESET', title: 'Reset exercises?', button: 'Reset exercises',
    lose: () => 'You will lose any exercises you added and any changes to sets, reps, targets, notes and order.',
    keep: () => 'Your logged sessions, retests and settings are kept.' },
  erase: { word: 'ERASE', title: 'Erase all data?', button: 'Erase everything',
    lose: () => `You will lose ${plural(S.sessions.length, 'session')}, ${plural(S.retests.length, 'retest')}, your exercise changes and your settings.`,
    keep: () => 'Without a backup, there is no way to get them back.' },
  import: { word: 'REPLACE', title: 'Replace all data?', button: 'Replace with this file',
    lose: () => `You will lose what is on this phone now: ${plural(S.sessions.length, 'session')}, ${plural(S.retests.length, 'retest')}, your exercises and settings.`,
    keep: () => {
      const d = ui.importing, last = d.sessions.map((x) => x.date).sort().pop();
      return `The file you chose has ${plural(d.sessions.length, 'session')}${last ? ` (latest ${fmtDate(last)})` : ''}, ${plural(d.retests.length, 'retest')} and ${plural(d.exercises.length, 'exercise')}.`;
    } },
};
function openDanger(kind) {
  const d = DANGER[kind], le = S.settings.lastExport;
  $('#danger').innerHTML = `<div class="u-card"><b id="danger-title">${d.title}</b>
    <p class="lose">${esc(d.lose())}</p><p>${esc(d.keep())} This cannot be undone.</p>
    <button class="btn big" data-act="export">Export a backup first</button>
    <p class="small">Last backup: ${le ? esc(new Date(le).toLocaleDateString()) : 'never'}</p>
    <label class="lbl" for="danger-word">Type ${d.word} to continue</label>
    <input class="txt" id="danger-word" data-word="${d.word}" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false">
    <button class="btn big solid-danger" id="danger-go" data-act="danger-go" data-k="${kind}" disabled>${d.button}</button>
    <button class="btn primary big" data-act="danger-cancel">Cancel</button></div>`;
  $('#danger').hidden = false; fitDanger();
}
/** Erase only: a second pop-up after the typed word. The red button waits a moment, so a double tap cannot reach it. */
function openLastCheck() {
  $('#danger').innerHTML = `<div class="u-card"><b id="danger-title">Last check</b>
    <p class="lose">Erase ${plural(S.sessions.length, 'session')} and ${plural(S.retests.length, 'retest')} from this phone for good?</p>
    <button class="btn primary big" data-act="danger-cancel">Keep my data</button>
    <button class="btn big solid-danger" id="danger-final" data-act="danger-final" disabled>Yes, erase everything</button></div>`;
  setTimeout(() => { const b = $('#danger-final'); if (b) b.disabled = false; }, 1500);
}
/** Keeps the warning centred in the part of the screen the keyboard leaves free. */
function fitDanger() {
  const v = window.visualViewport; if (!v) return;
  $('#danger').style.top = `${v.offsetTop}px`; $('#danger').style.height = `${v.height}px`;
}
window.visualViewport?.addEventListener('resize', fitDanger);
window.visualViewport?.addEventListener('scroll', fitDanger);
function closeDanger() { ui.importing = null; $('#danger').hidden = true; $('#danger').innerHTML = ''; }
function dangerTyped() { const w = $('#danger-word'); return !!w && w.value.trim().toUpperCase() === w.dataset.word; }

function findSession(id) {
  if (ui.draft && ui.draft.id === id) return ui.draft;
  return S.sessions.find((s) => s.id === id);
}
function saveSession(s) {
  s.updatedAt = Date.now();
  if (!S.sessions.includes(s)) { S.sessions.push(s); if (ui.draft === s) ui.draft = null; }
  put('sessions', s);
}
function saveSettings() { put('meta', S.settings); prefs.sound = S.settings.sound; prefs.vibrate = S.settings.vibrate; window.setTheme(S.settings.theme); ui.draft = null; }
function saveExercise(x) { put('exercises', x); ui.draft = null; }

function scopeObj(scope, id) {
  if (scope === 's') return findSession(id);
  if (scope === 'x') return exById(id);
  if (scope === 'set') return S.settings;
  if (scope === 'r') return ui.retest;
  return null;
}
function persist(scope, obj) {
  if (scope === 's') saveSession(obj);
  else if (scope === 'x') saveExercise(obj);
  else if (scope === 'set') saveSettings();
}

function convert(raw, type) {
  switch (type) {
    case 'num': { if (raw === '') return null; const n = parseFloat(String(raw).replace(',', '.')); return Number.isFinite(n) ? n : null; }
    case 'int': { const n = parseInt(raw, 10); return Number.isFinite(n) ? n : 0; }
    case 'lines': return String(raw).split('\n').map((s) => s.trim()).filter(Boolean);
    case 'nums': return String(raw).split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    case 'list': return String(raw).split(',').map((s) => s.trim()).filter(Boolean);
    default: return raw;
  }
}

/** Builds a fresh session object (not stored until first change). */
function buildSession(date, day) {
  return { id: uid(), date, day, entries: {}, note: '', createdAt: Date.now(), completedAt: null };
}
/** Ensures the session has an entry for every exercise of its day. */
function ensureEntries(session) {
  const week = weekOf(session.date, S.settings);
  for (const ex of exercisesFor(session.day, week, S.exercises, S.settings)) {
    const e = session.entries[ex.id];
    if (!e) session.entries[ex.id] = newEntry(ex, week, S.settings, lastEntry(ex.id, session, S.sessions), lastNormal(ex.id, session, S.sessions));
    else if (ex.kind === 'checklist') {
      const n = (ex.items || []).length;
      while (e.checked.length < n) e.checked.push(false);
      e.checked.length = n;
    }
  }
}

// ---------------------------------------------------------------- widgets
function stepper(bind, value, step = 1, type = 'num', mode = 'decimal') {
  return `<div class="stepper">
    <button class="sbtn" data-act="step" data-bind="${bind}" data-d="-${step}" aria-label="minus">&minus;</button>
    <input class="sval" inputmode="${mode}" data-bind="${bind}" data-type="${type}" value="${esc(value ?? '')}">
    <button class="sbtn" data-act="step" data-bind="${bind}" data-d="${step}" aria-label="plus">+</button></div>`;
}
function toggle(bind, on, label) {
  return `<label class="toggle"><input type="checkbox" data-bind="${bind}" data-type="bool" ${on ? 'checked' : ''}><span>${esc(label)}</span></label>`;
}
function bellChips(sid, ex, entry) {
  const loads = loadsFor(ex, S.settings); const same = (l) => l.bell === entry.bell && !!l.pair === !!entry.pair;
  if (entry.bell != null && !loads.some(same)) loads.push({ bell: entry.bell, pair: entry.pair });
  return `<div class="lbl">Bell (kg)</div><div class="chips ${loads.some((l) => l.pair) ? 'wrap' : ''}">${loads.map((l) =>
    `<button class="chip ${same(l) ? 'on' : ''}" data-act="bell" data-s="${sid}" data-ex="${ex.id}" data-kg="${l.bell}" data-pair="${l.pair ? 1 : ''}">${l.pair ? '2 x ' : ''}${l.bell}</button>`).join('')}</div>`;
}

function bandChips(sid, exId, current) {
  return `<div class="lbl">Band</div><div class="chips wrap">${(S.settings.bands || []).map((b, i) =>
    `<button class="chip small ${i === current ? 'on' : ''}" data-act="band" data-s="${sid}" data-ex="${exId}" data-i="${i}">${esc(b)}</button>`).join('')}</div>`;
}

// ---------------------------------------------------------------- session cards
function setRows(sid, exId, entry, key, step, unit) {
  const base = `s|${sid}|entries.${exId}.sets`;
  const rows = entry.sets.map((st, i) => `<div class="setrow ${st.done ? 'done' : ''}">
      <span class="setn">${i + 1}</span>${stepper(`${base}.${i}.${key}`, st[key], step)}
      <span class="unit">${unit}</span>
      <button class="tick" data-act="tick" data-s="${sid}" data-ex="${exId}" data-i="${i}" aria-label="Mark set ${i + 1} done">&#10003;</button>
    </div>`).join('');
  return rows + `<div class="setctl"><button class="link" data-act="setdel" data-s="${sid}" data-ex="${exId}">&minus; set</button>
    <button class="link" data-act="setadd" data-s="${sid}" data-ex="${exId}">+ set</button></div>`;
}
function singleRow(sid, exId, entry, key, step, unit, label) {
  const st = entry.sets[0];
  return `<div class="lbl">${label}</div><div class="setrow ${st.done ? 'done' : ''}">
    ${stepper(`s|${sid}|entries.${exId}.sets.0.${key}`, st[key], step)}<span class="unit">${unit}</span>
    <button class="tick" data-act="tick" data-s="${sid}" data-ex="${exId}" data-i="0" aria-label="Mark done">&#10003;</button></div>`;
}

/** Target for an exercise in a session: the progression goal, or the program prescription. */
function targetText(ex, entry, week) {
  if (isAuto(ex) && entry) return goalText(ex, entryGoal(ex, entry), S.settings, entry.light);
  if (ex.kind === 'interval') { const p = prescription(ex, week, S.settings); return p.block ? `${p.rounds} hard rounds` : 'No block set'; }
  return rxText(ex, week, S.settings);
}

/** What the target alone does not say: the steps, structure, options and notes. Same on every screen. */
function howHtml(ex, week, entry, withItems) {
  const lines = [];
  switch (ex.kind) {
    case 'interval': { const b = intervalBlock(ex, week, S.settings); if (b) lines.push(b.name); break; }
    case 'emom': {
      const g = isAuto(ex) && entry ? entryGoal(ex, entry) : null;
      lines.push(`At the start of every minute do ${g ? g.reps : ex.reps} swings, then rest until the next minute.`);
      break;
    }
    case 'cardio': if ((ex.modes || []).length) lines.push(`Choose: ${ex.modes.join(', ')}`); break;
    case 'cossack': if ((ex.levels || []).length) lines.push(`Levels: ${ex.levels.map((l, i) => `${i + 1}. ${l}`).join(', ')}`); break;
  }
  if (entry?.pair && ex.pairNote) lines.push(ex.pairNote);
  if (ex.note) lines.push(ex.note);
  const list = withItems && ex.kind === 'checklist' ? `<ul class="how">${(ex.items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '';
  return list + (lines.length ? `<p class="how">${lines.map(esc).join('<br>')}</p>` : '');
}

function card(ex, entry, session) {
  const sid = session.id, week = weekOf(session.date, S.settings);
  const last = lastEntry(ex.id, session, S.sessions);
  const auto = isAuto(ex);
  const goal = auto ? entryGoal(ex, entry) : null;
  const nkey = `${sid}:${ex.id}`;
  const side = ex.perSide && !entry.pair ? 'each side' : '';
  let body = '';
  switch (ex.kind) {
    case 'checklist':
      body = `<div class="checks">${(ex.items || []).map((it, i) => `<button class="checkrow ${entry.checked[i] ? 'on' : ''}"
        data-act="check" data-s="${sid}" data-ex="${ex.id}" data-i="${i}"><span class="box">${entry.checked[i] ? '&#10003;' : ''}</span>${esc(it)}</button>`).join('')}</div>`;
      break;
    case 'reps':
      body = (ex.bell ? bellChips(sid, ex, entry) : '') + (auto && ex.prog?.bands ? bandChips(sid, ex.id, entry.band ?? 0) : '')
        + `<div class="lbl">Reps ${side}</div>` + setRows(sid, ex.id, entry, 'reps', 1, 'reps');
      break;
    case 'time':
      body = `<div class="lbl">Seconds</div>` + setRows(sid, ex.id, entry, 'sec', 5, 'sec');
      break;
    case 'carry':
      body = bellChips(sid, ex, entry) + `<div class="lbl">Metres ${side}</div>` + setRows(sid, ex.id, entry, 'm', 5, 'm');
      break;
    case 'cossack': {
      const levels = ex.levels || [];
      body = `<div class="lbl">Regression level</div><div class="chips wrap">${levels.map((l, i) =>
        `<button class="chip ${i === entry.level ? 'on' : ''}" data-act="level" data-s="${sid}" data-ex="${ex.id}" data-i="${i}">${i + 1}. ${esc(l)}</button>`).join('')}</div>`;
      if (entry.level === levels.length - 1) body += bellChips(sid, ex, entry);
      body += `<div class="lbl">Reps ${side}</div>` + setRows(sid, ex.id, entry, 'reps', 1, 'reps');
      body += `<button class="bigtoggle ${entry.controlled ? 'on' : ''}" data-act="controlled" data-s="${sid}" data-ex="${ex.id}">
        ${entry.controlled ? '&#10003; ' : ''}All reps controlled</button>`;
      break;
    }
    case 'emom':
      body = bellChips(sid, ex, entry)
        + `<button class="btn primary big" data-act="timer" data-s="${sid}" data-ex="${ex.id}">&#9654;&#xFE0E; Start EMOM timer</button>`
        + singleRow(sid, ex.id, entry, 'rounds', 1, 'min', 'Minutes completed');
      break;
    case 'complex': {
      body = bellChips(sid, ex, entry)
        + singleRow(sid, ex.id, entry, 'rounds', 1, 'rounds', 'Rounds completed');
      break;
    }
    case 'interval':
      body = `<button class="btn primary big" data-act="timer" data-s="${sid}" data-ex="${ex.id}">&#9654;&#xFE0E; Start interval timer</button>`
        + singleRow(sid, ex.id, entry, 'rounds', 1, 'rounds', 'Hard rounds completed');
      break;
    case 'cardio': {
      const st = entry.sets[0];
      body = `<div class="lbl">Type</div><div class="chips wrap">${(ex.modes || []).map((m) =>
        `<button class="chip ${m === entry.mode ? 'on' : ''}" data-act="mode" data-s="${sid}" data-ex="${ex.id}" data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div>`
        + singleRow(sid, ex.id, entry, 'min', 1, 'min', 'Minutes')
        + `<div class="lbl">Distance (km, optional)</div><input class="txt" inputmode="decimal" data-bind="s|${sid}|entries.${ex.id}.sets.0.km" value="${esc(st.km)}">`;
      break;
    }
  }
  if (auto && ex.kind !== 'time') {
    body += `<button class="bigtoggle grind ${entry.grind ? 'on' : ''}" data-act="grind" data-s="${sid}" data-ex="${ex.id}">
      ${entry.grind ? '&#10003; That was a grind (no progression)' : 'That was a grind'}</button>`;
    const v = verdict(ex, entry, S.settings);
    if (v) body += `<div class="verdict ${v.tone}">${esc(v.text)}</div>`;
  }
  const noteOpen = entry.note || ui.notes.has(nkey);
  const rx = targetText(ex, entry, week);
  const reason = auto && entry.reason ? REASONS[entry.reason] : '';
  let picker = '';
  if (auto && ex.kind !== 'time') {
    if (ui.pick.has(nkey)) {
      const lad = ladder(ex, S.settings); const cur = findStep(lad, goal, ex);
      picker = `<div class="lbl">Pick a target</div><div class="chips wrap">${lad.map((g, i) =>
        `<button class="chip small ${i === cur ? 'on' : ''}" data-act="pickstep" data-s="${sid}" data-ex="${ex.id}" data-i="${i}">${esc(goalText(ex, g, S.settings, entry.light))}</button>`).join('')}</div>
        <button class="link" data-act="pick" data-k="${nkey}">Close</button>`;
    } else picker = `<button class="link" data-act="pick" data-k="${nkey}">Change target</button>`;
  }
  return `<section class="card ${performed(entry) ? 'has' : ''}" id="c-${ex.id}">
    <div class="ch"><h3>${esc(exName(ex, entry))}</h3><span class="rx">${esc(rx)}</span></div>
    ${reason ? `<p class="reason r-${entry.reason}">${esc(reason)}</p>` : ''}
    ${howHtml(ex, week, entry, false)}
    ${last ? `<p class="last">${esc(lastText(last, ex))}</p>` : ''}
    ${body}${picker}
    ${noteOpen ? `<textarea class="note" placeholder="Note" data-bind="s|${sid}|entries.${ex.id}.note">${esc(entry.note)}</textarea>`
      : `<button class="link" data-act="note" data-k="${nkey}">+ Note</button>`}
  </section>`;
}

function sessionBody(session) {
  ensureEntries(session);
  const week = weekOf(session.date, S.settings);
  const list = exercisesFor(session.day, week, S.exercises, S.settings);
  const ids = new Set(list.map((e) => e.id));
  const orphans = Object.entries(session.entries).filter(([id, e]) => !ids.has(id) && performed(e));
  return list.map((ex) => card(ex, session.entries[ex.id], session)).join('')
    + orphans.map(([, e]) => `<section class="card"><div class="ch"><h3>${esc(e.name)}</h3></div><p class="last">${esc(summary(e))}</p></section>`).join('')
    + `<section class="card"><div class="lbl">Session note</div>
      <textarea class="note" placeholder="How did it go?" data-bind="s|${session.id}|note">${esc(session.note)}</textarea></section>`;
}

// ---------------------------------------------------------------- views
function weekBadge(week) {
  const st = S.settings;
  if (week === 0) return `<span class="badge">Week 0 &middot; Baseline</span>`;
  if (week > st.weeks) return `<span class="badge">Week ${week} &middot; Program complete</span>`;
  return `<span class="badge">Week ${week} of ${st.weeks}</span>${isLight(week, st) ? '<span class="badge light">LIGHTER WEEK: half sets</span>' : ''}`;
}

function retestBanner(date, week) {
  const st = S.settings;
  const has = (label) => S.retests.some((r) => r.label === label);
  if (week === 0 && !has('Baseline')) return `<a class="banner" href="#retest/new">Baseline week: log your baseline retests &rsaquo;</a>`;
  const wd = weekdayOf(date);
  if (st.retestWeeks.includes(week) && (wd === 5 || wd === 6 || wd === 0) && !has(`Week ${week}`)) {
    return `<a class="banner" href="#retest/new">End of week ${week}: retest time &rsaquo;</a>`;
  }
  return '';
}

function backupBanner() {
  const n = S.sessions.length; const le = S.settings.lastExport;
  if (n < 5) return '';
  const days = le ? Math.floor((Date.now() - le) / 86400000) : null;
  if (days != null && days < 14) return '';
  return `<a class="banner subtle" href="#settings">${days == null ? 'No backup yet' : `Last backup ${days} days ago`}. Export CSV in Settings &rsaquo;</a>`;
}

function viewToday() {
  const date = todayISO(), st = S.settings;
  const week = weekOf(date, st);
  const todays = S.sessions.filter((s) => s.date === date).sort((a, b) => a.createdAt - b.createdAt);
  const day = ui.todayDay ?? (todays.length ? todays[todays.length - 1].day : dayFor(date, st));
  let session = todays.find((s) => s.day === day);
  if (!session) {
    if (!ui.draft || ui.draft.date !== date || ui.draft.day !== day) ui.draft = buildSession(date, day);
    session = ui.draft;
  }
  const sched = dayFor(date, st);
  const head = `<header class="top"><a class="back" href="#week">&lsaquo; Week</a><div class="date">${esc(fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
    <div class="badges">${weekBadge(week)}</div>
    <h1>${esc(DAY_NAMES[day])}</h1>${day !== sched ? `<p class="muted">Scheduled today: ${esc(DAY_NAMES[sched])}</p>` : ''}</header>`;
  const switcher = `<details class="switch"><summary>Do a different session today</summary><div class="chips wrap">
    ${TRAINING_DAYS.map((d) => `<button class="chip ${d === day ? 'on' : ''}" data-act="today-day" data-d="${d}">${esc(DAY_NAMES[d])}</button>`).join('')}
    </div></details>`;
  const start = !S.sessions.length ? `<a class="banner subtle" href="#settings">Program start date: ${esc(fmtDate(st.startDate))}. Change it in Settings &rsaquo;</a>` : '';
  if (day === 'OFF') {
    return head + retestBanner(date, week) + start + `<section class="card"><p class="big-msg">Rest day. Recover well.</p></section>` + switcher;
  }
  return head + startBar(session) + sessionBody(session) + finishBar(session) + switcher;
}

/** Start button, then a running clock. The start time is stored, so locking the phone or closing the app does not lose it. */
function startBar(session) {
  if (session.completedAt) return '';
  if (!session.startedAt) return `<button class="btn primary big" data-act="start" data-s="${session.id}">&#9654;&#xFE0E; Start session</button>`;
  return `<div class="sclock"><span>Session time</span><b id="sclock" data-t="${session.startedAt}">${fmtElapsed(Date.now() - session.startedAt)}</b>
    <button class="link" data-act="start-cancel" data-s="${session.id}">Cancel timer</button></div>`;
}
function tickSessionClock() {
  const el = $('#sclock'); if (el) el.textContent = fmtElapsed(Date.now() - Number(el.dataset.t));
}
function clockTime(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function finishBar(session) {
  return session.completedAt
    ? `<p class="finished">&#10003; Finished at ${clockTime(session.completedAt)}${session.durationMin ? ` (${fmtMinutes(session.durationMin)})` : ''}. Changes still save.</p>`
    : `<button class="btn primary big" data-act="finish" data-s="${session.id}">Finish session</button>`;
}

// ----- week overview
function plan() {
  const st = S.settings;
  st.plan = st.plan || {}; st.plan.moves = st.plan.moves || {}; st.plan.skips = st.plan.skips || {};
  return st.plan;
}
const dayShort = (iso) => WEEKDAYS[weekdayOf(iso)];
const STATUS = {
  done: ['done', '&#10003; Done'], progress: ['prog', 'In progress'], missed: ['miss', 'Missed'], upcoming: ['up', 'Upcoming'],
  skipped: ['skip', 'Skipped'], optional: ['up', 'Optional'], notdone: ['skip', 'Not done'], rest: ['rest', ''], today: ['today', 'Today'],
};

function slotRow(slot) {
  const today = todayISO();
  const [cls, pill] = STATUS[slot.status] || ['up', ''];
  const name = slot.kind === 'extra' ? `${DAY_NAMES[slot.day] || slot.day}` : slot.day === 'LONG' ? 'Long session' : DAY_NAMES[slot.day];
  const sub = slot.kind === 'extra' ? 'Extra session' : slot.from ? `Moved from ${dayShort(slot.from)}` : '';
  const isToday = slot.effDate === today && slot.kind !== 'rest';
  const right = pill ? `<span class="st">${pill}</span>` : '';
  const main = `<div class="d"><b>${dayShort(slot.effDate)}</b><span>${Number(slot.effDate.slice(8))}</span></div>
    <div class="m"><b>${esc(name)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>${right}`;
  if (slot.kind === 'rest') return `<div class="day ${cls}">${main}</div>`;
  const href = slot.status === 'done' ? `#session/${slot.session.id}` : `#slot/${slot.date}`;
  return `<a class="day ${cls} ${isToday ? 'istoday' : ''}" href="${href}">${main}</a>`;
}

/** One exercise on the detail screen: the same layout whether the day is done, missed or upcoming. */
function detailCard(ex, entry, week, session, done) {
  const reason = isAuto(ex) && entry?.reason ? REASONS[entry.reason] : '';
  let result = '';
  if (done) {
    const did = entry && performed(entry);
    const v = did ? verdict(ex, entry, S.settings) : null;
    result = `<p class="did ${did ? '' : 'none'}"><b>Done:</b> ${esc(did ? summary(entry, ex) : 'Not logged')}</p>`
      + (v ? `<div class="verdict ${v.tone}">${esc(v.text)}</div>` : '')
      + (entry?.note ? `<p class="muted">Note: ${esc(entry.note)}</p>` : '');
  } else {
    const last = lastEntry(ex.id, session, S.sessions);
    if (last) result = `<p class="last">${esc(lastText(last, ex))}</p>`;
  }
  return `<section class="card" id="c-${ex.id}"><div class="ch"><h3>${esc(exName(ex, entry))}</h3><span class="rx">${esc(targetText(ex, entry, week))}</span></div>
    ${reason ? `<p class="reason r-${entry.reason}">${esc(reason)}</p>` : ''}${howHtml(ex, week, entry, true)}${result}</section>`;
}

/** Read-only detail of a day that is not being logged: done (what you did), or missed/upcoming (what to do). */
function viewDetail(slot) {
  const today = todayISO();
  const done = slot.status === 'done';
  let session = slot.session, week;
  if (done) week = weekOf(session.date, S.settings);
  else {
    week = weekOf(slot.date, S.settings);
    session = { id: 'preview', date: slot.effDate < today ? today : slot.effDate, entries: {}, createdAt: Date.now() };
  }
  const list = exercisesFor(slot.day, week, S.exercises, S.settings);
  const cards = list.map((ex) => {
    const entry = done ? session.entries[ex.id]
      : newEntry(ex, week, S.settings, lastEntry(ex.id, session, S.sessions), lastNormal(ex.id, session, S.sessions));
    return detailCard(ex, entry, week, session, done);
  }).join('');
  const ids = new Set(list.map((e) => e.id));
  const extras = done ? Object.entries(session.entries).filter(([id, e]) => !ids.has(id) && performed(e))
    .map(([, e]) => `<section class="card"><div class="ch"><h3>${esc(e.name)}</h3></div><p class="did"><b>Done:</b> ${esc(summary(e))}</p></section>`).join('') : '';

  const current = mondayOf(slot.date) === mondayOf(today);
  const btn = (act, label, cls = '') => `<button class="btn big ${cls}" data-act="${act}" data-date="${slot.date}">${label}</button>`;
  let actions = '', skip = '';
  if (done) actions = `<a class="btn big primary" href="#session/${session.id}/edit">Edit log</a>`;
  else if (current) {
    if (slot.status === 'skipped') actions += btn('slot-undo', 'Undo skip', 'primary');
    else {
      actions += btn('slot-today', slot.effDate === today ? 'Start now' : 'Do it today', 'primary');
      const targets = moveTargets(slot, mondayOf(slot.date), today).filter((d) => d !== today);
      if (targets.length) actions += `<div class="lbl">Move to</div><div class="chips wrap">${targets.map((d) =>
        `<button class="chip ${weekdayOf(d) === 6 ? 'on' : ''}" data-act="slot-move" data-date="${slot.date}" data-to="${d}">${dayShort(d)} ${Number(d.slice(8))}</button>`).join('')}</div>`;
      if (slot.from) actions += btn('slot-undo', `Move back to ${dayShort(slot.from)}`);
      if (slot.kind === 'required') skip = btn('slot-skip', 'Skip this session', 'danger');
    }
  }
  const atTop = slot.status === 'missed'; // a missed day is opened to reschedule it, so that comes first
  const [, pill] = STATUS[slot.status] || ['', ''];
  const shown = done ? session.date : slot.effDate;
  const sub = done
    ? (session.completedAt ? `Finished ${fmtDate(session.date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${clockTime(session.completedAt)}` : 'Logged, not marked finished')
      + (session.durationMin ? `. Took ${fmtMinutes(session.durationMin)}` : '')
      + (session.date !== slot.date ? `. Scheduled for ${fmtDate(slot.date)}` : '')
    : 'Targets as they stand now. They can change if you log these exercises before then.';
  return `<header class="top">${done ? backLink(week) : `<a class="back" href="#week">&lsaquo; Week ${week}</a>`}
    <div class="date">${esc(fmtDate(shown, { weekday: 'long', day: 'numeric', month: 'long' }))}${slot.from ? ` &middot; moved from ${esc(dayShort(slot.from))}` : ''}</div>
    <div class="badges">${weekBadge(week)}${pill ? `<span class="badge">${pill}</span>` : ''}</div><h1>${esc(DAY_NAMES[slot.day] || slot.day)}</h1>
    <p class="muted">${esc(sub)}</p></header>
    ${atTop ? `<div class="acts">${actions}</div>` : ''}${cards || '<p class="muted">No exercises.</p>'}${extras}
    ${done && session.note ? `<section class="card"><div class="lbl">Session note</div><p>${esc(session.note)}</p></section>` : ''}
    ${atTop ? '' : actions}${skip}`;
}

function viewWeek() {
  const today = todayISO(), st = S.settings;
  const monday = addDays(mondayOf(today), 7 * ui.weekOffset);
  const w = buildWeek(monday, today, st, S.sessions);
  const wk = weekOf(addDays(monday, 6) < st.startDate ? monday : (monday < st.startDate ? st.startDate : monday), st);
  const current = ui.weekOffset === 0;
  const title = wk === 0 ? 'Week 0 &middot; Baseline' : wk > st.weeks ? `Week ${wk}` : `Week ${wk} of ${st.weeks}`;
  const lightNow = isLight(wk, st), lightNext = isLight(wk + 1, st);
  const pct = w.required ? Math.round((100 * w.done) / w.required) : 0;
  const range = `${fmtDate(monday, { weekday: 'short', day: 'numeric', month: 'short' })} – ${fmtDate(w.sunday, { weekday: 'short', day: 'numeric', month: 'short' })}`;
  const start = !S.sessions.length ? `<a class="banner subtle" href="#settings">Program start date: ${esc(fmtDate(st.startDate))}. Change it in Settings &rsaquo;</a>` : '';
  return `<header class="top weekhead">
      <button class="sbtn" data-act="week-nav" data-d="-1" aria-label="Previous week">&lsaquo;</button>
      <div class="wt"><div class="date">${esc(range)}</div><h1>${title}</h1></div>
      <button class="sbtn" data-act="week-nav" data-d="1" aria-label="Next week">&rsaquo;</button></header>
    ${!current ? `<button class="link" data-act="week-nav" data-d="0">Back to this week</button>` : ''}
    <div class="bar"><i style="width:${pct}%"></i></div>
    <div class="barline"><span><b>${w.done} of ${w.required}</b> sessions done${w.skipped ? `, ${w.skipped} skipped` : ''}</span>
      <span>${lightNow ? '<span class="badge light">LIGHTER WEEK</span>' : lightNext && wk >= 1 ? 'Next week is lighter' : ''}</span></div>
    ${current ? retestBanner(today, weekOf(today, st)) + start + backupBanner() : ''}
    ${w.slots.map((x) => slotRow(x)).join('')}
    ${current ? `<details class="switch"><summary>Do a different session today</summary><div class="chips wrap">
      ${TRAINING_DAYS.map((d) => `<button class="chip" data-act="today-day" data-d="${d}">${esc(DAY_NAMES[d])}</button>`).join('')}</div></details>` : ''}`;
}

/** A day on the week screen that is not done yet: today's logging screen, or the preview. */
function viewSlot(date) {
  const today = todayISO();
  const w = buildWeek(mondayOf(date), today, S.settings, S.sessions);
  const slot = w.slots.find((x) => x.kind !== 'extra' && x.date === date);
  if (!slot || slot.kind === 'rest') return `<p class="pad">Nothing scheduled. <a href="#week">Back to the week</a></p>`;
  if (slot.status === 'done') return viewSession(slot.session.id);
  if (!['today', 'progress'].includes(slot.status)) return viewDetail(slot);
  if (slot.session) return viewLog(slot.session);
  if (!ui.draft || ui.draft.slot !== date || ui.draft.date !== today) { ui.draft = buildSession(today, slot.day); ui.draft.slot = date; }
  return viewLog(ui.draft);
}

/** Back to wherever the session was opened from. */
function backLink(week) {
  return ui.from === 'history' ? '<a class="back" href="#history">&lsaquo; History</a>' : `<a class="back" href="#week">&lsaquo; Week ${week}</a>`;
}

/** Logging screen for today's session. */
function viewLog(session) {
  const wk = weekOf(session.date, S.settings);
  return `<header class="top">${backLink(wk)}
    <div class="date">${esc(fmtDate(session.date, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
    <div class="badges">${weekBadge(wk)}</div><h1>${esc(DAY_NAMES[session.day] || session.day)}</h1>
    ${session.slot && session.slot !== session.date ? `<p class="muted">Scheduled for ${esc(fmtDate(session.slot))}</p>` : ''}</header>
    ${startBar(session)}${sessionBody(session)}${finishBar(session)}`;
}

function viewHistory() {
  const list = [...S.sessions].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
  if (!list.length) return `<header class="top"><h1>History</h1></header><p class="muted pad">No sessions yet. Start one from the Week screen.</p>`;
  return `<header class="top"><h1>History</h1></header><div class="list">${list.map((s) => {
    const week = weekOf(s.date, S.settings);
    const items = Object.entries(s.entries).filter(([, e]) => performed(e) && e.kind !== 'checklist')
      .map(([id, e]) => `${e.name}: ${summary(e, exById(id))}`);
    return `<a class="item" href="#session/${s.id}"><div class="it-top"><b>${esc(fmtDate(s.date))}</b>
      <span class="muted">Wk ${week} &middot; ${esc(DAY_NAMES[s.day] || s.day)}${s.durationMin ? ` &middot; ${fmtMinutes(s.durationMin)}` : ''}</span>${s.completedAt ? '' : '<span class="pill">open</span>'}</div>
      <div class="it-sum">${esc(items.slice(0, 4).join(' · ') || 'Nothing logged')}${items.length > 4 ? ' …' : ''}</div></a>`;
  }).join('')}</div>`;
}

/** A logged session. Opens the same way from the week screen and from History. */
function viewSession(id, edit) {
  const s = S.sessions.find((x) => x.id === id);
  if (!s) return `<p class="pad">Session not found. <a href="#${ui.from}">Back</a></p>`;
  if (!s.completedAt && s.date === todayISO()) return viewLog(s);
  if (!edit) return viewDetail({ date: s.slot || s.date, effDate: s.date, day: s.day, kind: 'extra', from: null, session: s, status: 'done' });
  const week = weekOf(s.date, S.settings);
  return `<header class="top"><a class="back" href="#session/${s.id}">&lsaquo; Done editing</a>
    <div class="badges">${weekBadge(week)}</div><h1>${esc(DAY_NAMES[s.day] || s.day)}</h1>
    <div class="lbl">Date</div><input type="date" class="txt" data-bind="s|${s.id}|date" value="${s.date}">
    <div class="lbl">Session time (minutes)</div><input class="txt" inputmode="numeric" data-bind="s|${s.id}|durationMin" data-type="num" value="${esc(s.durationMin ?? '')}" placeholder="Not timed"></header>
    ${sessionBody(s)}
    ${s.completedAt ? '' : `<button class="btn primary big" data-act="finish" data-s="${s.id}">Mark finished</button>`}
    <button class="btn danger big" data-act="delsession" data-s="${s.id}">Delete session</button>`;
}

// ----- retests
const METRICS = [
  { key: 'weightKg', name: 'Body weight', unit: 'kg', fmt: (v) => `${+v.toFixed(1)}` },
  { key: 'waistCm', name: 'Waist', unit: 'cm', fmt: (v) => `${+v.toFixed(1)}` },
  { key: 'row2k', name: '2 km row', unit: '', fmt: (v) => fmtClock(v), parse: parseMMSS },
  { key: 'hangSec', name: 'Dead hang', unit: 'sec', fmt: (v) => `${Math.round(v)}` },
];
function parseMMSS(s) {
  if (s == null || s === '') return null;
  const m = String(s).trim().match(/^(\d+):([0-5]?\d(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const LABELS = () => ['Baseline', ...S.settings.retestWeeks.map((w) => `Week ${w}`), 'Other'];
const shortLabel = (r) => (r.label === 'Baseline' ? 'Base' : r.label.startsWith('Week ') ? `Wk ${r.label.slice(5)}` : fmtDate(r.date, { day: 'numeric', month: 'short' }));

function viewRetests() {
  const list = [...S.retests].sort((a, b) => (a.date < b.date ? -1 : 1));
  const charts = METRICS.map((m) => {
    const pts = list.map((r) => ({ r, y: m.parse ? m.parse(r[m.key]) : r[m.key] })).filter((p) => p.y != null && p.y !== '')
      .map(({ r, y }) => ({ x: shortLabel(r), y: Number(y), caption: `${r.label} (${fmtDate(r.date)}): ${m.fmt(Number(y))} ${m.unit}` }));
    return `<section class="card"><div class="ch"><h3>${m.name}</h3><span class="rx">${m.unit || 'mm:ss'}</span></div>${lineChart(m.key, pts, m.fmt)}</section>`;
  }).join('');
  const pull = list.filter((r) => r.pullups);
  return `<header class="top"><h1>Retests</h1></header>
    <a class="btn primary big" href="#retest/new">+ Log retest</a>
    ${charts}
    <section class="card"><div class="ch"><h3>Pull-up progress</h3></div>
      ${pull.length ? pull.map((r) => `<p><b>${esc(r.label)}</b> <span class="muted">${esc(fmtDate(r.date))}</span><br>${esc(r.pullups)}</p>`).join('') : '<p class="muted">No data yet.</p>'}</section>
    <section class="card"><div class="ch"><h3>All retests</h3></div>${list.length ? `<div class="list">${[...list].reverse().map((r) => `<a class="item" href="#retest/${r.id}">
      <div class="it-top"><b>${esc(r.label)}</b><span class="muted">${esc(fmtDate(r.date))}</span></div>
      <div class="it-sum">${esc([r.weightKg != null && r.weightKg !== '' && `${r.weightKg} kg`, r.waistCm != null && r.waistCm !== '' && `waist ${r.waistCm} cm`,
        r.row2k && `2k ${r.row2k}`, r.hangSec != null && r.hangSec !== '' && `hang ${r.hangSec}s`].filter(Boolean).join(' · '))}</div></a>`).join('')}</div>` : '<p class="muted">None yet.</p>'}</section>`;
}

function viewRetestForm(id) {
  if (!ui.retest || ui.retest._for !== id) {
    const existing = S.retests.find((r) => r.id === id);
    if (existing) ui.retest = { ...existing, _for: id };
    else {
      const w = weekOf(todayISO(), S.settings);
      const guess = w === 0 ? 'Baseline' : S.settings.retestWeeks.includes(w) ? `Week ${w}` : S.settings.retestWeeks.includes(w - 1) ? `Week ${w - 1}` : 'Other';
      ui.retest = { id: uid(), date: todayISO(), label: guess, weightKg: null, waistCm: null, row2k: '', hangSec: null, pullups: '', _for: id };
    }
  }
  const r = ui.retest; const b = (k) => `r|x|${k}`;
  const field = (k, label, mode = 'decimal', ph = '') => `<div class="lbl">${label}</div>
    <input class="txt" inputmode="${mode}" data-bind="${b(k)}" data-type="${mode === 'decimal' ? 'num' : 'str'}" value="${esc(r[k] ?? '')}" placeholder="${ph}">`;
  return `<header class="top"><a class="back" href="#retests">&lsaquo; Retests</a><h1>${S.retests.some((x) => x.id === r.id) ? 'Edit' : 'Log'} retest</h1></header>
    <section class="card">
      <div class="lbl">Date</div><input type="date" class="txt" data-bind="${b('date')}" value="${r.date}">
      <div class="lbl">Which retest</div><select class="txt" data-bind="${b('label')}">${LABELS().map((l) => `<option ${l === r.label ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${field('weightKg', 'Body weight (kg)')}
      ${field('waistCm', 'Waist (cm)')}
      ${field('row2k', '2 km row time (mm:ss)', 'text', '8:15')}
      ${field('hangSec', 'Dead hang (sec)')}
      <div class="lbl">Pull-up progress</div><textarea class="note" data-bind="${b('pullups')}" placeholder="e.g. 3 x 3 negatives, 5 sec, 1 strict rep">${esc(r.pullups)}</textarea>
    </section>
    <button class="btn primary big" data-act="retest-save">Save</button>
    ${S.retests.some((x) => x.id === r.id) ? '<button class="btn danger big" data-act="retest-del">Delete</button>' : ''}`;
}

// ----- settings
function viewSettings() {
  const st = S.settings; const w = weekOf(todayISO(), st);
  const le = st.lastExport ? new Date(st.lastExport).toLocaleDateString() : 'never';
  return `<header class="top"><h1>Settings</h1></header>
  <section class="card"><div class="ch"><h3>Program</h3></div>
    <div class="lbl">Start date (first Monday of week 1)</div>
    <input type="date" class="txt" data-bind="set|x|startDate" data-rerender value="${st.startDate}">
    ${weekdayOf(st.startDate) !== 1 ? `<p class="warn">That is not a Monday. Weeks will run from ${esc(fmtDate(st.startDate, { weekday: 'long' }))}. <button class="link" data-act="snapmonday">Use ${esc(fmtDate(mondayOf(st.startDate)))}</button></p>` : ''}
    <p class="muted">Today is week ${w}${w === 0 ? ' (baseline)' : ''}.</p>
    <div class="lbl">Program length (weeks)</div>${stepper('set|x|weeks', st.weeks, 1, 'int', 'numeric')}
    <div class="lbl">Lighter weeks (half sets)</div><input class="txt" data-bind="set|x|lightWeeks" data-type="nums" value="${st.lightWeeks.join(', ')}">
    <div class="lbl">Retest at end of weeks</div><input class="txt" data-bind="set|x|retestWeeks" data-type="nums" value="${st.retestWeeks.join(', ')}">
  </section>
  <section class="card"><div class="ch"><h3>Weekly schedule</h3></div>
    ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<div class="schedrow"><span>${WEEKDAYS[d]}</span><select class="txt" data-bind="set|x|schedule.${d}">
      ${[...TRAINING_DAYS, 'OFF'].map((k) => `<option value="${k}" ${st.schedule[d] === k ? 'selected' : ''}>${esc(DAY_NAMES[k])}</option>`).join('')}</select></div>`).join('')}
  </section>
  <section class="card"><div class="ch"><h3>Appearance</h3></div>
    <div class="chips wrap">${[['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) =>
      `<button class="chip ${st.theme === k ? 'on' : ''}" data-act="theme" data-k="${k}" aria-pressed="${st.theme === k}">${l}</button>`).join('')}</div>
  </section>
  <section class="card"><div class="ch"><h3>Kettlebells (kg)</h3></div>
    <div class="chips wrap">${[...st.bells].sort((a, b) => a - b).map((kg) => `<button class="chip on" data-act="bell-del" data-kg="${kg}">${kg} &times;</button>`).join('')}</div>
    <div class="row"><input class="txt" id="newbell" inputmode="decimal" placeholder="Add bell, e.g. 24"><button class="btn" data-act="bell-add">Add</button></div>
    <div class="lbl">Tap any you own two of</div>
    <div class="chips wrap">${[...st.bells].sort((a, b) => a - b).map((kg) => `<button class="chip ${(st.pairs || []).includes(kg) ? 'on' : ''}" data-act="pair-toggle" data-kg="${kg}" aria-pressed="${(st.pairs || []).includes(kg)}">2 x ${kg}</button>`).join('')}</div>
    ${pairInfo(st)}
  </section>
  <section class="card"><div class="ch"><h3>Pull-up bands</h3></div>
    <p class="muted">One per line, most assistance first. Band-assisted pull-ups move to the next band down the list.</p>
    <textarea class="note tall" data-bind="set|x|bands" data-type="lines">${esc((st.bands || []).join('\n'))}</textarea>
  </section>
  <section class="card"><div class="ch"><h3>Exercises</h3></div>
    <a class="btn big" href="#program">Edit exercises and prescriptions &rsaquo;</a></section>
  <section class="card"><div class="ch"><h3>Timer</h3></div>
    ${toggle('set|x|sound', st.sound, 'Sound')}
    ${toggle('set|x|vibrate', st.vibrate, 'Vibrate (Android only; iPhone browsers do not support it)')}
    <button class="btn" data-act="testsound">Test sound</button>
    <p class="muted">iPhone: sound and timing pause while the screen is locked or the app is in the background. The timer keeps the screen awake while it runs; leave the app open. If you hear nothing, check the volume, and the ring/silent switch on older iOS versions.</p>
  </section>
  <section class="card"><div class="ch"><h3>Backup</h3></div>
    <p class="muted">Last export: ${esc(le)}. Data lives only on this phone; export regularly.</p>
    <button class="btn primary big" data-act="export">Export all data (CSV)</button>
    <label class="btn big filebtn">Import from CSV<input type="file" id="importfile" accept=".csv,text/csv,text/plain" hidden></label>
  </section>
  <section class="card"><div class="ch"><h3>Reset</h3></div>
    <p class="muted">Each one shows a warning first, and nothing happens until you type a word to confirm.</p>
    <button class="btn danger" data-act="reset-program">Reset exercises</button>
    <button class="btn danger" data-act="erase">Erase all data</button>
  </section>
  <p class="muted pad">Install: open in Safari, tap Share, then Add to Home Screen. Version ${VERSION}.</p>`;
}

const DAY_ORDER = ['WARMUP', ...TRAINING_DAYS];
function viewProgram() {
  return `<header class="top"><a class="back" href="#settings">&lsaquo; Settings</a><h1>Exercises</h1>
    <p class="muted">Changes apply to new sessions. Logged sessions keep what you did.</p></header>
    ${DAY_ORDER.map((day) => {
      const list = S.exercises.filter((e) => e.day === day).sort((a, b) => a.order - b.order);
      return `<section class="card"><div class="ch"><h3>${esc(DAY_NAMES[day])}</h3></div>
        ${list.map((e, i) => `<div class="exrow"><a href="#exercise/${e.id}"><b>${esc(e.name)}</b><br><span class="muted">${esc(rxText(e, 1, S.settings))}${e.fromWeek ? ` · from week ${e.fromWeek}` : ''}</span></a>
          <button class="sbtn" data-act="ex-move" data-id="${e.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">&uarr;</button>
          <button class="sbtn" data-act="ex-move" data-id="${e.id}" data-d="1" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Move down">&darr;</button></div>`).join('')}
        <div class="row"><select class="txt" id="kind-${day}">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
          <button class="btn" data-act="ex-add" data-day="${day}">+ Add</button></div></section>`;
    }).join('')}`;
}

/** Settings: where pairs land for squats and deadlifts, and a warning when the step up is large. */
function pairInfo(st) {
  if (!(st.pairs || []).length) return '<p class="muted">Pairs are used for goblet squats and deadlifts once your single bells run out. Each exercise has its own switch.</p>';
  const loads = loadsFor({ kind: 'reps', bell: true, prog: { pairs: true } }, st);
  const total = (l) => l.bell * (l.pair ? 2 : 1);
  const skipped = st.pairs.filter((kg) => st.bells.includes(kg * 2)).sort((a, b) => a - b);
  const jumps = loads.map((l, i) => [loads[i - 1], l]).filter(([a, l]) => a && l.pair && total(l) > total(a) * 1.35);
  return `<p class="muted">Order for squats and deadlifts: ${loads.map((l) => loadText(l) + (l.pair ? ` (${total(l)}kg)` : '')).join(', ')}.</p>
    ${skipped.length ? `<p class="muted">${skipped.map((kg) => `2 x ${kg}kg is skipped there: you have a ${kg * 2}kg bell.`).join(' ')}</p>` : ''}
    ${jumps.map(([a, l]) => `<p class="warn">Big step: ${loadText(a)} to ${loadText(l)} (${total(l)}kg). A bell in between would help.</p>`).join('')}`;
}
function pairFields(x, b) {
  return toggle(b('prog.pairs'), !!x.prog.pairs, 'Use pairs of bells (mark them in Settings)')
    + (x.prog.pairs ? `<div class="lbl">Name with two bells</div><input class="txt" data-bind="${b('pairName')}" value="${esc(x.pairName ?? '')}">
      <div class="lbl">Note with two bells</div><input class="txt" data-bind="${b('pairNote')}" value="${esc(x.pairNote ?? '')}">` : '');
}
function progToggle(x, b, note = '') {
  return `<div class="lbl">Progression</div>${toggle(b('prog.on'), x.prog.on !== false, 'Automatic progression')}
    ${note ? `<p class="muted">${note}</p>` : ''}`;
}
function listField(bind, label, arr) {
  return `<div class="lbl">${label}</div><input class="txt" inputmode="decimal" data-bind="${bind}" data-type="nums" value="${esc((arr || []).join(', '))}">`;
}
function progFields(x, b) {
  let f = progToggle(x, b) + `<div class="lbl">Top reps for progression</div>${stepper(b('prog.top'), x.prog.top ?? x.repMax, 1)}
    <div class="lbl">Reps added per step</div>${stepper(b('prog.step'), x.prog.step ?? 1, 1)}`;
  if (!x.bell) {
    f += toggle(b('prog.bands'), !!x.prog.bands, 'Progress through bands (Settings > Bands)')
      + listField(b('prog.tempos'), 'Lowering tempos in sec, comma separated (blank for none)', x.prog.tempos);
  }
  return f + `<p class="muted">Ladder: reps go up by the step to the top, then ${x.bell ? 'the next bell' : x.prog.bands ? 'the next lighter band' : x.prog.tempos?.length ? 'the next slower tempo' : 'it holds'}, starting again at the bottom of the range.</p>`;
}

function viewExercise(id) {
  const x = exById(id);
  if (!x) return `<p class="pad">Exercise not found. <a href="#program">Back</a></p>`;
  if (!x.prog) x.prog = {};
  const b = (k) => `x|${id}|${k}`;
  const num = (k, label, step = 1) => `<div class="lbl">${label}</div>${stepper(b(k), x[k], step, 'num')}`;
  const bellSel = (k = 'defaultBell', label = 'Starting bell (kg)') => `<div class="lbl">${label}</div><select class="txt" data-bind="${b(k)}" data-type="num">
    ${[...S.settings.bells].sort((a, c) => a - c).map((kg) => `<option value="${kg}" ${kg === x[k] ? 'selected' : ''}>${kg}</option>`).join('')}</select>`;
  let f = '';
  switch (x.kind) {
    case 'reps': f = num('sets', 'Sets') + num('repMin', 'Reps: bottom of range') + num('repMax', 'Reps: top of range')
      + toggle(b('perSide'), x.perSide, 'Per side') + toggle(b('bell'), x.bell, 'Uses a kettlebell') + (x.bell ? bellSel() + pairFields(x, b) : '')
      + progFields(x, b); break;
    case 'time': f = num('sets', 'Sets') + progToggle(x, b, 'Target: beat your best by 5 sec'); break;
    case 'carry': f = num('sets', 'Sets') + num('metres', 'Metres', 5) + toggle(b('perSide'), x.perSide, 'Per side') + bellSel()
      + listField(b('prog.metres'), 'Distance steps (m, comma separated)', x.prog.metres) + progToggle(x, b); break;
    case 'cossack': f = num('sets', 'Sets') + num('reps', 'Reps') + toggle(b('perSide'), x.perSide, 'Per side')
      + `<div class="lbl">Regression levels (one per line, easiest first)</div><textarea class="note tall" data-bind="${b('levels')}" data-type="lines">${esc((x.levels || []).join('\n'))}</textarea>`
      + bellSel('defaultBell', 'Bell for the last level (kg)') + progToggle(x, b); break;
    case 'emom': f = num('rounds', 'Minutes') + num('reps', 'Reps per minute') + bellSel()
      + listField(b('prog.reps'), 'Swings-per-minute steps (comma separated)', x.prog.reps) + progToggle(x, b); break;
    case 'complex': f = num('minRounds', 'Start rounds') + num('maxRounds', 'Max rounds (then go up a bell)') + bellSel() + pairFields(x, b) + progToggle(x, b); break;
    case 'cardio': f = num('minutes', 'Target minutes', 5)
      + `<div class="lbl">Types (comma separated)</div><input class="txt" data-bind="${b('modes')}" data-type="list" value="${esc((x.modes || []).join(', '))}">`; break;
    case 'checklist': f = `<div class="lbl">Items (one per line)</div><textarea class="note tall" data-bind="${b('items')}" data-type="lines">${esc((x.items || []).join('\n'))}</textarea>`; break;
    case 'interval': f = (x.blocks || []).map((bl, i) => `<fieldset class="blockset"><legend>Block ${i + 1}</legend>
        <div class="lbl">Description</div><input class="txt" data-bind="${b(`blocks.${i}.name`)}" value="${esc(bl.name)}">
        ${num(`blocks.${i}.from`, 'From week')}${num(`blocks.${i}.to`, 'To week')}
        ${num(`blocks.${i}.warmup`, 'Warm-up (sec, 0 for none)', 30)}${num(`blocks.${i}.rounds`, 'Rounds')}
        ${num(`blocks.${i}.hard`, 'Hard (sec)', 5)}${num(`blocks.${i}.easy`, 'Easy (sec)', 5)}
        ${toggle(b(`blocks.${i}.lastEasy`), bl.lastEasy, 'Easy block after the last round')}
        <button class="btn danger" data-act="block-del" data-id="${id}" data-i="${i}">Remove block</button></fieldset>`).join('')
      + `<button class="btn" data-act="block-add" data-id="${id}">+ Add block</button>`; break;
  }
  return `<header class="top"><a class="back" href="#program">&lsaquo; Exercises</a><h1>${esc(x.name)}</h1><p class="muted">${esc(KINDS[x.kind])}</p></header>
    <section class="card">
      <div class="lbl">Name</div><input class="txt" data-bind="${b('name')}" value="${esc(x.name)}">
      <div class="lbl">Session</div><select class="txt" data-bind="${b('day')}">${DAY_ORDER.map((d) => `<option value="${d}" ${d === x.day ? 'selected' : ''}>${esc(DAY_NAMES[d])}</option>`).join('')}</select>
      ${f}
      <div class="lbl">Only from week (blank for all weeks)</div><input class="txt" inputmode="numeric" data-bind="${b('fromWeek')}" data-type="num" value="${esc(x.fromWeek ?? '')}">
      <div class="lbl">Coaching note</div><input class="txt" data-bind="${b('note')}" value="${esc(x.note ?? '')}">
    </section>
    <button class="btn danger big" data-act="ex-del" data-id="${id}">Delete exercise</button>`;
}

// ---------------------------------------------------------------- render
function render() {
  const [r, arg, arg2] = ui.route.split('/');
  const views = {
    week: viewWeek, slot: () => viewSlot(arg), today: viewToday, history: viewHistory, session: () => viewSession(arg, arg2 === 'edit'), retests: viewRetests,
    retest: () => viewRetestForm(arg), settings: viewSettings, program: viewProgram, exercise: () => viewExercise(arg),
  };
  document.body.dataset.route = r;
  $('#view').innerHTML = (views[r] || viewWeek)();
  const tab = { session: ui.from, retest: 'retests', program: 'settings', exercise: 'settings', slot: 'week', today: 'week' }[r] || r;
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
}

function route() {
  const prev = ui.route;
  closeDanger();
  ui.route = location.hash.slice(1) || 'week';
  if (ui.route === 'week' && prev !== 'week') ui.menu = null;
  if (ui.route === 'week' || ui.route === 'history') ui.from = ui.route;
  if (/^(slot|today)/.test(ui.route)) ui.from = 'week';
  if (!ui.route.startsWith('retest/')) ui.retest = null;
  render();
  if (prev !== ui.route) window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- timer UI
function openTimer(sid, exId) {
  const session = findSession(sid); const ex = exById(exId);
  if (!session || !ex) return;
  saveSession(session);
  const week = weekOf(session.date, S.settings);
  const p = prescription(ex, week, S.settings);
  let segs, title;
  if (ex.kind === 'interval') {
    const block = intervalBlock(ex, week, S.settings);
    if (!block) { toast('No interval block set for this week'); return; }
    segs = intervalSegments(block, p.rounds); title = block.name;
  } else {
    const e = session.entries[exId];
    const g = isAuto(ex) ? entryGoal(ex, e) : null;
    const mins = g ? (e.light ? Math.max(1, Math.ceil(g.mins / 2)) : g.mins) : p.rounds;
    segs = emomSegments(mins, g ? g.reps : ex.reps); title = `${ex.name}: ${e.bell}kg`;
  }
  const el = $('#timer');
  el.innerHTML = `<div class="t-title">${esc(title)}</div>
    <div class="t-label" id="t-label"></div><div class="t-clock" id="t-clock"></div>
    <div class="t-round" id="t-round"></div><div class="t-next" id="t-next"></div><div class="t-total" id="t-total"></div>
    <div class="t-btns" id="t-btns"></div>`;
  el.hidden = false; document.body.classList.add('timing');
  const t = new Timer(segs, updateTimer);
  ui.timer = { t, sid, exId, ended: false };
  t.start();
}
function updateTimer(st, t) {
  const el = $('#timer'); if (!el || el.hidden) return;
  const fin = !st.seg || ui.timer.ended;
  el.className = `timer ${fin ? 'fin' : st.seg.kind} ${t.pausedAt != null && !fin ? 'paused' : ''}`;
  const rounds = t.completedRounds();
  $('#t-label').textContent = fin ? 'DONE' : (t.pausedAt != null ? 'PAUSED' : st.seg.label);
  $('#t-clock').textContent = fin ? `${rounds}` : fmtClock(st.remaining);
  $('#t-round').textContent = fin ? (ui.timer.exId && exById(ui.timer.exId)?.kind === 'emom' ? 'minutes completed' : 'hard rounds completed')
    : st.seg.round ? `Round ${st.seg.round} of ${st.seg.rounds}` : '';
  $('#t-next').textContent = fin || !st.next ? '' : `Next: ${st.next.label} ${fmtClock(st.next.dur)}`;
  $('#t-total').textContent = fin ? '' : `Total left ${fmtClock((t.total - st.elapsed) / 1000)}`;
  const mode = fin ? 'fin' : t.pausedAt != null ? 'paused' : 'run';
  const btns = $('#t-btns');
  if (btns.dataset.mode !== mode) {
    btns.dataset.mode = mode;
    btns.innerHTML = fin
      ? `<button class="btn primary big" data-act="t-save">Save ${rounds} to log</button><button class="btn big" data-act="t-close">Close without saving</button>`
      : `<button class="btn primary huge" data-act="${mode === 'paused' ? 't-resume' : 't-pause'}">${mode === 'paused' ? 'Resume' : 'Pause'}</button>
         <div class="row"><button class="btn big" data-act="t-skip">Skip &rsaquo;</button><button class="btn big" data-act="t-end">End</button></div>`;
  }
  if (fin && btns.querySelector('[data-act="t-save"]')) btns.querySelector('[data-act="t-save"]').textContent = `Save ${rounds} to log`;
}
function closeTimer() {
  ui.timer?.t.stop(); ui.timer = null;
  $('#timer').hidden = true; document.body.classList.remove('timing');
  render();
}

// ---------------------------------------------------------------- actions
/** Manual change of bell/band/level on an auto exercise: snap to the nearest ladder step. */
function setGoal(ex, e, wanted) {
  const lad = ladder(ex, S.settings); const i = findStep(lad, wanted, ex);
  applyGoal(ex, e, i >= 0 ? lad[i] : wanted); e.reason = 'manual';
}
function entryOf(d) { const s = findSession(d.s); return { s, e: s?.entries[d.ex], ex: exById(d.ex) }; }

const actions = {
  step(d) {
    const [scope, id, path] = d.bind.split('|');
    const obj = scopeObj(scope, id); if (!obj) return;
    const stored = getPath(obj, path);
    const shown = document.querySelector(`input.sval[data-bind="${CSS.escape(d.bind)}"]`)?.value;
    const cur = Number(stored ?? shown) || 0;
    let v = Math.max(0, +(cur + Number(d.d)).toFixed(2));
    if (scope === 'x' && /^(sets|rounds|minRounds|maxRounds|repMin|repMax|weeks)$|\.rounds$/.test(path)) v = Math.max(1, v);
    setPath(obj, path, v);
    persist(scope, obj); render();
  },
  tick(d) { const { s, e } = entryOf(d); const st = e.sets[d.i]; st.done = !st.done; saveSession(s); render(); },
  check(d) { const { s, e } = entryOf(d); e.checked[d.i] = !e.checked[d.i]; saveSession(s); render(); },
  bell(d) {
    const { s, e, ex } = entryOf(d); const kg = Number(d.kg);
    const pair = d.pair ? { pair: true } : {};
    if (isAuto(ex)) { const { pair: was, ...g } = entryGoal(ex, e); setGoal(ex, e, { ...g, bell: kg, ...pair }); }
    else { e.bell = kg; if (d.pair) e.pair = true; else delete e.pair; e.name = exName(ex, e); }
    saveSession(s); render();
  },
  band(d) { const { s, e, ex } = entryOf(d); setGoal(ex, e, { ...entryGoal(ex, e), band: Number(d.i) }); saveSession(s); render(); },
  grind(d) { const { s, e } = entryOf(d); e.grind = !e.grind; saveSession(s); render(); },
  pick(d) { if (ui.pick.has(d.k)) ui.pick.delete(d.k); else ui.pick.add(d.k); render(); },
  pickstep(d) {
    const { s, e, ex } = entryOf(d); const g = ladder(ex, S.settings)[Number(d.i)];
    if (g) { applyGoal(ex, e, g); e.reason = 'manual'; }
    ui.pick.delete(`${d.s}:${d.ex}`); saveSession(s); render();
  },
  mode(d) { const { s, e } = entryOf(d); e.mode = d.m; saveSession(s); render(); },
  level(d) {
    const { s, e, ex } = entryOf(d); const level = Number(d.i);
    if (isAuto(ex)) {
      const g = { ...entryGoal(ex, e), level };
      if (level === (ex.levels || []).length - 1) g.bell = g.bell ?? e.bell ?? ex.defaultBell; else delete g.bell;
      setGoal(ex, e, g);
    } else e.level = level;
    saveSession(s); render();
  },
  controlled(d) { const { s, e } = entryOf(d); e.controlled = !e.controlled; saveSession(s); render(); },
  setadd(d) {
    const { s, e } = entryOf(d); const lastSet = e.sets[e.sets.length - 1] || {};
    e.sets.push({ ...lastSet, done: false }); saveSession(s); render();
  },
  setdel(d) { const { s, e } = entryOf(d); if (e.sets.length > 1) { e.sets.pop(); saveSession(s); render(); } },
  note(d) { ui.notes.add(d.k); render(); },
  timer(d) { openTimer(d.s, d.ex); },
  'updated-close'() { $('#updated').hidden = true; },
  'update-now'() {
    try { sessionStorage.setItem('updated', '1'); } catch { /* only skips the confirmation */ }
    location.reload();
  },
  theme(d) { S.settings.theme = d.k; saveSettings(); render(); },
  start(d) { const s = findSession(d.s); s.startedAt = Date.now(); saveSession(s); render(); },
  'start-cancel'(d) {
    if (!confirm('Cancel the session timer? Your logged sets are kept.')) return;
    const s = findSession(d.s); s.startedAt = null; saveSession(s); render();
  },
  finish(d) {
    const s = findSession(d.s); const logging = s.date === todayISO() || /^(slot|today)/.test(ui.route);
    s.completedAt = Date.now();
    let msg = 'Session saved';
    if (s.startedAt && s.durationMin == null) {
      s.durationMin = sessionMinutes(s.startedAt, s.completedAt);
      msg = s.durationMin == null ? 'Saved without a time: the timer ran over 6 hours. Add it in Edit log.' : `Session saved: ${fmtMinutes(s.durationMin)}`;
    }
    saveSession(s); toast(msg);
    if (logging) location.hash = '#week'; else { render(); window.scrollTo(0, 0); }
  },
  'today-day'(d) { ui.todayDay = d.d; if (ui.route !== 'today') location.hash = '#today'; else { render(); window.scrollTo(0, 0); } },
  'week-nav'(d) { ui.weekOffset = Number(d.d) === 0 ? 0 : ui.weekOffset + Number(d.d); ui.menu = null; render(); },
  'slot-today'(d) {
    const p = plan(); const t = todayISO();
    if (d.date !== t) p.moves[d.date] = t; delete p.skips[d.date];
    saveSettings(); ui.menu = null;
    if (location.hash === `#slot/${d.date}`) { render(); window.scrollTo(0, 0); } else location.hash = `#slot/${d.date}`;
  },
  'slot-move'(d) {
    const p = plan();
    if (d.to === d.date) delete p.moves[d.date]; else p.moves[d.date] = d.to;
    delete p.skips[d.date]; saveSettings(); ui.menu = null; toast(`Moved to ${fmtDate(d.to)}`); location.hash = '#week';
  },
  'slot-skip'(d) { const p = plan(); p.skips[d.date] = true; delete p.moves[d.date]; saveSettings(); ui.menu = null; toast('Skipped'); location.hash = '#week'; },
  'slot-undo'(d) { const p = plan(); delete p.moves[d.date]; delete p.skips[d.date]; saveSettings(); ui.menu = null; render(); window.scrollTo(0, 0); },
  delsession(d) {
    if (!confirm('Delete this session? This cannot be undone.')) return;
    S.sessions = S.sessions.filter((s) => s.id !== d.s); del('sessions', d.s); location.hash = `#${ui.from}`;
  },
  'retest-save'() {
    const r = { ...ui.retest }; delete r._for;
    if (r.row2k && parseMMSS(r.row2k) == null) { toast('Row time should look like 8:15'); return; }
    const i = S.retests.findIndex((x) => x.id === r.id);
    if (i >= 0) S.retests[i] = r; else S.retests.push(r);
    put('retests', r); ui.retest = null; toast('Retest saved'); location.hash = '#retests';
  },
  'retest-del'() {
    if (!confirm('Delete this retest?')) return;
    const id = ui.retest.id; S.retests = S.retests.filter((r) => r.id !== id); del('retests', id);
    ui.retest = null; location.hash = '#retests';
  },
  chartpt(d) { const c = document.getElementById(`cap-${d.chart}`); if (c) c.textContent = d.cap; },
  snapmonday() { S.settings.startDate = mondayOf(S.settings.startDate); saveSettings(); render(); },
  'bell-add'() {
    const v = parseFloat(($('#newbell').value || '').replace(',', '.'));
    if (!(v > 0)) { toast('Enter a weight in kg'); return; }
    if (!S.settings.bells.includes(v)) S.settings.bells.push(v);
    saveSettings(); render();
  },
  'bell-del'(d) {
    if (S.settings.bells.length <= 1) return;
    if (!confirm(`Remove the ${d.kg}kg bell?`)) return;
    S.settings.bells = S.settings.bells.filter((b) => b !== Number(d.kg));
    S.settings.pairs = (S.settings.pairs || []).filter((b) => b !== Number(d.kg)); saveSettings(); render();
  },
  'pair-toggle'(d) {
    const kg = Number(d.kg), had = (S.settings.pairs || []).includes(kg);
    S.settings.pairs = had ? S.settings.pairs.filter((b) => b !== kg) : [...(S.settings.pairs || []), kg]; saveSettings(); render();
  },
  testsound() { unlockAudio(); sounds.test(); },
  async export() {
    const csv = toCSV(S); const name = `workouts-${todayISO()}.csv`;
    const file = new File([csv], name, { type: 'text/csv' });
    let shared = false;
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); shared = true; } catch (e) { if (e.name === 'AbortError') return; }
    }
    if (!shared) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    S.settings.lastExport = Date.now(); saveSettings(); render(); toast('Exported');
  },
  'reset-program'() { openDanger('reset'); },
  erase() { openDanger('erase'); },
  'danger-cancel'() { closeDanger(); },
  async 'danger-go'(d) {
    if (!dangerTyped()) return;
    if (d.k === 'erase') { openLastCheck(); return; }
    const data = ui.importing;
    closeDanger();
    if (d.k === 'import') {
      await replaceAll(data); Object.assign(S, data); saveSettings(); render();
      showDone('Backup imported', `${plural(data.sessions.length, 'session')} and ${plural(data.retests.length, 'retest')} are now on this phone.`);
      return;
    }
    for (const e of S.exercises) del('exercises', e.id);
    S.exercises = defaultExercises(); S.exercises.forEach((e) => put('exercises', e)); ui.draft = null; render();
    showDone('Exercises reset', 'Your sessions and retests are still here.');
  },
  async 'danger-final'() {
    closeDanger();
    const fresh = { settings: defaultSettings(), exercises: defaultExercises(), sessions: [], retests: [] };
    await replaceAll(fresh); Object.assign(S, fresh); window.setTheme(S.settings.theme); ui.draft = null; location.hash = '#week'; render();
    showDone('All data erased', 'The app is back to how it started.');
  },
  'ex-move'(d) {
    const x = exById(d.id); const list = S.exercises.filter((e) => e.day === x.day).sort((a, b) => a.order - b.order);
    const i = list.indexOf(x); const j = i + Number(d.d); if (j < 0 || j >= list.length) return;
    [list[i].order, list[j].order] = [list[j].order, list[i].order];
    if (list[i].order === list[j].order) list[j].order += Number(d.d) > 0 ? 0.5 : -0.5;
    saveExercise(list[i]); saveExercise(list[j]); render();
  },
  'ex-add'(d) {
    const kind = $(`#kind-${d.day}`).value;
    const base = { id: uid(), day: d.day, kind, name: 'New exercise', order: Math.max(0, ...S.exercises.map((e) => e.order)) + 1 };
    const defaults = {
      reps: { sets: 3, repMin: 8, repMax: 10, bell: true, defaultBell: S.settings.bells[0] }, time: { sets: 3 },
      carry: { sets: 3, metres: 30, perSide: true, defaultBell: S.settings.bells[0] },
      cossack: { sets: 2, reps: 5, perSide: true, levels: ['Level 1', 'Level 2'], defaultBell: S.settings.bells[0] },
      emom: { rounds: 10, reps: 10, defaultBell: S.settings.bells[0] }, complex: { minRounds: 4, maxRounds: 6, defaultBell: S.settings.bells[0] },
      interval: { blocks: [{ from: 1, to: S.settings.weeks, name: '10 x 30s hard / 30s easy', warmup: 0, rounds: 10, hard: 30, easy: 30, lastEasy: true }] },
      cardio: { minutes: 20, modes: ['Rower', 'Bike'] }, checklist: { items: ['Item 1'] },
    };
    const x = { ...base, prog: {}, ...defaults[kind] }; S.exercises.push(x); saveExercise(x); location.hash = `#exercise/${x.id}`;
  },
  'ex-del'(d) {
    if (!confirm('Delete this exercise from the program? Past logs keep their data.')) return;
    S.exercises = S.exercises.filter((e) => e.id !== d.id); del('exercises', d.id); ui.draft = null; location.hash = '#program';
  },
  'block-add'(d) {
    const x = exById(d.id); const lastB = x.blocks[x.blocks.length - 1];
    x.blocks.push(lastB ? { ...lastB, from: lastB.to + 1, to: lastB.to + 4 } : { from: 1, to: 4, name: 'New block', warmup: 0, rounds: 8, hard: 30, easy: 30, lastEasy: true });
    saveExercise(x); render();
  },
  'block-del'(d) { const x = exById(d.id); x.blocks.splice(Number(d.i), 1); saveExercise(x); render(); },
  't-pause'() { ui.timer?.t.pause(); },
  't-resume'() { ui.timer?.t.resume(); },
  't-skip'() { ui.timer?.t.skip(); },
  't-end'() {
    if (!confirm('End the timer now?')) return;
    const t = ui.timer.t; t.pause(); ui.timer.ended = true; t.stop(); updateTimer(t.state(), t);
  },
  't-save'() {
    const { t, sid, exId } = ui.timer; const s = findSession(sid);
    const st = s?.entries[exId]?.sets[0];
    if (st) { st.rounds = t.completedRounds(); st.done = st.rounds > 0; saveSession(s); toast('Saved to log'); }
    closeTimer();
  },
  't-close'() { closeTimer(); },
};

// ---------------------------------------------------------------- events
document.addEventListener('click', (ev) => {
  const tabWeek = ev.target.closest('nav a[data-tab="week"]');
  if (tabWeek) { ui.weekOffset = 0; ui.menu = null; if (ui.route === 'week') render(); }
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.tagName === 'BUTTON') ev.preventDefault();
  const fn = actions[el.dataset.act];
  if (fn) fn(el.dataset);
});

function onField(ev, rerender) {
  const el = ev.target; const bind = el.dataset?.bind;
  if (!bind || el.closest('[data-act]')) return;
  const [scope, id, path] = bind.split('|');
  const obj = scopeObj(scope, id); if (!obj) return;
  const val = el.type === 'checkbox' ? el.checked : convert(el.value, el.dataset.type || 'str');
  if (scope === 's' && path === 'date' && !val) return;
  if (scope === 'set' && path === 'startDate' && !val) return;
  setPath(obj, path, val);
  persist(scope, obj);
  const structural = el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'date' || el.hasAttribute('data-rerender');
  if (rerender && structural) render();
}
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'danger-word') { $('#danger-go').disabled = !dangerTyped(); return; }
  onField(ev, false);
});
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'importfile') { importFile(ev.target.files[0]); ev.target.value = ''; return; }
  onField(ev, true);
});

async function importFile(file) {
  if (!file) return;
  try {
    const data = fromCSV(await file.text());
    data.settings = { ...defaultSettings(), ...data.settings };
    ui.importing = data; openDanger('import');
  } catch (e) { alert(`Import failed: ${e.message}`); }
}

// ---------------------------------------------------------------- boot
async function init() {
  try {
    Object.assign(S, await loadAll()); window.setTheme(S.settings.theme);
  } catch (e) {
    $('#view').innerHTML = `<p class="pad">Could not open storage: ${esc(e.message)}. Private browsing can block it.</p>`; return;
  }
  prefs.sound = S.settings.sound; prefs.vibrate = S.settings.vibrate;
  window.addEventListener('hashchange', route);
  setInterval(tickSessionClock, 1000);
  route();
  try {
    if (sessionStorage.getItem('updated')) { sessionStorage.removeItem('updated'); showDone('Updated', `You are on version ${VERSION}.`); }
  } catch { /* no confirmation */ }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // Check for a new version on every open and every return to the app.
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) showUpdate(); had = true; });
  }
  // Day rollover while the app stays open.
  let day = todayISO();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && todayISO() !== day) { day = todayISO(); ui.todayDay = null; ui.draft = null; if (ui.route === 'today' && !ui.timer) render(); }
  });
}
init();
