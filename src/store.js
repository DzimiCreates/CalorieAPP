// Lokalno skladište podataka. Na telefonu: Capacitor Preferences (Android SharedPreferences),
// u pregledaču: localStorage. Svi podaci ostaju na uređaju.
import { Preferences } from '@capacitor/preferences';

// Ključevi zadržavaju staro ime (pre preimenovanja u CalorieAPP) da bi postojeći podaci ostali posle ažuriranja.
const KEY = 'kalorije-data-v1';
const BACKUP_KEY = 'kalorije-data-v1-prev';

export const DEFAULT_SETTINGS = {
  remindersOn: true,
  calTime: '22:00',
  weightTime: '10:00',
  kcalPerKg: 7700,
  goalWeight: null,
  proteinTarget: 1.6, // g po kg telesne težine dnevno
  sex: null,
};

let state = { days: {}, settings: { ...DEFAULT_SETTINGS } };
let version = 0;
const listeners = new Set();

export function getState() {
  return state;
}

export function getVersion() {
  return version;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  version++;
  for (const fn of listeners) fn(state, version);
}

export async function load() {
  let raw = null;
  try {
    raw = (await Preferences.get({ key: KEY })).value;
  } catch (e) {
    console.warn('Preferences.get', e);
  }
  if (raw) {
    try {
      const d = JSON.parse(raw);
      state = { days: cleanDays(d.days || {}), settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) } };
    } catch (e) {
      console.error('Neispravni podaci', e);
    }
  }
  emit();
  return state;
}

let saveChain = Promise.resolve();
async function persist() {
  const json = JSON.stringify({ app: 'kalorije', schema: 1, savedAt: new Date().toISOString(), ...state });
  saveChain = saveChain.then(async () => {
    try {
      const prev = (await Preferences.get({ key: KEY })).value;
      if (prev) await Preferences.set({ key: BACKUP_KEY, value: prev });
      await Preferences.set({ key: KEY, value: json });
    } catch (e) {
      console.error('Snimanje nije uspelo', e);
    }
  });
  return saveChain;
}

const FIELDS = ['eaten', 'protein', 'bike', 'weight', 'wtime', 'note', 'meals'];

function cleanEntry(e) {
  const out = {};
  for (const f of FIELDS) {
    const v = e?.[f];
    if (v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) continue;
    if (Array.isArray(v) && !v.length) continue;
    out[f] = v;
  }
  return out;
}

function cleanDays(days) {
  const out = {};
  for (const [k, v] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const c = cleanEntry(v);
    if (Object.keys(c).length) out[k] = c;
  }
  return out;
}

// Postavlja (spaja) vrednosti za jedan dan. null/'' briše polje.
export async function setDay(key, patch) {
  const merged = { ...(state.days[key] || {}), ...patch };
  for (const [f, v] of Object.entries(patch)) if (v === null || v === '' || v === undefined) delete merged[f];
  const c = cleanEntry(merged);
  const days = { ...state.days };
  if (Object.keys(c).length) days[key] = c;
  else delete days[key];
  state = { ...state, days };
  emit();
  await persist();
}

// Više dana odjednom (uvoz, tabelarni unos). mode: 'merge' | 'replace'
export async function setMany(entries, mode = 'merge') {
  const days = mode === 'replace' ? {} : { ...state.days };
  for (const [key, patch] of Object.entries(entries)) {
    const merged = { ...(days[key] || {}), ...patch };
    for (const [f, v] of Object.entries(patch)) if (v === null || v === '' || v === undefined) delete merged[f];
    const c = cleanEntry(merged);
    if (Object.keys(c).length) days[key] = c;
    else delete days[key];
  }
  state = { ...state, days };
  emit();
  await persist();
}

// Obrok iz razgovora sa Claude-om: dodaje se u listu obroka dana i sabira u ukupan unos
// (proteini obroka "p" se sabiraju u dnevne proteine)
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export async function addMeal(key, meal, replaceId = null) {
  const e = state.days[key] || {};
  let meals = [...(e.meals || [])];
  let eaten = num(e.eaten) ?? 0;
  let protein = num(e.protein);
  if (replaceId) {
    const old = meals.find((m) => m.id === replaceId);
    if (old) {
      eaten -= old.kcal;
      if (protein !== null && num(old.p) !== null) protein -= old.p;
      meals = meals.filter((m) => m.id !== replaceId);
    }
  }
  const d = new Date();
  const id = 'm' + d.getTime().toString(36);
  const entry = { id, t: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, ...meal };
  meals.push(entry);
  const patch = { meals, eaten: Math.max(0, Math.round(eaten + meal.kcal)) };
  if (num(meal.p) !== null) patch.protein = Math.max(0, Math.round((protein ?? 0) + meal.p));
  await setDay(key, patch);
  return id;
}

export async function removeMeal(key, id) {
  const e = state.days[key] || {};
  const meal = (e.meals || []).find((m) => m.id === id);
  if (!meal) return;
  const meals = e.meals.filter((m) => m.id !== id);
  const eaten = typeof e.eaten === 'number' ? Math.max(0, Math.round(e.eaten - meal.kcal)) : null;
  const patch = { meals: meals.length ? meals : null, eaten: eaten || (meals.length ? eaten : null) };
  if (num(e.protein) !== null && num(meal.p) !== null) {
    const pr = Math.max(0, Math.round(e.protein - meal.p));
    patch.protein = pr || (meals.length ? pr : null);
  }
  await setDay(key, patch);
}

export async function setSettings(patch) {
  state = { ...state, settings: { ...state.settings, ...patch } };
  emit();
  await persist();
}

export async function replaceAll(data) {
  state = { days: cleanDays(data.days || {}), settings: { ...DEFAULT_SETTINGS, ...(data.settings || state.settings) } };
  emit();
  await persist();
}

export async function clearAll() {
  state = { days: {}, settings: state.settings };
  emit();
  await persist();
}

export function exportJson() {
  return JSON.stringify({ app: 'kalorije', schema: 1, exportedAt: new Date().toISOString(), ...state }, null, 1);
}
