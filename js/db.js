// Minimal IndexedDB layer. All data is small, so it is loaded into memory at
// startup and written through on every change.
import { defaultSettings, defaultExercises } from './program.js';

const DB_NAME = 'workout-tracker';
const STORES = ['meta', 'exercises', 'sessions', 'retests'];
let db;

function req(r) {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export async function openDB() {
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
  };
  db = await req(r);
  return db;
}

function store(name, mode = 'readonly') { return db.transaction(name, mode).objectStore(name); }
export const getAll = (name) => req(store(name).getAll());
export const put = (name, obj) => req(store(name, 'readwrite').put(JSON.parse(JSON.stringify(obj))));
export const del = (name, id) => req(store(name, 'readwrite').delete(id));
export const clear = (name) => req(store(name, 'readwrite').clear());

export async function loadAll() {
  await openDB();
  const [meta, exercises, sessions, retests] = await Promise.all(STORES.map(getAll));
  let settings = meta.find((m) => m.id === 'settings');
  if (!settings) { settings = defaultSettings(); await put('meta', settings); }
  else settings = { ...defaultSettings(), ...settings };
  let ex = exercises;
  if (!ex.length && !meta.find((m) => m.id === 'seeded')) {
    ex = defaultExercises();
    for (const e of ex) await put('exercises', e);
    await put('meta', { id: 'seeded', at: Date.now() });
  }
  // Upgrade exercises saved before auto-progression: add their default ladder settings.
  const defaults = Object.fromEntries(defaultExercises().map((e) => [e.id, e]));
  for (const e of ex) {
    const d = defaults[e.id];
    if (e.prog || !d || !d.prog) continue;
    e.prog = JSON.parse(JSON.stringify(d.prog));
    if (e.id === 'negs' && e.note === '5 sec lowering') delete e.note; // tempo is now part of the target
    await put('exercises', e);
  }
  // Upgrade exercises saved before pairs of bells: add the default switch and names.
  for (const e of ex) {
    const d = defaults[e.id];
    if (!e.prog || e.prog.pairs !== undefined || d?.prog?.pairs === undefined) continue;
    e.prog.pairs = d.prog.pairs; e.pairName ??= d.pairName; e.pairNote ??= d.pairNote;
    await put('exercises', e);
  }
  return { settings, exercises: ex, sessions, retests };
}

/** Replace everything (used by CSV import and reset). */
export async function replaceAll({ settings, exercises, sessions, retests }) {
  for (const s of STORES) await clear(s);
  await put('meta', settings);
  await put('meta', { id: 'seeded', at: Date.now() });
  for (const e of exercises) await put('exercises', e);
  for (const s of sessions) await put('sessions', s);
  for (const r of retests) await put('retests', r);
}

export function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 13);
}
