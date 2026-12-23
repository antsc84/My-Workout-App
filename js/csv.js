// CSV export/import. Each record row carries its full data as JSON in the
// "data" column, so import is lossless. "set" rows are for reading in a
// spreadsheet only and are ignored on import.
import { weekOf } from './program.js';

const COLS = ['record', 'id', 'date', 'week', 'day', 'exercise', 'set', 'bell_kg', 'value', 'unit', 'done', 'note', 'data'];

function cell(v) {
  if (v == null) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const row = (o) => COLS.map((c) => cell(o[c])).join(',');

const SET_VALUE = { reps: ['reps', 'reps'], time: ['sec', 'sec'], carry: ['m', 'm'], cossack: ['reps', 'reps'],
  emom: ['rounds', 'min'], complex: ['rounds', 'rounds'], interval: ['rounds', 'rounds'], cardio: ['min', 'min'] };

export function toCSV({ settings, exercises, sessions, retests }) {
  const lines = [COLS.join(',')];
  lines.push(row({ record: 'settings', id: 'settings', data: JSON.stringify(settings) }));
  for (const e of exercises) lines.push(row({ record: 'exercise', id: e.id, day: e.day, exercise: e.name, data: JSON.stringify(e) }));
  const sorted = [...sessions].sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const s of sorted) {
    const week = weekOf(s.date, settings);
    lines.push(row({ record: 'session', id: s.id, date: s.date, week, day: s.day, value: s.durationMin, unit: s.durationMin ? 'min' : '', note: s.note, done: s.completedAt ? 1 : 0, data: JSON.stringify(s) }));
    for (const [exId, en] of Object.entries(s.entries || {})) {
      const [key, unit] = SET_VALUE[en.kind] || [];
      if (en.kind === 'checklist') {
        lines.push(row({ record: 'set', id: s.id, date: s.date, week, day: s.day, exercise: en.name, value: en.checked.filter(Boolean).length, unit: `of ${en.checked.length} items`, note: en.note }));
        continue;
      }
      (en.sets || []).forEach((st, i) => {
        lines.push(row({ record: 'set', id: s.id, date: s.date, week, day: s.day, exercise: en.name + (en.kind === 'cardio' && en.mode ? ` (${en.mode})` : ''),
          set: i + 1, bell_kg: en.pair ? `2x${en.bell}` : en.bell, value: st[key], unit, done: st.done ? 1 : 0, note: i === 0 ? en.note : '' }));
        if (en.kind === 'cardio' && st.km) lines.push(row({ record: 'set', id: s.id, date: s.date, week, day: s.day, exercise: en.name, set: i + 1, value: st.km, unit: 'km', done: st.done ? 1 : 0 }));
      });
      void exId;
    }
  }
  for (const r of retests) {
    lines.push(row({ record: 'retest', id: r.id, date: r.date, week: r.label, note: [
      r.weightKg && `weight ${r.weightKg}kg`, r.waistCm && `waist ${r.waistCm}cm`, r.row2k && `2k row ${r.row2k}`,
      r.hangSec && `hang ${r.hangSec}s`, r.pullups && `pull-ups: ${r.pullups}`].filter(Boolean).join('; '), data: JSON.stringify(r) }));
  }
  return lines.join('\r\n') + '\r\n';
}

export function parseCSV(text) {
  const rows = []; let cur = [''], q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur[cur.length - 1] += '"'; i++; } else q = false; }
      else cur[cur.length - 1] += c;
    } else if (c === '"') q = true;
    else if (c === ',') cur.push('');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.push(cur); cur = [''];
    } else cur[cur.length - 1] += c;
  }
  if (cur.length > 1 || cur[0] !== '') rows.push(cur);
  return rows;
}

export function fromCSV(text) {
  const rows = parseCSV(text);
  const head = rows.shift() || [];
  const ri = head.indexOf('record'), di = head.indexOf('data');
  if (ri < 0 || di < 0) throw new Error('This does not look like a backup from this app (missing "record" or "data" column).');
  const out = { settings: null, exercises: [], sessions: [], retests: [] };
  for (const r of rows) {
    const kind = r[ri]; if (!kind || kind === 'set') continue;
    let obj; try { obj = JSON.parse(r[di]); } catch { throw new Error(`Could not read the data column of a "${kind}" row.`); }
    if (kind === 'settings') out.settings = obj;
    else if (kind === 'exercise') out.exercises.push(obj);
    else if (kind === 'session') out.sessions.push(obj);
    else if (kind === 'retest') out.retests.push(obj);
  }
  if (!out.settings) throw new Error('Backup has no settings row.');
  if (!out.exercises.length) throw new Error('Backup has no exercises.');
  return out;
}
