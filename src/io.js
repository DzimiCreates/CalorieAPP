// Uvoz i izvoz podataka (CSV / JSON).
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { parseFlexibleDate, todayKey } from './dates.js';
import { parseNum, isNum } from './format.js';

// ---------- izvoz ----------

export function toCsv(days) {
  const head = 'datum;uneto_kcal;bicikl_kcal;tezina_kg;vreme_merenja;napomena';
  const rows = Object.keys(days).sort().map((k) => {
    const e = days[k];
    const w = isNum(e.weight) ? String(e.weight).replace('.', ',') : '';
    const note = (e.note || '').replace(/[;\n\r]/g, ' ');
    return [k, isNum(e.eaten) ? e.eaten : '', isNum(e.bike) ? e.bike : '', w, e.wtime || '', note].join(';');
  });
  return [head, ...rows].join('\n') + '\n';
}

export async function shareFile(filename, content, mime) {
  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return 'downloaded';
  }
  const res = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: filename, files: [res.uri], dialogTitle: 'Sačuvaj ili pošalji' });
  return 'shared';
}

// Snima direktno u javni folder Documents na telefonu
export async function saveToDocuments(filename, content) {
  if (!Capacitor.isNativePlatform()) return shareFile(filename, content, 'text/plain');
  try {
    await Filesystem.writeFile({ path: `CalorieAPP/${filename}`, data: content, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
    return `Documents/CalorieAPP/${filename}`;
  } catch (e) {
    throw new Error('Snimanje u Documents nije uspelo: ' + (e?.message || e));
  }
}

export const backupName = (ext) => `calorieapp-${todayKey()}.${ext}`;

// ---------- uvoz ----------

const COLS = [
  ['date', /^(dat|date|dan$|day)/i],
  ['time', /(vreme|time|^sat)/i],
  ['bike', /(bic|bajs|bike|cikl|potro|burn|trening|sport)/i],
  ['weight', /(tez|tež|weight|vaga|masa|^kg)/i],
  ['note', /(napom|note|bele|komentar)/i],
  ['eaten', /(unet|unos|pojed|eaten|intake|hrana|kalor|kcal|food)/i],
];

function detectDelimiter(lines) {
  const sample = lines.slice(0, 10).join('\n');
  if (sample.includes('\t')) return '\t';
  if (sample.includes(';')) return ';';
  return ',';
}

function normTime(t) {
  if (!t) return null;
  const m = String(t).trim().match(/^(\d{1,2})[:.h](\d{2})/);
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

// Vraća { entries: {datum: {...}}, count, errors: [], columns, json? }
export function parseImport(text) {
  text = (text || '').replace(/^﻿/, '').trim();
  if (!text) return { entries: {}, count: 0, errors: ['Prazan unos.'] };

  if (text.startsWith('{')) {
    try {
      const data = JSON.parse(text);
      if (!data.days || typeof data.days !== 'object') throw new Error('nema polja "days"');
      return { json: data, entries: data.days, count: Object.keys(data.days).length, errors: [] };
    } catch (e) {
      return { entries: {}, count: 0, errors: ['Neispravan JSON: ' + e.message] };
    }
  }

  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const delim = detectDelimiter(lines);
  const split = (l) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));

  let map = { date: 0, eaten: 1, bike: 2, weight: 3, time: 4, note: 5 };
  let start = 0;
  const first = split(lines[0]);
  if (!parseFlexibleDate(first[0]) && first.some((c) => /[a-zšđčćž]/i.test(c))) {
    map = {};
    first.forEach((h, i) => {
      const hit = COLS.find(([key, re]) => !(key in map) && re.test(h));
      if (hit) map[hit[0]] = i;
    });
    if (!('date' in map)) map.date = 0;
    start = 1;
  }

  const entries = {};
  const errors = [];
  for (let li = start; li < lines.length; li++) {
    const c = split(lines[li]);
    const key = parseFlexibleDate(c[map.date]);
    if (!key) {
      errors.push(`Red ${li + 1}: nepoznat datum „${c[map.date] ?? ''}”`);
      continue;
    }
    const e = {};
    const get = (f) => (f in map ? c[map[f]] : undefined);
    const eaten = parseNum(get('eaten'));
    const bike = parseNum(get('bike'));
    const weight = parseNum(get('weight'));
    if (isNum(eaten)) { if (eaten >= 0 && eaten <= 15000) e.eaten = Math.round(eaten); else errors.push(`Red ${li + 1}: kalorije van opsega (${eaten})`); }
    if (isNum(bike)) { if (bike >= 0 && bike <= 6000) e.bike = Math.round(bike); else errors.push(`Red ${li + 1}: bicikl van opsega (${bike})`); }
    if (isNum(weight)) { if (weight >= 25 && weight <= 400) e.weight = Math.round(weight * 100) / 100; else errors.push(`Red ${li + 1}: težina van opsega (${weight})`); }
    const t = normTime(get('time'));
    if (t) e.wtime = t;
    const note = get('note');
    if (note) e.note = note.slice(0, 200);
    if (Object.keys(e).length) entries[key] = { ...(entries[key] || {}), ...e };
  }
  const colNames = { date: 'datum', eaten: 'uneto', bike: 'bicikl', weight: 'težina', time: 'vreme', note: 'napomena' };
  const columns = Object.entries(map).sort((a, b) => a[1] - b[1]).map(([k]) => colNames[k]);
  return { entries, count: Object.keys(entries).length, errors, columns, delim };
}
